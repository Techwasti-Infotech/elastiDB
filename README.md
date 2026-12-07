# ElastiDB — Elasticsearch & OpenSearch Studio + Read-Only AI Copilot (Chrome Extension MV3)

ElastiDB is a Manifest V3 Chrome extension for managing Elasticsearch (v1–v9) and OpenSearch (v1–v3) clusters, combining Elasticvue-style cluster administration with a **strictly read-only, grounded AI Copilot** and **MCP server integration**.

## Key Capabilities & Improvements Over Elasticvue 2.0

- **Multi-Cluster Management & Diagnostics**: Save multiple clusters with environment badges (`local`, `dev`, `staging`, `production`), Basic/API Key/Bearer auth, optional **session-only credentials**, optional **read-only cluster lock**, and categorized error hints (`network`, `cors`, `auth`, `tls`, `timeout`, `api_error`).
- **Dashboard & Cluster Overview**: Health status, node/shard counters, document totals, storage metrics, top indices, and one-click **Diagnose with AI**.
- **Nodes & Visual Shard Allocation Matrix**: Node CPU/JVM Heap/Disk cards alongside an interactive `Index × Node` shard matrix (Primary, Replica, Unassigned) with click-to-explain (`_cluster/allocation/explain`).
- **Indices, Templates, Aliases, Snapshots & Tasks**: Multi-token smart fuzzy search (e.g. `"logs 2026"`), create/open/close/delete index (with production name confirmation), mapping/settings/stats inspector, alias editor, composable/component/legacy template viewer, snapshot repository manager, and live `_tasks` monitor with cancellation.
- **Documents Explorer**: Visual query builder + raw JSON DSL editor, inline document add/edit/delete, JSON export, and AI query helper.
- **Multi-Tab REST Console**: Path autocomplete from cluster indices & ES endpoints, Query Library, Request History, `Ctrl+Enter` execution, and Copy as cURL / Fetch.
- **Architect & Developer Lab**:
  - **Architecture Audit & Sizing Planner**: Deterministic audit across indices, shard sizing (oversharding / >50 GB shards), replica safety, deleted-document bloat, and high field counts, plus an interactive Capacity & Shard Calculator.
  - **Schema Diff & TypeScript Codegen**: Compare mappings between two indices (detecting added, removed, and breaking type changes) and generate TypeScript interfaces directly from live `_mapping`.
  - **Text Analyzer Workbench**: Inspect exact tokenization, positions, offsets, and types via `_analyze`.
  - **Query Profiler**: Run `_search` with `profile: true` and inspect per-shard Lucene execution timings.
- **Read-Only Grounded AI Copilot + MCP Support**:
  - Supports **OpenAI (GPT)**, **Google Gemini**, **Anthropic Claude**, and **OpenAI-compatible** endpoints (Ollama, LM Studio, Groq, OpenRouter).
  - Supports **MCP (Model Context Protocol)** servers over Streamable HTTP / JSON-RPC (`tools/list` + `tools/call`).
  - **Strict Read-Only Guard (`src/services/readonlyGuard.ts`)**: Autonomous chat execution is strictly restricted to safe read-only operations (`GET`, `HEAD`, and allowlisted read-only `POST` query endpoints). All write/mutating requests (`PUT`, `DELETE`, `PATCH`, `_doc`, `_bulk`, `_update`, `_delete_by_query`, `_reindex`, `_close`, etc.) and write-classified MCP tools are blocked from executing in chat.
  - **Write Query Suggestions**: When asked to perform a write operation, Copilot generates a reviewable **Write Suggestion Card** with an **Open in REST Console** button so you stay in full control.
  - **Anti-Hallucination Grounding**: Copilot inspects live cluster mappings, indices, and stats via tool calls and displays expandable **Verified Tool Calls** traces.

## Build & Install in Chrome

```bash
npm install
npm run build
```

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.

## Testing

- Unit tests (Vitest): `npm run test:unit` (or `node ./node_modules/vitest/vitest.mjs run`)
- End-to-End Chrome Extension tests (Playwright): `npm run test:e2e` (or `node ./node_modules/@playwright/test/cli.js test`)

## GitHub Actions CI/CD

- **CI ([.github/workflows/ci.yml](.github/workflows/ci.yml))**: Runs on pushes and pull requests to `main`/`master` — executes typecheck, unit tests, MV3 build, manifest validation, Playwright E2E extension tests, and uploads `elastidb-chrome-extension.zip` as an artifact.
- **Release ([.github/workflows/release.yml](.github/workflows/release.yml))**: Triggered on `v*` tags or manual dispatch — packages `elastidb-chrome-extension-v<version>.zip`, attaches it to a GitHub Release, and optionally publishes to the Chrome Web Store when `ENABLE_CWS_PUBLISH=true` and `CHROME_EXTENSION_ID`, `CHROME_CLIENT_ID`, `CHROME_CLIENT_SECRET`, and `CHROME_REFRESH_TOKEN` secrets are configured.
