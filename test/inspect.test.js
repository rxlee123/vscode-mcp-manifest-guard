const test = require('node:test');
const assert = require('node:assert/strict');
const { inspect, matches } = require('../src/inspect');
const lint = value => inspect(JSON.stringify(value)).issues.map(i => i.code);
const server = config => ({ mcpServers: { demo: config } });
const tool = schema => ({ name: 'find', inputSchema: schema });
const tools = (...tools) => ({ tools });

test('points at the unexpected token in malformed JSON, not the whole document', () => {
  const text = '{\r\n "tools": ]}';
  const [issue] = inspect(text).issues;
  assert.equal(issue.code, 'json');
  assert.equal(text.slice(issue.start, issue.end), ']');
});

for (const name of ['mcp.json', '.cursor/mcp.json', 'C:\\a\\claude_desktop_config.json', 'tools-list.json', 'before.mcp.json']) {
  test(`recognizes ${name}`, () => assert.ok(matches(name)));
}
test('ignores unrelated JSON', () => assert.ok(!matches('package.json')));
test('strict JSON rejects comments and trailing commas', () => assert.ok(inspect('{/*x*/"tools":[],}').issues.length));
test('JSONC allows comments and trailing commas', () => assert.deepEqual(inspect('{/*x*/"tools":[],}', true).issues, []));
test('empty file has a syntax diagnostic', () => assert.equal(inspect('').issues[0].code, 'json'));
for (const [name, value, codes] of [
  ['empty root', {}, ['shape']], ['non-object', null, ['shape']],
  ['valid stdio', server({command:'node'}), []], ['valid HTTP', {servers:{a:{url:'https://example.org'}}}, []],
  ['missing transport', server({}), ['transport']], ['blank command', server({command:' '}), ['transport']],
  ['wrong servers shape', {servers:[]}, ['servers']], ['non-object server', server(null), ['transport']],
  ['unpinned npx', server({command:'npx',args:['-y','@demo/server']}), ['pin']],
  ['floating npx', server({command:'npx',args:['demo@latest']}), ['pin']],
  ['fixed npx', server({command:'npx',args:['@demo/server@1.0.0']}), []],
  ['floating uvx', server({command:'uvx',args:['demo']}), ['pin']],
  ['fixed uvx', server({command:'uvx',args:['demo==2.0.1']}), []],
  ['literal env', server({command:'node',env:{API_KEY:String(123)}}), ['env']],
  ['env reference', server({command:'node',env:{API_KEY:'${env:DEMO}'}}), []],
  ['ordinary env', server({command:'node',env:{PORT:'8080'}}), []],
  ['tools not array', {tools:{}}, ['tools']], ['RPC wrapper', {result:tools(tool({type:'object'}))}, []],
  ['missing name', tools({inputSchema:{type:'object'}}), ['name']],
  ['missing inputSchema', tools({name:'find'}), ['schema']], ['missing type', tools(tool({})), ['object']],
  ['wrong type', tools(tool({type:'string'})), ['object']],
  ['invalid properties', tools(tool({type:'object',properties:[]})), ['properties']],
  ['invalid required', tools(tool({type:'object',required:'x'})), ['required']],
  ['undeclared param', tools(tool({type:'object',required:['x']})), ['undeclared']],
  ['empty enum', tools(tool({type:'object',properties:{q:{enum:[]}}})), ['enum']],
  ['bad property type', tools(tool({type:'object',properties:{q:{type:'str'}}})), ['type']],
  ['duplicate tool', tools(tool({type:'object'}),tool({type:'object'})), ['duplicate']]
]) test(name, () => assert.deepEqual(lint(value), codes));
test('duplicate tool points at second name after astral unicode', () => {
  const value = {note:'😀', ...tools(tool({type:'object'}),tool({type:'object'}))};
  const text = JSON.stringify(value, null, 2);
  const [issue] = inspect(text).issues;
  assert.equal(issue.start, text.lastIndexOf('"find"'));
  assert.equal(issue.end, issue.start + 6);
});
test('env messages never echo literal values', () => {
  const [issue] = inspect(JSON.stringify(server({command:'node',env:{TOKEN:'example-only'}}))).issues;
  assert.doesNotMatch(issue.message,/example-only/);
});
