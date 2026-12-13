const vscode = require('vscode');
const { inspect, matches } = require('./inspect');
const { compare, readHead } = require('./compare');

function diagnostics(doc, issues) {
  return issues.map(issue => {
    const range = new vscode.Range(doc.positionAt(issue.start), doc.positionAt(issue.end));
    const level = issue.severity === 'warning' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error;
    const diagnostic = new vscode.Diagnostic(range, issue.message, level);
    diagnostic.source = 'MCP Guard';
    diagnostic.code = issue.code;
    return diagnostic;
  });
}

function activate(context) {
  const { workspace, window, commands, languages } = vscode;
  const problems = languages.createDiagnosticCollection('mcp-guard');
  const breaking = languages.createDiagnosticCollection('mcp-guard-diff');
  const output = window.createOutputChannel('MCP Guard');
  const timers = new Map();
  const jsonc = doc => doc.languageId === 'jsonc';
  const cancel = doc => {
    clearTimeout(timers.get(doc));
    timers.delete(doc);
  };
  function lint(doc) {
    cancel(doc);
    if (!matches(doc.fileName)) return;
    problems.set(doc.uri, diagnostics(doc, inspect(doc.getText(), jsonc(doc)).issues));
  }
  function changed({ document }) {
    breaking.delete(document.uri);
    if (!matches(document.fileName)) return;
    cancel(document);
    timers.set(document, setTimeout(() => lint(document), 200));
  }
  function close(doc) {
    cancel(doc);
    problems.delete(doc.uri);
    breaking.delete(doc.uri);
  }
  function display(doc, baseline, label, baselineJsonc) {
    breaking.clear();
    output.clear();
    const changes = compare(baseline, doc.getText(), baselineJsonc, jsonc(doc));
    const items = diagnostics(doc, changes);
    breaking.set(doc.uri, items);
    output.appendLine(`${label} → ${doc.fileName}: ${items.length} potential breaking change(s)`);
    for (const item of items) {
      const { line, character } = item.range.start;
      output.appendLine(`${line + 1}:${character + 1}  ${item.message}`);
    }
    output.show(true);
  }
  async function head() {
    const doc = window.activeTextEditor?.document;
    if (!workspace.isTrusted) throw new Error('Git comparison requires a trusted workspace.');
    if (doc?.uri.scheme !== 'file') throw new Error('Open a tracked local tool manifest first.');
    const text = await readHead(doc.uri.fsPath);
    if (!doc.isClosed) display(doc, text, 'HEAD', jsonc(doc));
  }
  async function pick(title) {
    const [uri] = await window.showOpenDialog({ title, canSelectMany:false, filters:{ Manifest:['json','jsonc'] } }) || [];
    if (uri) return workspace.openTextDocument(uri);
  }
  async function twoFiles() {
    const baseline = await pick('1/2: Select baseline tool manifest');
    if (!baseline) return;
    const current = await pick('2/2: Select current tool manifest');
    if (!current) return;
    await window.showTextDocument(current);
    display(current, baseline.getText(), baseline.fileName, jsonc(baseline));
  }
  function command(name, fn) {
    return commands.registerCommand(name, async () => {
      try { await fn(); } catch (error) { window.showErrorMessage(`MCP Guard: ${error.message}`); }
    });
  }
  context.subscriptions.push(problems, breaking, output,
    workspace.onDidOpenTextDocument(lint), workspace.onDidSaveTextDocument(lint),
    workspace.onDidChangeTextDocument(changed), workspace.onDidCloseTextDocument(close),
    command('mcpGuard.compareHead', head), command('mcpGuard.compareFiles', twoFiles),
    { dispose() { for (const doc of timers.keys()) cancel(doc); } });
  workspace.textDocuments.forEach(lint);
}

module.exports = { activate };
