const { parseTree, printParseErrorCode, findNodeAtLocation } = require('jsonc-parser');

function matches(path) {
  return /^(?:mcp|claude_desktop_config|tools-list|.+\.mcp)\.json$/i.test(path.split(/[\\/]/).pop());
}

const at = (node, ...path) => node && findNodeAtLocation(node, path);
const entries = node => node?.type === 'object' ? node.children.map(p => p.children) : [];
const list = node => node?.type === 'array' ? node.children : [];
const string = node => node?.type === 'string' && node.value.trim() !== '';

// Container-level findings point at the opening delimiter, not a multi-line block.
function finding(node, code, message, severity = 'error') {
  const start = node.offset;
  return { code, message, severity, start, end: start + (node.children ? 1 : node.length) };
}

function inspect(text, jsonc = false) {
  const errors = [];
  const issues = [];
  let root;
  try {
    root = parseTree(text.replace(/^\uFEFF/, ' '), errors, {
      allowTrailingComma: jsonc, disallowComments: !jsonc
    });
  } catch {
    return { issues: [finding({offset: 0, length: 1}, 'json', 'Manifest too deeply nested.')] };
  }
  if (errors.length) {
    return { issues: errors.map(e => finding(e, 'json', `Invalid JSON: ${printParseErrorCode(e.error)}`)) };
  }
  const tools = at(root, 'tools') || at(root, 'result', 'tools');
  const configs = [at(root, 'mcpServers'), at(root, 'servers')].filter(Boolean);
  const report = (...args) => issues.push(finding(...args));
  if (!tools && !configs.length) report(root, 'shape', 'Expected servers, mcpServers, tools or result.tools.');
  for (const config of configs) {
    if (config.type !== 'object') report(config, 'servers', 'Expected an object keyed by server name.');
    for (const [key, server] of entries(config)) checkServer(key, server, report);
  }
  if (tools && tools.type !== 'array') report(tools, 'tools', 'Expected an array of tools.');
  const names = new Set();
  for (const tool of list(tools)) {
    const name = at(tool, 'name');
    if (!string(name)) report(name || tool, 'name', 'Provide a non-empty tool name.');
    else if (names.has(name.value)) report(name, 'duplicate', 'Duplicate tool name.');
    else names.add(name.value);
    const schema = at(tool, 'inputSchema');
    if (schema?.type !== 'object') report(schema || name || tool, 'schema', 'Provide an inputSchema object.');
    else if (at(schema, 'type')?.value !== 'object') report(at(schema, 'type') || schema, 'object', 'Set inputSchema.type to "object".');
    else checkSchema(schema, report);
  }
  return { tools, issues };
}

function checkServer(key, server, report) {
  const command = at(server, 'command');
  const url = at(server, 'url');
  if (!string(command) && !string(url)) report(command || url || key, 'transport', 'Provide a non-empty command or url.');
  const runner = string(command) && command.value.split(/[\\/]/).pop().replace(/\.(cmd|exe)$/i, '');
  if (runner === 'npx' || runner === 'uvx') {
    const pkg = list(at(server, 'args')).find(arg => string(arg) && !arg.value.startsWith('-'));
    const fixed = runner === 'npx' ? /@\d+\.\d+\.\d+(?:-[\w.-]+)?$/ : /==\d+(?:\.\d+)+(?:[a-z]+\d+)?$/;
    if (pkg && !fixed.test(pkg.value)) report(pkg, 'pin', `Pin the ${runner} package to an exact version.`, 'warning');
  }
  for (const [name, value] of entries(at(server, 'env'))) {
    if (string(value) && !/^\$\{[^}]+\}$/.test(value.value) &&
      (/(?:token|secret|passw(?:or)?d|api[_-]?key|private[_-]?key)/i.test(name.value) || /^(?:sk-|gh[pousr]_|Bearer )\S{12,}/i.test(value.value))) {
      report(value, 'env', 'Possible credential literal. Use an environment reference supported by your client.', 'warning');
    }
  }
}

const kinds = new Set(['null', 'string', 'number', 'integer', 'boolean', 'array', 'object']);
function checkSchema(node, report) {
  const props = at(node, 'properties');
  const required = at(node, 'required');
  const type = at(node, 'type');
  const values = at(node, 'enum');
  if (type && !(type.type === 'array' ? list(type).length && list(type).every(t => kinds.has(t.value)) : kinds.has(type.value))) {
    report(type, 'type', 'Use a JSON Schema type or non-empty array of types.');
  }
  if (values && !list(values).length) report(values, 'enum', 'Use a non-empty enum array.');
  if (props && props.type !== 'object') report(props, 'properties', 'Expected an object of property schemas.');
  if (required && required.type !== 'array') report(required, 'required', 'Expected an array of required property names.');
  const seen = new Set();
  const declared = new Set(entries(props).map(([key]) => key.value));
  for (const item of list(required)) {
    if (item.type !== 'string' || seen.has(item.value)) report(item, 'required', 'Expected a unique property name.');
    else if (!declared.has(item.value)) report(item, 'undeclared', 'Required property not declared here. Check composed schemas.', 'warning');
    seen.add(item.value);
  }
  for (const [, child] of entries(props)) checkSchema(child, report);
  const items = at(node, 'items');
  if (items?.type === 'object') checkSchema(items, report);
}

module.exports = { inspect, matches, at, entries, list, finding };
