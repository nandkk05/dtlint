import * as path from 'path';
import * as vscode from 'vscode';
import {
  LanguageClient,
  TransportKind,
  type LanguageClientOptions,
  type ServerOptions,
} from 'vscode-languageclient/node';

let client: LanguageClient | undefined;
let statusBar: vscode.StatusBarItem;

const DOCUMENT_SELECTOR = [
  'css',
  'scss',
  'less',
  'javascript',
  'javascriptreact',
  'typescript',
  'typescriptreact',
  'vue',
].map((language) => ({ scheme: 'file', language }));

function updateStatusBar(editor: vscode.TextEditor | undefined): void {
  if (!editor) {
    statusBar.hide();
    return;
  }
  const count = vscode.languages
    .getDiagnostics(editor.document.uri)
    .filter((d) => d.source === 'dtlint').length;
  statusBar.text = count === 0 ? '$(check) dtlint' : `$(warning) dtlint: ${count}`;
  statusBar.tooltip = `${count} hardcoded design value(s) in ${path.basename(editor.document.uri.fsPath)}`;
  statusBar.show();
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const serverModule = context.asAbsolutePath(path.join('dist', 'server.js'));
  const serverOptions: ServerOptions = {
    run: { module: serverModule, transport: TransportKind.ipc },
    debug: {
      module: serverModule,
      transport: TransportKind.ipc,
      options: { execArgv: ['--inspect=6009'] },
    },
  };

  const clientOptions: LanguageClientOptions = {
    documentSelector: DOCUMENT_SELECTOR,
    synchronize: {
      // Server rebuilds its token index when config or token files change
      fileEvents: vscode.workspace.createFileSystemWatcher(
        '**/{.dtlintrc,.dtlintrc.json,dtlint.config.json,tokens*.json}',
      ),
    },
  };

  client = new LanguageClient('dtlint', 'dtlint', serverOptions, clientOptions);
  await client.start();

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  context.subscriptions.push(
    statusBar,
    vscode.window.onDidChangeActiveTextEditor(updateStatusBar),
    vscode.languages.onDidChangeDiagnostics(() => updateStatusBar(vscode.window.activeTextEditor)),
    vscode.commands.registerCommand('dtlint.fixAllInFile', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !client) return;
      await client.sendRequest('workspace/executeCommand', {
        command: 'dtlint.applyAllFixes',
        arguments: [editor.document.uri.toString()],
      });
    }),
  );
  updateStatusBar(vscode.window.activeTextEditor);
}

export async function deactivate(): Promise<void> {
  statusBar?.dispose();
  await client?.stop();
}
