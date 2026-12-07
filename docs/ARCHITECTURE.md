# ElastiDB Architecture & Security Design

## Overview

ElastiDB is built with **React 18**, **TypeScript**, **Tailwind CSS v4**, and **Vite** targeting **Chrome Extension Manifest V3 (MV3)**.

```text
elastiDB/
├── public/
│   ├── manifest.json            # MV3 manifest (storage, tabs, http/https host_permissions)
│   └── icons/                   # Extension icons (16, 32, 48, 128)
├── src/
│   ├── background/
│   │   └── background.ts        # MV3 service worker (app launcher + optional proxy fetch)
│   ├── popup/
│   │   └── main.tsx             # Toolbar popup launcher
│   ├── context/
│   │   └── AppContext.tsx       # App state, storage hydration, REST tabs, Copilot orchestration
│   ├── services/
│   │   ├── readonlyGuard.ts     # Strict read-only HTTP & MCP safety gate
│   │   ├── esClient.ts          # Version-aware Elasticsearch / OpenSearch REST client
│   │   ├── llmClient.ts         # Multi-provider LLM tool-calling loop (OpenAI, Gemini, Anthropic)
│   │   ├── mcpClient.ts         # Streamable HTTP / JSON-RPC MCP client
│   │   ├── architectAnalyzer.ts # Deterministic audit, capacity sizing, diff, TS codegen, profiler
│   │   ├── httpClient.ts        # Unified fetch abstraction
│   │   └── storage.ts           # chrome.storage.local / session with Web Storage fallback
│   ├── components/              # CopilotDrawer, CommandPalette, JsonViewer
│   ├── pages/                   # Dashboard, NodesShards, Indices, Documents, Console, ArchitectLab, etc.
│   └── types/index.ts           # Shared domain & API TypeScript definitions
├── tests/
│   ├── unit/                    # Vitest unit tests
│   └── e2e/                     # Playwright Chromium tests loading dist/ extension
└── .github/workflows/           # CI & Release automation
```

---

## Security & Safety Architecture

### 1. Strict Read-Only Chat Execution Guard (`src/services/readonlyGuard.ts`)

All autonomous LLM and chat actions pass through `validateReadOnlyEsRequest(method, path, body)` and `classifyMcpToolReadOnly(tool)` **before** any network call is issued:

- **HTTP Method Policy**:
  - `PUT`, `DELETE`, `PATCH`, and unknown HTTP methods are unconditionally rejected.
  - `GET` and `HEAD` are allowed unless the normalized path matches a forbidden mutating path segment.
  - `POST` is permitted **only** if the normalized path matches `SAFE_READONLY_POST_PATH_PATTERNS` (`_search`, `_msearch`, `_count`, `_validate/query`, `_explain`, `_analyze`, `_field_caps`, `_terms_enum`, `_search_shards`, `_sql`, `_eql/search`, `_knn_search`, `_mget`).
- **Path Normalization & Traversal Defense**:
  - Dot segments (`..`, `.`) and duplicate slashes are resolved before checking allowlists and `FORBIDDEN_WRITE_PATH_SEGMENTS` (`_bulk`, `_doc`, `_update`, `_delete_by_query`, `_reindex`, `_close`, `_open`, `_forcemerge`, `_aliases`, `_snapshot`, `_cancel`, etc.).
- **SQL Write Guard**:
  - `POST /_sql` bodies containing DDL/DML keywords (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `CREATE`, `ALTER`, `TRUNCATE`) are blocked.
- **MCP Default-Deny Policy**:
  - MCP tools with `destructiveHint: true`, `readOnlyHint: false`, write verbs in their name (`create`, `put`, `update`, `delete`, `bulk`, `reindex`, etc.), or missing read-only signals are disabled at discovery time (`tools/list`) and re-checked before `tools/call`.

### 2. Anti-Hallucination Grounding Loop (`src/services/llmClient.ts`)

- The Copilot system prompt prohibits inventing index names, field names, document counts, or cluster metrics.
- The LLM is equipped with read-only tools (`get_cluster_overview`, `list_indices`, `get_index_mapping`, `get_index_settings`, `get_nodes_and_shards`, `get_running_tasks`, `audit_cluster_architecture`, `analyze_text_tokens`, `execute_readonly_es_query`, and allowed read-only MCP tools).
- Every tool execution is recorded in `ToolTraceItem[]` and surfaced in the UI's **Verified Tool Calls** accordion.
- When a user asks for a write operation, the model uses `suggest_write_operation` to emit a structured `WriteQuerySuggestion` rendered as a reviewable card with an **Open in REST Console** button.

### 3. Credential Storage Isolation (`src/services/storage.ts`)

- Clusters marked `sessionOnlyCredentials: true` have their `password`, `apiKey`, and `bearerToken` stripped before writing to `chrome.storage.local` and stored exclusively in `chrome.storage.session`.
