# MCP Manifest Guard

Check MCP configuration and tool contracts in VS Code or Cursor before another client depends on them. Diagnostics run locally. The extension never starts your servers, evaluates commands from JSON, or uploads a manifest. No account, API key, paid dependency or Marketplace install required.

## Install

Download `mcp-manifest-guard-1.0.1.vsix` from the [v1.0.1 release](https://github.com/rxlee123/vscode-mcp-manifest-guard/releases/tag/v1.0.1). In the download directory, run:

```sh
code --install-extension ./mcp-manifest-guard-1.0.1.vsix
```

Use `cursor` instead of `code` for Cursor, or select **Extensions: Install from VSIX…** in the Command Palette. Requires a desktop editor compatible with VS Code 1.85+. After download, installation and linting work offline.

## Try it in 10 seconds

Open `examples/sample-workspace` from this repository. Open `buggy.mcp.json`, then **View → Problems**: look for a duplicate tool name, missing `inputSchema`, an invalid type, a missing transport, a floating package version and an undeclared required parameter. The examples are synthetic; don't run them as server configurations.

Both `before.mcp.json` and `after.mcp.json` are valid. Run **MCP Guard: Compare Two MCP Manifests** and select them in that order. Expect four findings in **Output → MCP Guard** and **Problems**: `list` disappeared, `query` became required and no longer accepts null, and `format` lost its text option. Editing the current document clears comparison diagnostics; rerun to refresh the report.

## What it checks

- Open, edit or save `mcp.json` (including `.cursor/mcp.json`), `claude_desktop_config.json`, `tools-list.json` or `*.mcp.json`. In JSON mode, comments and trailing commas are errors. JSON with Comments mode accepts both.
- `servers` / `mcpServers`: nonempty `command` or `url`, simple npx/uvx version pins and possible credential literals in `env`. Warnings do not echo values. Use your client's supported environment references, not literal credentials.
- `tools` / JSON-RPC `result.tools`: unique names, object input schemas, property types, enums and required fields. Missing fields point at the nearest available name or opening delimiter.
- **MCP Guard: Compare Manifest Against Git HEAD** compares the active editor buffer, including unsaved changes, to its last committed version using local Git. Requires a trusted workspace and a tracked file (8 MiB baseline limit). The two-file command does not need Git. Compare tool exports, not server launch configs.

The comparison checks removed tools, new required inputs and narrower types or enums on shared properties, including nested properties and array items. It is a heuristic, not full JSON Schema compatibility analysis. It doesn't resolve references, composition, arbitrary runner flags or all client-specific settings. Review warnings manually; a clean report is not a guarantee of safety or compatibility.

## Build and test

On Linux with Node.js 22, npm, Git and unzip: `npm ci --ignore-scripts && npm test`. This bundles the JSON parser with esbuild, packages the VSIX and exercises validation, Git, the archive and the bundled extension against a simulated editor API. `npm run package` rebuilds only. MIT; see `THIRD_PARTY_NOTICES.txt` for the bundled Microsoft jsonc-parser license.

## Related tools by RannyX

For CI, see the [open-source agent CI MCP server](https://github.com/rxlee123/agent-ci-mcp-server) and [local developer tools](https://rxlee123.github.io/). Optional paid resources: [MCP Guard & Eval Pro Kit ($15)](https://rxlee3.gumroad.com/l/qbytca) and [5-in-1 Suite ($39)](https://rxlee3.gumroad.com/l/qklfjg). Neither is required by the extension.

The [7-in-1 All-Access Suite ($49)](https://rxlee3.gumroad.com/l/memccg) saves $80 compared with buying all seven kits separately.

For a quick browser-based check, try the free [MCP Manifest Validator](https://rxlee123.github.io/tools/mcp-manifest-validator.html) alongside the local extension.

For a review beyond manifest syntax, try the [MCP Server Security & Threat-Model Readiness Auditor](https://rxlee123.github.io/tools/mcp-security-auditor.html).

## RannyX tools, servers & services

Try [MCP Schema Linter](https://rxlee123.github.io/tools/mcp-schema-linter.html) or browse the [full seven-tool directory](https://rxlee123.github.io/tools/) — free browser tools with no CDN dependencies.

For policy checks, try the free interactive [MCP Guard Policy Simulator](https://rxlee123.github.io/tools/mcp-guard-policy-simulator.html) — no install, upload, or account required.

Related live Official MCP Registry / GHCR Docker servers: [agent-ci-mcp-server](https://github.com/rxlee123/agent-ci-mcp-server) (`io.github.rxlee123/agent-ci-mcp-server`, `ghcr.io/rxlee123/agent-ci-mcp-server`), [mcp-guard-mcp-server](https://github.com/rxlee123/mcp-guard-mcp-server) (`io.github.rxlee123/mcp-guard-mcp-server`, `ghcr.io/rxlee123/mcp-guard-mcp-server`), and [rag-eval-mcp-server](https://github.com/rxlee123/rag-eval-mcp-server) (`io.github.rxlee123/rag-eval-mcp-server`, `ghcr.io/rxlee123/rag-eval-mcp-server`).

[RannyX Engineering Studio fixed-scope services](https://rxlee123.github.io/#services) · [MCP Guard & Eval Pro Kit ($15)](https://rxlee3.gumroad.com/l/qbytca) · [Complete 5-in-1 Suite ($39)](https://rxlee3.gumroad.com/l/qklfjg).

<!-- RannyX ecosystem links -->
