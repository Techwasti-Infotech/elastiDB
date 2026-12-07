# ElastiDB Usage Guide

**ElastiDB** is a Manifest V3 Chrome Extension for managing **Elasticsearch (v1–v9)** and **OpenSearch (v1–v3)** clusters, combining cluster administration, an Architect & Developer Lab, and a **strictly read-only AI Copilot** with MCP support.

---

## Table of Contents

1. [Installation in Chrome](#1-installation-in-chrome)
2. [Connecting a Cluster](#2-connecting-a-cluster)
3. [Cluster Dashboard](#3-cluster-dashboard)
4. [Nodes & Shard Allocation Matrix](#4-nodes--shard-allocation-matrix)
5. [Indices, Documents & REST Console](#5-indices-documents--rest-console)
6. [Architect & Developer Lab](#6-architect--developer-lab)
7. [Configuring LLM Providers & MCP Servers](#7-configuring-llm-providers--mcp-servers)
8. [Using the Read-Only AI Copilot](#8-using-the-read-only-ai-copilot)
9. [Keyboard Shortcuts](#9-keyboard-shortcuts)

---

## 1. Installation in Chrome

1. Build the extension bundle:
   ```bash
   npm install
   npm run build
   ```
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `dist/` directory.
5. Pin **ElastiDB** to your Chrome toolbar and click its icon to open the quick launcher popup or full studio tab.

---

## 2. Connecting a Cluster

Open **Settings → Clusters**:

- **Cluster Name & URL**: Give your cluster a memorable label and base URL (e.g., `http://localhost:9200` or `https://search.internal:9200`).
- **Environment Badge**: Tag as `local`, `dev`, `staging`, or `production`.
  - Clusters marked **`production`** require typing the exact index name before confirming any index deletion in the UI.
- **Authentication**: Choose `None`, `Basic (Username / Password)`, `Elastic API Key`, or `Bearer Token`.
- **Session-Only Credentials**: Enable this checkbox to keep passwords/API keys/tokens strictly in `chrome.storage.session` (cleared when the browser closes, never written to `chrome.storage.local`).
- **Read-Only Cluster Lock**: Enable to disable all UI mutating controls (`Create Index`, `Delete`, `Add/Edit Document`, `PUT`/`DELETE` in REST Console) for extra protection on sensitive environments.
- Click **Test Connection** to verify reachability and view categorized diagnostics (`network`, `cors`, `auth`, `tls`, `timeout`, or `api_error`), or **Save & Connect**.

---

## 3. Cluster Dashboard & Resource Monitoring

![Cluster Dashboard](screenshots/01-dashboard.png)

- Displays live cluster health (`green`, `yellow`, `red`), active shard percentage, node count, active vs. unassigned shards, total indices & documents, total store size, and engine/Lucene version.
- Click **Diagnose with AI** to immediately ask the Read-Only AI Copilot to analyze cluster health, unassigned shards, and largest indices.
- Click **Browse Docs** on any top index to jump straight into the **Documents Explorer**.

### Live Resource Monitoring Graphs

![Cluster Resource Monitoring](screenshots/10-monitoring.png)

Open **Monitoring** in the sidebar (or `Ctrl+K` → `Resource Monitoring`) to watch live cluster telemetry polled from `/_nodes/stats/os,jvm,fs,indices,thread_pool`:
- **Time-Series Graphs**: Average & Peak CPU %, JVM Heap & Disk %, Search QPS & Indexing Rate (ops/s), and Average Search/Indexing Latency (ms).
- **Per-Node & Storage Breakdowns**: Horizontal bar charts comparing per-node JVM Heap usage and top indices by disk storage, plus segment memory, query cache memory, and thread-pool rejections.
- **Polling Controls**: Switch auto-refresh interval (`5s`, `10s`, `30s`), **Pause/Resume**, or click **Sample Now** / **Analyze Load with AI**.

---

## 4. Nodes & Shard Allocation Matrix

![Nodes & Shard Matrix](screenshots/02-nodes-shards.png)

- **Node Cards**: Inspect per-node CPU %, JVM Heap usage, Disk utilization, roles (`master`, `data`, `ingest`), document counts, and search query totals.
- **Shard Allocation Matrix**: Visual `Index × Node` grid showing Primary (`P0`, `P1`, ...), Replica (`R0`, `R1`, ...), and **Unassigned** shards.
- **Click-to-Explain**: Click any shard badge (especially unassigned amber badges) to run `POST /_cluster/allocation/explain` and inspect the exact allocation decision JSON.

---

## 5. Indices, Documents & REST Console

### Indices Management
![Indices Page](screenshots/03-indices.png)
- **Smart Multi-Token Filtering**: Type space-separated tokens such as `logs 2026` to match `my-logs-2026-02`.
- **Inspect Drawer**: View live `_mapping`, `_settings`, `_stats`, and `_alias` JSON for any index.
- **Lifecycle Controls**: Create indices, open/close indices, or delete indices (with production confirmation guard).

### Documents Explorer
![Documents Explorer](screenshots/04-documents.png)
- Switch between **Visual Builder** (`match`, `term`, `wildcard`, `exists` filters) and **JSON DSL** mode.
- Click any row to inspect the full `_source` JSON, add/edit/delete documents (when not locked read-only), or export search hits to JSON.

### Multi-Tab REST Console
![REST Console](screenshots/05-rest-console.png)
- Open multiple request tabs simultaneously.
- Path input provides autocomplete suggestions from live cluster indices and common Elasticsearch APIs.
- Press `Ctrl+Enter` (`Cmd+Enter` on macOS) to send a request, save frequent queries to the **Query Library**, revisit recent requests in **History**, or **Copy cURL** / **Copy Fetch**.

---

## 6. Architect & Developer Lab

Open **Architect Lab** from the sidebar (or `Ctrl+K` → `Architect & Dev Lab`) to access four specialized engineering tools:

### A. Architecture Audit & Capacity Planner
![Architect Lab Audit & Sizing](screenshots/06-architect-audit.png)
- **Live Cluster Architecture Findings**: Deterministic checks (zero AI guesswork) across your cluster for:
  - Oversharded indices (`< 100 MB/shard` across multiple primaries)
  - Oversized shards (`> 50 GB/shard`)
  - Zero-replica high-availability risks and single-node unassigned replicas
  - Deleted-document segment bloat (`> 25%` deleted docs)
  - Mapping explosion risk (high mapped field counts) and cluster shard-to-JVM-heap density (`> 20 shards/GB`)
- Click **Open Suggested Fix in REST Console** to review any suggested remediation command without executing it automatically.
- **Shard & Capacity Planner**: Adjust daily ingestion (GB), retention (days), replicas, target shard size (GB), and compression/index factor to compute recommended primary shards/day, total shards, total disk, and minimum JVM heap.

### B. Schema Diff & TypeScript Interface Generator
![Schema Diff & TypeScript Codegen](screenshots/07-schema-diff-ts.png)
- Compare any two indices' live mappings side-by-side to spot **Added**, **Removed**, and **Breaking Type/Analyzer Changes** before reindexing.
- Automatically generates a clean **TypeScript `interface`** from the selected source index mapping (including nested arrays and object hierarchies) with one-click **Copy TS**.

### C. Text Analyzer Workbench
- Test how Elasticsearch/OpenSearch tokenizes text against a specific index + field or built-in analyzer (`standard`, `english`, `simple`, `whitespace`, `keyword`) via `/_analyze`, displaying each token's text, position, character offsets, and token type.

### D. Query Profiler
- Paste any search DSL query and run it with `"profile": true` to visualize per-shard Lucene execution timings sorted from slowest to fastest phase.

---

## 7. Configuring LLM Providers & MCP Servers

Open **Settings → LLM Providers**:
- Supported providers:
  - **OpenAI (`openai`)**: GPT-4o, GPT-4o-mini, o3, etc.
  - **Google Gemini (`gemini`)**: Gemini 2.5 Flash / Pro (`generativelanguage.googleapis.com/v1beta`)
  - **Anthropic Claude (`anthropic`)**: Claude 3.5 / 3.7 / 4 models (`api.anthropic.com/v1`)
  - **OpenAI-Compatible (`openai-compatible`)**: Ollama (`http://localhost:11434/v1`), LM Studio, vLLM, Groq, OpenRouter, Azure OpenAI.

Open **Settings → MCP Servers**:
![Settings MCP Servers](screenshots/09-settings-mcp.png)
- Enter your Streamable HTTP / JSON-RPC MCP endpoint URL and optional JSON auth headers.
- Click **Connect & Discover Tools** to run `initialize` + `tools/list`.
- ElastiDB's **Read-Only Guard** automatically audits every discovered MCP tool:
  - Read-only tools are enabled (green badge).
  - Write or destructive tools are **struck through and blocked** (amber badge) so they can never execute from chat.

---

## 8. Using the Read-Only AI Copilot

![Read-Only AI Copilot](screenshots/08-ai-copilot-readonly.png)

Click **AI Copilot** in the top bar from any screen:
1. **Grounded Answers (Anti-Hallucination)**: Copilot calls read-only inspection tools (`get_cluster_overview`, `list_indices`, `get_index_mapping`, `get_nodes_and_shards`, `audit_cluster_architecture`, `analyze_text_tokens`, `execute_readonly_es_query`, and allowed read-only MCP tools) to fetch live cluster facts before replying. Expand **Verified Tool Calls** under any reply to inspect exact API calls and responses.
2. **Strict Read-Only Enforcement**: Write operations (`PUT`, `DELETE`, `PATCH`, `_doc`, `_bulk`, `_update`, `_delete_by_query`, `_reindex`, `_close`, etc.) can **never** run from chat.
3. **Write Query Suggestions**: When you ask to create, update, or delete data/indices, Copilot verifies the target index/mapping and renders an amber **Write Suggestion (Not Executed)** card. Click **Open in REST Console** to inspect and manually execute it yourself.

---

## 9. Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+K` / `Cmd+K` | Open Quick Jump Command Palette |
| `Ctrl+Enter` / `Cmd+Enter` | Execute active request in REST Console |
| `Enter` | Send message in AI Copilot |
| `Shift+Enter` | Insert newline in AI Copilot |
| `Escape` | Close Command Palette |
