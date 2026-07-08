#!/usr/bin/env node
import {
  createConnection,
  ProposedFeatures,
  TextDocuments,
  TextDocumentSyncKind,
  DiagnosticSeverity,
  CodeAction,
  CodeActionKind,
  TextEdit,
  type Diagnostic,
  type InitializeParams,
} from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { URI } from 'vscode-uri';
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

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);

interface Engine {
  config: DtlintConfig;
  index: TokenIndex;
}

let engine: Engine | null = null;
let workspaceRoot: string | null = null;
const findingsByUri = new Map<string, Finding[]>();

const FIX_ALL_COMMAND = 'dtlint.applyAllFixes';

function loadEngine(): Engine | null {
  if (!workspaceRoot) return null;
  const configPath = findConfigFile(workspaceRoot);
  if (!configPath) return null;
  try {
    const config = loadConfig(configPath);
    return { config, index: loadTokenIndex(config.tokens) };
  } catch (e) {
    connection.console.warn(`dtlint: failed to load config — ${String(e)}`);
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
  const alts = f.match.alternatives.slice(0, 2).map((a) => a.token).join(', ');
  return (
    `Hardcoded ${f.kind} ${f.rawValue} — use token ${f.match.token}${dist}` +
    (alts ? `; alternatives: ${alts}` : '')
  );
}

function validate(doc: TextDocument): void {
  if (!engine) {
    connection.sendDiagnostics({ uri: doc.uri, diagnostics: [] });
    return;
  }
  const filePath = URI.parse(doc.uri).fsPath;
  const findings = scanSource(doc.getText(), filePath, engine.index, engine.config);
  findingsByUri.set(doc.uri, findings);

  const diagnostics: Diagnostic[] = findings.map((f) => ({
    range: { start: doc.positionAt(f.start), end: doc.positionAt(f.end) },
    message: findingMessage(f),
    severity:
      ruleForKind(engine!.config, f.kind).severity === 'error'
        ? DiagnosticSeverity.Error
        : DiagnosticSeverity.Warning,
    source: 'dtlint',
    code: `hardcoded-${f.kind}`,
  }));
  connection.sendDiagnostics({ uri: doc.uri, diagnostics });
}

function revalidateAll(): void {
  engine = loadEngine();
  documents.all().forEach(validate);
}

connection.onInitialize((params: InitializeParams) => {
  workspaceRoot =
    params.workspaceFolders?.[0]
      ? URI.parse(params.workspaceFolders[0].uri).fsPath
      : (params.rootUri ? URI.parse(params.rootUri).fsPath : null);
  engine = loadEngine();
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      codeActionProvider: {
        codeActionKinds: [CodeActionKind.QuickFix, CodeActionKind.SourceFixAll],
      },
      executeCommandProvider: { commands: [FIX_ALL_COMMAND] },
    },
  };
});

documents.onDidOpen((e) => validate(e.document));
documents.onDidChangeContent((e) => validate(e.document));
documents.onDidClose((e) => {
  findingsByUri.delete(e.document.uri);
  connection.sendDiagnostics({ uri: e.document.uri, diagnostics: [] });
});

// Config or token files changed on disk — rebuild the token index
connection.onDidChangeWatchedFiles(() => revalidateAll());

function fixAllEdits(doc: TextDocument): TextEdit[] {
  const findings = (findingsByUri.get(doc.uri) ?? []).filter((f) => f.match?.autofixable);
  return findings
    .map((f) => {
      const replacement = replacementFor(f);
      if (!replacement) return null;
      return TextEdit.replace(
        { start: doc.positionAt(f.start), end: doc.positionAt(f.end) },
        replacement,
      );
    })
    .filter((e): e is TextEdit => e !== null);
}

connection.onCodeAction((params) => {
  const doc = documents.get(params.textDocument.uri);
  if (!doc) return [];
  const findings = findingsByUri.get(doc.uri) ?? [];
  const actions: CodeAction[] = [];

  for (const f of findings) {
    const replacement = replacementFor(f);
    if (!f.match || !replacement) continue;
    const range = { start: doc.positionAt(f.start), end: doc.positionAt(f.end) };
    const overlaps =
      range.start.line <= params.range.end.line && range.end.line >= params.range.start.line;
    if (!overlaps) continue;
    actions.push({
      title: `Replace ${f.rawValue} with ${f.match.token}`,
      kind: CodeActionKind.QuickFix,
      isPreferred: f.match.autofixable,
      edit: { changes: { [doc.uri]: [TextEdit.replace(range, replacement)] } },
    });
  }

  const allEdits = fixAllEdits(doc);
  if (allEdits.length > 0) {
    actions.push({
      title: `dtlint: fix all ${allEdits.length} auto-fixable token violation(s)`,
      kind: CodeActionKind.SourceFixAll,
      edit: { changes: { [doc.uri]: allEdits } },
    });
  }
  return actions;
});

connection.onExecuteCommand(async (params) => {
  if (params.command !== FIX_ALL_COMMAND) return;
  const uri = params.arguments?.[0] as string | undefined;
  const doc = uri ? documents.get(uri) : undefined;
  if (!doc) return;
  const edits = fixAllEdits(doc);
  if (edits.length === 0) return;
  await connection.workspace.applyEdit({ changes: { [doc.uri]: edits } });
});

documents.listen(connection);
connection.listen();
