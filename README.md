# ElastiDB — Elasticsearch & OpenSearch Studio + Read-Only AI Copilot

**ElastiDB** is a Manifest V3 Chrome Extension for managing **Elasticsearch (v1–v9)** and **OpenSearch (v1–v3)** clusters, combining comprehensive cluster administration with an **Architect & Developer Lab** and a **strictly read-only, grounded AI Copilot** with **MCP server integration**.

![ElastiDB Dashboard & Read-Only AI Copilot](docs/screenshots/08-ai-copilot-readonly.png)

---

## Key Features

- **Multi-Cluster Management & Diagnostics**: Save multiple clusters with environment badges (`local`, `dev`, `staging`, `production`), Basic/API Key/Bearer auth, optional **session-only credentials**, optional **read-only cluster lock**, and categorized error diagnostics (`network`, `cors`, `auth`, `tls`, `timeout`, `api_error`).
- **Cluster Dashboard & Live Resource Monitoring**: Health status, node/shard counters, document totals, storage metrics, one-click **Diagnose with AI**, plus a dedicated **Monitoring** page with auto-polling time-series graphs for CPU %, JVM Heap %, Disk %, Search QPS & Indexing Rate, Operation Latency, and per-node/index bar charts.
- **Nodes & Visual Shard Allocation Matrix**: Node CPU/JVM Heap/Disk metrics alongside an interactive `Index × Node` shard matrix (Primary, Replica, Unassigned) with click-to-explain (`_cluster/allocation/explain`).
- **Indices, Documents, Templates, Aliases, Snapshots & Tasks**: Multi-token smart fuzzy search (e.g. `"logs 2026"`), create/open/close/delete index (with production confirmation), mapping/settings/stats inspector, visual query builder + JSON DSL, inline document CRUD, JSON export, alias & template viewer, snapshot manager, and live `_tasks` monitor.
- **Multi-Tab REST Console**: Endpoint autocomplete from cluster indices & ES APIs, Query Library, Request History, `Ctrl+Enter` execution, and Copy as cURL / Fetch.
- **Architect & Developer Lab**:
  - **Architecture Audit & Sizing Planner**: Deterministic audit across indices, shard sizes (oversharding / >50 GB shards), replica safety, deleted-document bloat, and mapping field counts, plus an interactive Capacity & Shard Calculator.
  - **Schema Diff & TypeScript Codegen**: Compare mappings between two indices (detecting added, removed, and breaking type changes) and generate TypeScript interfaces directly from live `_mapping`.
  - **Text Analyzer Workbench**: Inspect exact tokenization, positions, offsets, and types via `_analyze`.
  - **Query Profiler**: Run `_search` with `profile: true` and inspect per-shard Lucene execution timings.
- **Read-Only Grounded AI Copilot + MCP Support**:
  - Supports **OpenAI (GPT)**, **Google Gemini**, **Anthropic Claude**, and **OpenAI-compatible** endpoints (Ollama, LM Studio, Groq, OpenRouter).
  - Supports **MCP (Model Context Protocol)** servers over Streamable HTTP / JSON-RPC (`tools/list` + `tools/call`).
  - **Strict Read-Only Guard (`src/services/readonlyGuard.ts`)**: Autonomous chat execution is strictly limited to safe read-only operations. Write/mutating queries and write-classified MCP tools are blocked from executing in chat and instead surfaced as reviewable **Write Suggestion** cards with **Open in REST Console**.
  - **Anti-Hallucination Grounding**: Copilot inspects live cluster mappings, indices, and stats via tool calls and shows expandable **Verified Tool Calls** traces.

---

## Screenshots

| Cluster Dashboard | Architect & Developer Lab |
|---|---|
| ![Dashboard](docs/screenshots/01-dashboard.png) | ![Architect Audit](docs/screenshots/06-architect-audit.png) |

| Nodes & Shard Matrix | Schema Diff & TS Codegen |
|---|---|
| ![Nodes and Shards](docs/screenshots/02-nodes-shards.png) | ![Schema Diff](docs/screenshots/07-schema-diff-ts.png) |

---

## Quick Start (Load Unpacked in Chrome)

```bash
npm install
npm run build
```

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `dist/` folder.

---

## Documentation & Guides

- **GitHub Pages Docs Portal:** [https://techwasti-infotech.github.io/elastiDB/](https://techwasti-infotech.github.io/elastiDB/) (Privacy Policy: `https://techwasti-infotech.github.io/elastiDB/privacy.html`) — deployed automatically via [.github/workflows/pages.yml](.github/workflows/pages.yml)
- **[Usage Guide](docs/USAGE_GUIDE.md)** — Step-by-step walkthrough of every feature, LLM/MCP setup, and shortcuts
- **[Architecture & Security Design](docs/ARCHITECTURE.md)** — MV3 extension structure, Read-Only Guard rules, and grounding loop
- **[Chrome Web Store Publishing Guide](docs/CHROME_WEB_STORE_PUBLISHING.md)** — Packaging, store listing, permission justifications, and automated CWS release setup
- **[Contributing Guide](CONTRIBUTING.md)** — Local dev setup, scripts, security invariants, and commit conventions
- **[Pull Request Guide](docs/PULL_REQUEST_GUIDE.md)** & **[PR Template](.github/PULL_REQUEST_TEMPLATE.md)** — Review checklist and CI expectations

---

## Testing & CI/CD

- **Unit tests (Vitest)**: `npm run test:unit` (or `node ./node_modules/vitest/vitest.mjs run`)
- **End-to-End Chrome Extension tests (Playwright)**: `npm run test:e2e` (or `node ./node_modules/@playwright/test/cli.js test`)
- **Regenerate Screenshots**: `node scripts/capture-screenshots.mjs`
- **CI ([.github/workflows/ci.yml](.github/workflows/ci.yml))**: Runs typecheck, unit tests, MV3 build, manifest validation, Playwright E2E extension tests, and uploads `elastidb-chrome-extension.zip` as an artifact.
- **Release ([.github/workflows/release.yml](.github/workflows/release.yml))**: Triggered on `v*` tags or manual dispatch — packages `elastidb-chrome-extension-v<version>.zip`, attaches it to a GitHub Release, and optionally publishes to the Chrome Web Store when `ENABLE_CWS_PUBLISH=true` and `CHROME_EXTENSION_ID`, `CHROME_CLIENT_ID`, `CHROME_CLIENT_SECRET`, and `CHROME_REFRESH_TOKEN` secrets are configured.
