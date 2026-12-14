const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const vm = require('node:vm');
const { name, version } = require('../package.json');
const vsix = `${name}-${version}.vsix`;
const extract = file => execFileSync('unzip', ['-p', vsix, `extension/${file}`], { encoding:'utf8' });

test('archive contains extension metadata and no development payload', () => {
  const files = execFileSync('unzip',['-Z1',vsix],{encoding:'utf8'});
  assert.match(files,/extension.vsixmanifest/);
  assert.match(files,/extension\/examples\/sample-workspace\/buggy.mcp.json/);
  assert.doesNotMatch(files,/node_modules|\.git\/|\/test\/|\/src\//);
  const manifest = JSON.parse(extract('package.json'));
  assert.equal(manifest.version, version);
  assert.equal(manifest.main,'./dist/extension.js');
  assert.equal(manifest.homepage,'https://rxlee123.github.io/tools/mcp-schema-linter.html');
  assert.equal(manifest.bugs.url,'https://github.com/rxlee123/vscode-mcp-manifest-guard/issues');
  assert.equal(manifest.icon,'assets/icon-128.png');
  const icon = execFileSync('unzip',['-p',vsix,`extension/${manifest.icon}`]);
  assert.deepEqual(icon,fs.readFileSync(manifest.icon));
  assert.equal(extract('dist/extension.js'),fs.readFileSync('dist/extension.js','utf8'));
});

// Exercise the shipped bundle at its VS Code boundary without a graphical desktop.
function harness() {
  const commands = {}, events = {}, panels = {}, lines = [], errors = [], picks = [];
  const doc = (name, text) => ({
    uri: { scheme:'file', fsPath:name }, fileName:name, languageId:'json', text,
    getText(){return this.text;},
    positionAt(index){
      const lines = this.text.slice(0,index).split('\n');
      return {line:lines.length-1, character:lines.at(-1).length};
    }
  });
  const current = doc('tools-list.json','{\r\n  "tools": [ { "name": "lookup" } ]\r\n}');
  const vscode = {
    DiagnosticSeverity:{Warning:1,Error:0},
    Diagnostic:class {constructor(range,message,severity){Object.assign(this,{range,message,severity});}},
    Range:class {constructor(start,end){Object.assign(this,{start,end});}},
    languages:{createDiagnosticCollection(name){return panels[name] = new Map();}},
    workspace:{textDocuments:[current],isTrusted:false,
      onDidOpenTextDocument:fn=>events.open=fn, onDidSaveTextDocument:fn=>events.save=fn,
      onDidChangeTextDocument:fn=>events.edit=fn, onDidCloseTextDocument:fn=>events.close=fn,
      openTextDocument:async uri=>uri.doc},
    window:{activeTextEditor:{document:current},showErrorMessage:message=>errors.push(message),
      showOpenDialog:async ()=>[{doc:picks.shift()}], showTextDocument:async()=>{},
      createOutputChannel:()=>({clear(){lines.length=0;}, appendLine:s=>lines.push(s),show(){}})},
    commands:{registerCommand:(name,fn)=>commands[name]=fn}
  };
  const module = {exports:{}};
  vm.runInNewContext(extract('dist/extension.js'), {module, exports:module.exports,
    require:name=>name==='vscode'?vscode:require(name),setTimeout,clearTimeout,console});
  module.exports.activate({subscriptions:[]});
  return {current,doc,panels,events,commands,errors,picks,lines};
}

test('activation maps missing schema to the exact UTF-16 line and columns', () => {
  const {current,panels} = harness();
  const [issue] = panels['mcp-guard'].get(current.uri);
  assert.deepEqual(issue.range.start,{line:1,character:23});
  assert.deepEqual(issue.range.end,{line:1,character:31});
});
test('save clears resolved issues, close releases diagnostics', () => {
  const {current,panels,events} = harness();
  current.text = '{"tools":[]}';
  events.save(current);
  assert.equal(panels['mcp-guard'].get(current.uri).length,0);
  events.close(current);
  assert.equal(panels['mcp-guard'].size,0);
});
test('unrelated JSON is ignored on open', () => {
  const {doc,panels,events} = harness();
  events.open(doc('package.json','{'));
  assert.equal(panels['mcp-guard'].size,1);
});
test('untrusted workspace blocks Git comparison', async () => {
  const {commands,errors} = harness();
  await commands['mcpGuard.compareHead']();
  assert.match(errors[0],/trusted/i);
});
test('compare files populates both output and Problems, then invalidates on edit', async () => {
  const {doc,picks,commands,panels,events,lines} = harness();
  const next = doc('next.json','{"tools":[]}');
  picks.push(doc('before.json','{"tools":[{"name":"demo","inputSchema":{"type":"object"}}]}'), next);
  await commands['mcpGuard.compareFiles']();
  assert.match(lines.join('\n'), /Removed tool .*demo/);
  assert.equal(panels['mcp-guard-diff'].get(next.uri)[0].code,'removed');
  events.edit({document:next});
  assert.equal(panels['mcp-guard-diff'].size,0);
});
