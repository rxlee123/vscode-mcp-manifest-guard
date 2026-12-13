const { execFile } = require('node:child_process');
const path = require('node:path');
const { isDeepStrictEqual, promisify } = require('node:util');
const { getNodeValue } = require('jsonc-parser');
const { inspect, at, entries, list, finding } = require('./inspect');

async function readHead(file) {
  try {
    // Git resolves HEAD:./name relative to cwd, including in nested worktrees.
    const { stdout } = await promisify(execFile)('git', ['show', `HEAD:./${path.basename(file)}`], {
      cwd: path.dirname(file), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 10000,
      windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' }
    });
    return stdout;
  } catch {
    throw new Error('Cannot read Git HEAD. Check Git, the tracked file and the 8 MiB limit.');
  }
}

function parse(text, label, jsonc) {
  const { tools, issues } = inspect(text, jsonc);
  if (!tools || issues.some(i => i.severity === 'error')) {
    throw new Error(`${label}: expected a valid tools or result.tools array. Fix manifest errors first.`);
  }
  return tools;
}

function compare(before, after, beforeJsonc = false, afterJsonc = false) {
  const oldTools = parse(before, 'Baseline', beforeJsonc);
  const current = parse(after, 'Current', afterJsonc);
  const changes = [];
  const report = (...args) => changes.push(finding(...args));
  const byName = new Map(list(current).map(tool => [at(tool, 'name').value, tool]));
  for (const tool of list(oldTools)) {
    const name = at(tool, 'name').value;
    const next = byName.get(name);
    const label = JSON.stringify(name);
    if (!next) report(current, 'removed', `Removed tool ${label}.`);
    else compareSchema(at(tool, 'inputSchema'), at(next, 'inputSchema'), label, report);
  }
  return changes;
}

const types = node => node?.type === 'array' ? list(node).map(t => t.value) : node ? [node.value] : [];
function compareSchema(before, after, label, report) {
  const prior = new Set(list(at(before, 'required')).map(item => item.value));
  for (const key of list(at(after, 'required'))) {
    if (!prior.has(key.value)) report(key, 'new-required', `${label}: newly required ${JSON.stringify(key.value)}.`);
  }
  const previous = types(at(before, 'type'));
  const type = at(after, 'type');
  const allowed = types(type);
  const accepts = t => allowed.includes(t) || (t === 'integer' && allowed.includes('number'));
  if (type && (!previous.length || !previous.every(accepts))) {
    report(type, 'narrower-type', `${label}: input type narrowed or changed.`);
  }
  const values = at(after, 'enum');
  if (values) {
    const old = list(at(before, 'enum')).map(getNodeValue);
    const allowedValues = list(values).map(getNodeValue);
    if (!old.length || old.some(v => !allowedValues.some(w => isDeepStrictEqual(v, w)))) {
      report(values, 'narrower-enum', `${label}: enum now restricts previously allowed values.`);
    }
  }
  const oldProps = new Map(entries(at(before, 'properties')).map(([k,v]) => [k.value,v]));
  for (const [key, child] of entries(at(after, 'properties'))) {
    if (oldProps.has(key.value)) compareSchema(oldProps.get(key.value), child, `${label}.${JSON.stringify(key.value)}`, report);
  }
  const items = at(after, 'items');
  if (items && at(before, 'items')) compareSchema(at(before, 'items'), items, `${label}[]`, report);
}

module.exports = { compare, readHead };
