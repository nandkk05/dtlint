import * as path from 'path';
import * as vscode from 'vscode';
import {
  findConfigFile,
  loadConfig,
  loadTokenIndex,
  replacementFor,
  ruleForKind,
  scanSource,
  type DtlintConfig,
  type Finding,
  type TokenIndex,
} from '@dtlint/core';

const LANGUAGES = [
  'css',
  'scss',
  'less',
  'javascript',
  'javascriptreact',
  'typescript',
  'typescriptreact',
];

interface Engine {
  config: DtlintConfig;
  index: TokenIndex;
}

let engine: Engine | null = null;
let diagnostics: vscode.DiagnosticCollection;
let statusBar: vscode.StatusBarItem;
const findingsByUri = new Map<string, Finding[]>();

function loadEngine(): Engine | null {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) return null;
  const configPath = findConfigFile(folder.uri.fsPath);
  if (!configPath) return null;
  try {
    const config = loadConfig(configPath);
    return { config, index: loadTokenIndex(config.tokens) };
  } catch (e) {
    vscode.window.showWarningMessage(`dtlint: failed to load config — ${String(e)}`);
    return null;
  }
}

function findingMessage(f: Finding): string {
  if (!f.match) {
    return `Hardcoded ${f.kind} ${f.rawValue} has no design token within threshold — needs a design decision`;
  }
  const dist =
    f.match.deltaE !== undefined
      ? ` (ΔE ${f.match.deltaE})`
      : f.match.deltaPx !== undefined
        ? ` (Δ ${f.match.deltaPx}px)`
        : '';
  const alts = f.match.alternatives
    .slice(0, 2)
    .map((a) => a.token)
    .join(', ');
  return (
    `Hardcoded ${f.kind} ${f.rawValue} — use token ${f.match.token}${dist}` +
    (alts ? `; alternatives: ${alts}` : '')
  );
}

function refreshDocument(doc: vscode.TextDocument): void {
  if (!engine || !LANGUAGES.includes(doc.languageId)) return;
  const findings = scanSource(doc.getText(), doc.uri.fsPath, engine.index, engine.config);
  findingsByUri.set(doc.uri.toString(), findings);

  const items = findings.map((f) => {
    const range = new vscode.Range(
      doc.positionAt(f.start),
      doc.positionAt(f.end),
    );
    const severity =
      ruleForKind(engine!.config, f.kind).severity === 'error'
        ? vscode.DiagnosticSeverity.Error
        : vscode.DiagnosticSeverity.Warning;
    const d = new vscode.Diagnostic(range, findingMessage(f), severity);
    d.source = 'dtlint';
    d.code = `hardcoded-${f.kind}`;
    return d;
  });
  diagnostics.set(doc.uri, items);
  updateStatusBar(doc);
}

function updateStatusBar(doc: vscode.TextDocument): void {
  const findings = findingsByUri.get(doc.uri.toString()) ?? [];
  if (!engine) {
    statusBar.hide();
    return;
  }
  statusBar.text = findings.length === 0 ? '$(check) dtlint' : `$(warning) dtlint: ${findings.length}`;
  statusBar.tooltip = `${findings.length} hardcoded design value(s) in ${path.basename(doc.uri.fsPath)}`;
  statusBar.show();
}

class DtlintCodeActionProvider implements vscode.CodeActionProvider {
  provideCodeActions(
    doc: vscode.TextDocument,
    range: vscode.Range,
  ): vscode.CodeAction[] {
    const findings = findingsByUri.get(doc.uri.toString()) ?? [];
    const actions: vscode.CodeAction[] = [];
    for (const f of findings) {
      const fRange = new vscode.Range(doc.positionAt(f.start), doc.positionAt(f.end));
      if (!fRange.intersection(range) || !f.match) continue;
      const replacement = replacementFor(f);
      if (!replacement) continue;
      const action = new vscode.CodeAction(
        `Replace ${f.rawValue} with ${f.match.token}`,
        vscode.CodeActionKind.QuickFix,
      );
      action.edit = new vscode.WorkspaceEdit();
      action.edit.replace(doc.uri, fRange, replacement);
      action.isPreferred = f.match.autofixable;
      actions.push(action);
    }
    return actions;
  }
}

async function fixAllInFile(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return;
  const doc = editor.document;
  const findings = (findingsByUri.get(doc.uri.toString()) ?? []).filter(
    (f) => f.match?.autofixable,
  );
  if (findings.length === 0) {
    vscode.window.showInformationMessage('dtlint: nothing auto-fixable in this file');
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  for (const f of findings) {
    edit.replace(
      doc.uri,
      new vscode.Range(doc.positionAt(f.start), doc.positionAt(f.end)),
      replacementFor(f)!,
    );
  }
  await vscode.workspace.applyEdit(edit);
  vscode.window.showInformationMessage(`dtlint: applied ${findings.length} fix(es)`);
}

export function activate(context: vscode.ExtensionContext): void {
  diagnostics = vscode.languages.createDiagnosticCollection('dtlint');
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  engine = loadEngine();

  const refreshAll = () => {
    engine = loadEngine();
    vscode.workspace.textDocuments.forEach(refreshDocument);
  };

  // Re-index when config or token files change so the IDE tracks Figma exports
  const watcher = vscode.workspace.createFileSystemWatcher(
    '**/{.dtlintrc,.dtlintrc.json,dtlint.config.json,**/tokens*.json}',
  );
  watcher.onDidChange(refreshAll);
  watcher.onDidCreate(refreshAll);
  watcher.onDidDelete(refreshAll);

  context.subscriptions.push(
    diagnostics,
    statusBar,
    watcher,
    vscode.workspace.onDidOpenTextDocument(refreshDocument),
    vscode.workspace.onDidChangeTextDocument((e) => refreshDocument(e.document)),
    vscode.window.onDidChangeActiveTextEditor((e) => e && updateStatusBar(e.document)),
    vscode.languages.registerCodeActionsProvider(LANGUAGES, new DtlintCodeActionProvider(), {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
    }),
    vscode.commands.registerCommand('dtlint.fixAllInFile', fixAllInFile),
  );

  vscode.workspace.textDocuments.forEach(refreshDocument);
}

export function deactivate(): void {
  diagnostics?.dispose();
  statusBar?.dispose();
}
