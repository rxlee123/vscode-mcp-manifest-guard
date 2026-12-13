const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { compare, readHead } = require('../src/compare');
const manifest = (property = {}, required = []) => JSON.stringify({tools:[{
  name:'lookup', inputSchema:{type:'object', properties:{term:property}, required}
}]});
const blank = '{"tools":[]}';
const diff = (a, b) => compare(manifest(a), manifest(b)).map(issue => issue.code);

test('removed tool points to current array', () => {
  const [issue] = compare(manifest(), blank);
  assert.equal(issue.code, 'removed');
  assert.equal(issue.start, 9);
  assert.match(issue.message, /lookup/);
});
test('added tool is compatible', () => assert.deepEqual(compare(blank, manifest()), []));
test('newly required points to name in required, not properties', () => {
  const current = manifest({}, ['term']);
  const [issue] = compare(manifest(), current);
  assert.equal(issue.code, 'new-required');
  assert.equal(issue.start, current.lastIndexOf('"term"'));
});
test('optional again is compatible', () => assert.deepEqual(compare(manifest({},['term']), manifest()), []));
test('nullable narrowed', () => assert.deepEqual(diff({type:['string','null']},{type:'string'}), ['narrower-type']));
test('number to integer narrows', () => assert.deepEqual(diff({type:'number'},{type:'integer'}), ['narrower-type']));
test('integer to number widens', () => assert.deepEqual(diff({type:'integer'},{type:'number'}), []));
test('new type constraint', () => assert.deepEqual(diff({}, {type:'string'}), ['narrower-type']));
test('dropped type constraint', () => assert.deepEqual(diff({type:'string'},{}), []));
test('narrowed enum', () => assert.deepEqual(diff({enum:['a','b']},{enum:['b']}), ['narrower-enum']));
test('added enum constraint', () => assert.deepEqual(diff({},{enum:[false]}), ['narrower-enum']));
test('expanded enum', () => assert.deepEqual(diff({enum:[1]},{enum:[2,1]}), []));
test('enum objects ignore key order', () => assert.deepEqual(diff({enum:[{x:1,y:2}]},{enum:[{y:2,x:1}]}), []));
test('nested array item changes', () => assert.deepEqual(diff({items:{type:'number'}},{items:{type:'boolean'}}), ['narrower-type']));
test('RPC result vs bare list', () => assert.deepEqual(compare(`{"result":${manifest()}}`, manifest()), []));
test('invalid baseline cannot produce false clean result', () => assert.throws(() => compare('{', blank), /Baseline/));
test('server config is not a tool export', () => assert.throws(() => compare(blank, '{"servers":{}}'), /Current/));
test('invalid current inputSchema cannot produce false clean result', () => assert.throws(() => compare(blank, '{"tools":[{}]}'), /Current/));

test('HEAD compares nested tracked file, not staged or worktree version', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const git = (...args) => execFileSync('git', args, {cwd:root});
  git('init','-q');
  fs.mkdirSync(path.join(root,'data files'));
  const file = path.join(root,'data files','one & two.mcp.json');
  fs.writeFileSync(file,manifest());
  git('add','.');
  git('-c','user.name=Fixture','-c','user.email=fixture@example.org','-c','commit.gpgsign=false','commit','-qm','fixture');
  fs.writeFileSync(file,blank);
  git('add','.');
  const head = await readHead(file);
  assert.equal(head,manifest());
  assert.equal(compare(head, blank)[0].code, 'removed');
  await assert.rejects(readHead(path.join(root,'untracked.json')), /HEAD/);
});
