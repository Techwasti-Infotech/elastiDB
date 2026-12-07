import type {
  ChatMessage,
  ClusterConfig,
  LlmProviderConfig,
  McpServerConfig,
  ToolTraceItem,
  WriteQuerySuggestion,
} from '../types';
import { EsClient } from './esClient';
import { auditClusterArchitecture } from './architectAnalyzer';
import { performHttpRequest } from './httpClient';
import { mcpClient } from './mcpClient';
import { validateReadOnlyEsRequest } from './readonlyGuard';

interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

interface NormalizedModelTurn {
  text: string;
  toolCalls: Array<{
    id: string;
    name: string;
    args: Record<string, unknown>;
  }>;
  rawAssistantMessage?: unknown;
}

const BUILTIN_TOOLS: ToolDefinition[] = [
  {
    name: 'get_cluster_overview',
    description:
      'Fetch live cluster info (version, tagline, cluster_name) and cluster health (status, nodes, shards). Always call this when asked about cluster health or version.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'list_indices',
    description:
      'List all indices in the connected cluster with health, status, primary/replica shards, docs count, and store size.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'get_index_mapping',
    description:
      'Inspect the actual field mappings and types of a specific index. Use this before writing or suggesting queries against an index.',
    parameters: {
      type: 'object',
      properties: {
        indexName: { type: 'string', description: 'Exact name of the index' },
      },
      required: ['indexName'],
    },
  },
  {
    name: 'get_index_settings',
    description: 'Inspect settings and aliases for a specific index.',
    parameters: {
      type: 'object',
      properties: {
        indexName: { type: 'string', description: 'Exact name of the index' },
      },
      required: ['indexName'],
    },
  },
  {
    name: 'get_nodes_and_shards',
    description:
      'Fetch node metrics (CPU, heap, disk) and shard allocation details including any unassigned shards and their reasons.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'get_running_tasks',
    description: 'Fetch currently running cluster tasks from _tasks.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'audit_cluster_architecture',
    description:
      'Run deterministic read-only architectural audit across indices, shard sizes, replicas, deleted-docs ratio, and mapping field counts.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'analyze_text_tokens',
    description:
      'Inspect exact Elasticsearch tokenization/analysis output for a sample text using an index field or analyzer.',
    parameters: {
      type: 'object',
      properties: {
        indexName: { type: 'string', description: 'Optional target index name' },
        field: { type: 'string', description: 'Optional field name in the index' },
        analyzer: { type: 'string', description: 'Optional analyzer name (e.g. standard, english, keyword)' },
        text: { type: 'string', description: 'Sample text to tokenize/analyze' },
      },
      required: ['text'],
    },
  },
  {
    name: 'execute_readonly_es_query',
    description:
      'Execute a strictly READ-ONLY Elasticsearch query (GET, or POST to _search/_count/_validate/query/_explain/_analyze/_field_caps/_sql). Write/mutating endpoints (PUT, DELETE, _doc, _bulk, _update, _delete_by_query, _close, etc.) are strictly blocked and must use suggest_write_operation instead.',
    parameters: {
      type: 'object',
      properties: {
        method: {
          type: 'string',
          enum: ['GET', 'POST'],
          description: 'HTTP method (only GET or read-only POST allowed)',
        },
        path: {
          type: 'string',
          description: 'Elasticsearch API path, e.g. /logs/_search or /_cat/allocation?format=json',
        },
        body: {
          type: 'string',
          description: 'Optional JSON request body string for POST _search/_count queries',
        },
      },
      required: ['method', 'path'],
    },
  },
  {
    name: 'suggest_write_operation',
    description:
      'Create a structured, non-executed WRITE query suggestion card for the user whenever they ask to create, insert, update, delete, reindex, modify settings/mappings/aliases, or manage snapshots/tasks. NEVER execute write operations; always suggest them with this tool.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short descriptive title for the suggested operation' },
        method: { type: 'string', enum: ['PUT', 'POST', 'DELETE'] },
        path: { type: 'string', description: 'Target Elasticsearch API path' },
        body: { type: 'string', description: 'Optional JSON request body' },
        explanation: { type: 'string', description: 'What this operation will do when manually run' },
        warning: {
          type: 'string',
          description: 'Safety caution (e.g. irreversible deletion, shard impact, prod warning)',
        },
      },
      required: ['title', 'method', 'path', 'explanation', 'warning'],
    },
  },
  {
    name: 'suggest_read_query',
    description:
      'Attach a reusable read-only query card that the user can click to open in the REST Console.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        method: { type: 'string', enum: ['GET', 'POST'] },
        path: { type: 'string' },
        body: { type: 'string' },
      },
      required: ['title', 'method', 'path'],
    },
  },
];

export function buildCopilotSystemPrompt(
  cluster: ClusterConfig | null,
  mcpToolsCount: number
): string {
  const clusterSummary = cluster
    ? `Active cluster: "${cluster.name}" (${cluster.url}), environment: ${cluster.environment}, engine: ${cluster.engine || 'unknown'} ${cluster.version || ''}.`
    : 'No active Elasticsearch cluster is currently connected.';

  return [
    'You are ElastiDB Copilot, an expert Elasticsearch & OpenSearch assistant.',
    clusterSummary,
    `External read-only MCP tools available: ${mcpToolsCount}.`,
    '',
    'STRICT SECURITY & SAFETY RULES (NON-NEGOTIABLE):',
    '1. YOU ARE STRICTLY READ-ONLY. You must NEVER execute any write, insert, update, delete, create, close, open, flush, forcemerge, reindex, alias mutation, template mutation, snapshot, or task cancellation operation.',
    '2. Whenever the user asks to perform ANY write/mutating action (creating/deleting indices, inserting/updating/deleting documents, changing mappings/settings/aliases, deleting by query, etc.), explain clearly that chat execution is strictly read-only, inspect real index mappings/names first if helpful, and call `suggest_write_operation` to give them a ready-to-review query suggestion they can manually open in the REST Console.',
    '',
    'STRICT ANTI-HALLUCINATION & GROUNDING RULES:',
    '3. NEVER guess or invent index names, field names, document counts, shard counts, node names, versions, or metric numbers.',
    '4. Always inspect the live cluster using your read-only tools (`get_cluster_overview`, `list_indices`, `get_index_mapping`, `get_nodes_and_shards`, `execute_readonly_es_query`, or read-only MCP tools) BEFORE answering factual questions or constructing queries for specific indices.',
    '5. Only state facts, numbers, and field names directly observed in tool outputs. If a tool returns an error or an index/field is not found, say so clearly and do not extrapolate.',
    '6. Keep explanations crisp, technical, and actionable.',
  ].join('\n');
}

function normalizeOpenAiBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return 'https://api.openai.com/v1';
  return trimmed;
}

async function callOpenAiCompatible(
  provider: LlmProviderConfig,
  messages: Array<Record<string, unknown>>,
  tools: ToolDefinition[]
): Promise<NormalizedModelTurn> {
  const base = normalizeOpenAiBaseUrl(provider.baseUrl);
  const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (provider.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;
  }

  const payload: Record<string, unknown> = {
    model: provider.model,
    messages,
    temperature: provider.temperature ?? 0.1,
    tools: tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      },
    })),
    tool_choice: 'auto',
  };

  if (provider.maxTokens) {
    payload.max_tokens = provider.maxTokens;
  }

  const res = await performHttpRequest({
    url,
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    timeoutMs: 60000,
  });

  if (!res.ok) {
    throw new Error(
      res.networkError ||
        `LLM provider "${provider.name}" error (HTTP ${res.status}): ${res.body.slice(0, 300)}`
    );
  }

  const data = JSON.parse(res.body) as {
    choices?: Array<{
      message?: {
        role?: string;
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          type: string;
          function: { name: string; arguments: string };
        }>;
      };
    }>;
  };

  const msg = data.choices?.[0]?.message;
  if (!msg) {
    throw new Error('LLM returned an empty choices response.');
  }

  const toolCalls = (msg.tool_calls || []).map((tc) => {
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
    } catch {
      parsedArgs = { raw: tc.function.arguments };
    }
    return {
      id: tc.id,
      name: tc.function.name,
      args: parsedArgs,
    };
  });

  return {
    text: msg.content || '',
    toolCalls,
    rawAssistantMessage: msg,
  };
}

async function callGemini(
  provider: LlmProviderConfig,
  systemPrompt: string,
  contents: Array<Record<string, unknown>>,
  tools: ToolDefinition[]
): Promise<NormalizedModelTurn> {
  const base = (provider.baseUrl || 'https://generativelanguage.googleapis.com/v1beta')
    .trim()
    .replace(/\/+$/, '');
  const model = provider.model.trim();
  const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(
    provider.apiKey.trim()
  )}`;

  const payload = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents,
    tools: [
      {
        functionDeclarations: tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        })),
      },
    ],
    generationConfig: {
      temperature: provider.temperature ?? 0.1,
      ...(provider.maxTokens ? { maxOutputTokens: provider.maxTokens } : {}),
    },
  };

  const res = await performHttpRequest({
    url,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    timeoutMs: 60000,
  });

  if (!res.ok) {
    throw new Error(
      res.networkError ||
        `Gemini API error (HTTP ${res.status}): ${res.body.slice(0, 300)}`
    );
  }

  const data = JSON.parse(res.body) as {
    candidates?: Array<{
      content?: {
        role?: string;
        parts?: Array<{
          text?: string;
          functionCall?: { name: string; args?: Record<string, unknown> };
        }>;
      };
    }>;
  };

  const content = data.candidates?.[0]?.content;
  const parts = content?.parts || [];
  const text = parts
    .filter((p) => typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n');

  const toolCalls = parts
    .filter((p) => p.functionCall)
    .map((p, idx) => ({
      id: `gemini-call-${Date.now()}-${idx}`,
      name: p.functionCall!.name,
      args: p.functionCall!.args || {},
    }));

  return {
    text,
    toolCalls,
    rawAssistantMessage: content,
  };
}

async function callAnthropic(
  provider: LlmProviderConfig,
  systemPrompt: string,
  messages: Array<Record<string, unknown>>,
  tools: ToolDefinition[]
): Promise<NormalizedModelTurn> {
  const base = (provider.baseUrl || 'https://api.anthropic.com/v1')
    .trim()
    .replace(/\/+$/, '');
  const url = base.endsWith('/messages') ? base : `${base}/messages`;

  const payload = {
    model: provider.model.trim(),
    max_tokens: provider.maxTokens || 2048,
    temperature: provider.temperature ?? 0.1,
    system: systemPrompt,
    messages,
    tools: tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters,
    })),
  };

  const res = await performHttpRequest({
    url,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': provider.apiKey.trim(),
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(payload),
    timeoutMs: 60000,
  });

  if (!res.ok) {
    throw new Error(
      res.networkError ||
        `Anthropic API error (HTTP ${res.status}): ${res.body.slice(0, 300)}`
    );
  }

  const data = JSON.parse(res.body) as {
    content?: Array<{
      type: string;
      text?: string;
      id?: string;
      name?: string;
      input?: Record<string, unknown>;
    }>;
  };

  const blocks = data.content || [];
  const text = blocks
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n');

  const toolCalls = blocks
    .filter((b) => b.type === 'tool_use' && b.name)
    .map((b) => ({
      id: b.id || `claude-call-${Date.now()}`,
      name: b.name!,
      args: b.input || {},
    }));

  return {
    text,
    toolCalls,
    rawAssistantMessage: blocks,
  };
}

export async function testLlmProvider(provider: LlmProviderConfig): Promise<string> {
  const sys = 'You are a test responder. Reply with the single word: OK';
  if (provider.type === 'gemini') {
    const turn = await callGemini(
      provider,
      sys,
      [{ role: 'user', parts: [{ text: 'Reply OK' }] }],
      []
    );
    return turn.text || 'Connected';
  }
  if (provider.type === 'anthropic') {
    const turn = await callAnthropic(
      provider,
      sys,
      [{ role: 'user', content: 'Reply OK' }],
      []
    );
    return turn.text || 'Connected';
  }
  const turn = await callOpenAiCompatible(
    provider,
    [
      { role: 'system', content: sys },
      { role: 'user', content: 'Reply OK' },
    ],
    []
  );
  return turn.text || 'Connected';
}

export interface RunCopilotInput {
  provider: LlmProviderConfig;
  cluster: ClusterConfig | null;
  mcpServers: McpServerConfig[];
  history: ChatMessage[];
  userMessage: string;
}

export interface RunCopilotOutput {
  content: string;
  toolTraces: ToolTraceItem[];
  writeSuggestions: WriteQuerySuggestion[];
  readSuggestions: Array<{
    title: string;
    method: 'GET' | 'POST';
    path: string;
    body?: string;
  }>;
}

export async function runCopilotTurn(input: RunCopilotInput): Promise<RunCopilotOutput> {
  const { provider, cluster, mcpServers, history, userMessage } = input;
  const esClient = cluster ? new EsClient(cluster) : null;

  // Build map of allowed read-only MCP tools
  const mcpToolBindings = new Map<
    string,
    { server: McpServerConfig; originalToolName: string }
  >();
  const allTools: ToolDefinition[] = [...BUILTIN_TOOLS];

  mcpServers
    .filter((s) => s.enabled)
    .forEach((srv, idx) => {
      for (const tool of srv.tools) {
        if (!tool.readOnlyAllowed) continue;
        const safeAlias = `mcp_${idx}_${tool.name.replace(/[^a-zA-Z0-9_]/g, '_')}`;
        mcpToolBindings.set(safeAlias, { server: srv, originalToolName: tool.name });
        allTools.push({
          name: safeAlias,
          description: `[MCP: ${srv.name}] ${tool.description || tool.name}`,
          parameters: tool.inputSchema || { type: 'object', properties: {} },
        });
      }
    });

  const systemPrompt = buildCopilotSystemPrompt(cluster, mcpToolBindings.size);
  const toolTraces: ToolTraceItem[] = [];
  const writeSuggestions: WriteQuerySuggestion[] = [];
  const readSuggestions: Array<{
    title: string;
    method: 'GET' | 'POST';
    path: string;
    body?: string;
  }> = [];

  async function executeTool(
    toolName: string,
    args: Record<string, unknown>
  ): Promise<string> {
    const started = Date.now();

    // Check MCP tool first
    const mcpBinding = mcpToolBindings.get(toolName);
    if (mcpBinding) {
      try {
        const result = await mcpClient.callReadOnlyTool(
          mcpBinding.server,
          mcpBinding.originalToolName,
          args
        );
        toolTraces.push({
          id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          source: 'mcp',
          serverName: mcpBinding.server.name,
          toolName: mcpBinding.originalToolName,
          args,
          resultSummary: result.slice(0, 500),
          durationMs: Date.now() - started,
        });
        return result;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        toolTraces.push({
          id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          source: 'mcp',
          serverName: mcpBinding.server.name,
          toolName: mcpBinding.originalToolName,
          args,
          blocked: msg.toLowerCase().includes('blocked'),
          blockReason: msg,
          resultSummary: `Error: ${msg}`,
          durationMs: Date.now() - started,
        });
        return JSON.stringify({ error: msg });
      }
    }

    // Built-in suggestion tools (no cluster side effects)
    if (toolName === 'suggest_write_operation') {
      const suggestion: WriteQuerySuggestion = {
        id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: String(args.title || 'Suggested Write Operation'),
        method: (['PUT', 'POST', 'DELETE'].includes(String(args.method).toUpperCase())
          ? String(args.method).toUpperCase()
          : 'POST') as 'PUT' | 'POST' | 'DELETE',
        path: String(args.path || '/'),
        body: typeof args.body === 'string' ? args.body : args.body ? JSON.stringify(args.body, null, 2) : undefined,
        explanation: String(args.explanation || ''),
        warning: String(args.warning || 'Review carefully before executing in REST Console.'),
      };
      writeSuggestions.push(suggestion);
      toolTraces.push({
        id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        source: 'builtin',
        toolName,
        args,
        resultSummary: `Prepared write suggestion: ${suggestion.method} ${suggestion.path}`,
        durationMs: Date.now() - started,
      });
      return JSON.stringify({
        status: 'suggestion_recorded',
        note: 'Write operation was NOT executed. Present the suggestion clearly to the user.',
        suggestion,
      });
    }

    if (toolName === 'suggest_read_query') {
      const item = {
        title: String(args.title || 'Suggested Query'),
        method: (String(args.method).toUpperCase() === 'POST' ? 'POST' : 'GET') as 'GET' | 'POST',
        path: String(args.path || '/_search'),
        body: typeof args.body === 'string' ? args.body : args.body ? JSON.stringify(args.body, null, 2) : undefined,
      };
      readSuggestions.push(item);
      toolTraces.push({
        id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        source: 'builtin',
        toolName,
        args,
        resultSummary: `Attached read query card: ${item.method} ${item.path}`,
        durationMs: Date.now() - started,
      });
      return JSON.stringify({ status: 'read_suggestion_recorded', item });
    }

    if (!esClient) {
      const errMsg = 'No Elasticsearch cluster is connected.';
      toolTraces.push({
        id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        source: 'builtin',
        toolName,
        args,
        resultSummary: errMsg,
        durationMs: Date.now() - started,
      });
      return JSON.stringify({ error: errMsg });
    }

    try {
      let output: unknown;
      switch (toolName) {
        case 'get_cluster_overview': {
          const [info, health] = await Promise.all([
            esClient.getClusterInfo(),
            esClient.getClusterHealth(),
          ]);
          output = { info, health };
          break;
        }
        case 'list_indices': {
          output = await esClient.listIndices();
          break;
        }
        case 'get_index_mapping': {
          const indexName = String(args.indexName || '');
          output = await esClient.requestJson('GET', `/${encodeURIComponent(indexName)}/_mapping`);
          break;
        }
        case 'get_index_settings': {
          const indexName = String(args.indexName || '');
          const [settings, aliases] = await Promise.all([
            esClient.requestJson('GET', `/${encodeURIComponent(indexName)}/_settings`),
            esClient.requestJson('GET', `/${encodeURIComponent(indexName)}/_alias`),
          ]);
          output = { settings, aliases };
          break;
        }
        case 'get_nodes_and_shards': {
          const [nodes, shards] = await Promise.all([
            esClient.listNodes(),
            esClient.listShards(),
          ]);
          output = { nodes, shards };
          break;
        }
        case 'get_running_tasks': {
          output = await esClient.listTasks();
          break;
        }
        case 'audit_cluster_architecture': {
          const [indices, mappingsByIndex, nodes] = await Promise.all([
            esClient.listIndices(),
            esClient.getAllMappings().catch(() => ({})),
            esClient.listNodes().catch(() => []),
          ]);
          output = auditClusterArchitecture({
            indices,
            mappingsByIndex,
            nodes,
            environment: cluster?.environment || 'local',
          });
          break;
        }
        case 'analyze_text_tokens': {
          output = await esClient.analyzeText({
            indexName: typeof args.indexName === 'string' ? args.indexName : undefined,
            field: typeof args.field === 'string' ? args.field : undefined,
            analyzer: typeof args.analyzer === 'string' ? args.analyzer : undefined,
            text: String(args.text || ''),
          });
          break;
        }
        case 'execute_readonly_es_query': {
          const method = String(args.method || 'GET');
          const path = String(args.path || '/');
          const body = typeof args.body === 'string' ? args.body : args.body ? JSON.stringify(args.body) : undefined;
          const guard = validateReadOnlyEsRequest(method, path, body);
          if (!guard.allowed) {
            toolTraces.push({
              id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              source: 'builtin',
              toolName,
              args,
              blocked: true,
              blockReason: guard.reason,
              resultSummary: `BLOCKED BY READ-ONLY GUARD: ${guard.reason}`,
              durationMs: Date.now() - started,
            });
            return JSON.stringify({
              blocked: true,
              reason: guard.reason,
              instruction:
                'Do NOT retry execution. Call suggest_write_operation instead so the user can review and run it manually in the REST Console.',
            });
          }
          const raw = await esClient.requestRaw(guard.normalizedMethod, path, body);
          output = {
            status: raw.status,
            durationMs: raw.durationMs,
            body: (() => {
              try {
                return JSON.parse(raw.body);
              } catch {
                return raw.body;
              }
            })(),
          };
          break;
        }
        default: {
          throw new Error(`Unknown tool: ${toolName}`);
        }
      }

      const serialized = JSON.stringify(output, null, 2);
      const truncated =
        serialized.length > 14000
          ? serialized.slice(0, 14000) + '\n... [truncated for context length]'
          : serialized;
      toolTraces.push({
        id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        source: 'builtin',
        toolName,
        args,
        resultSummary: truncated.slice(0, 400),
        durationMs: Date.now() - started,
      });
      return truncated;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toolTraces.push({
        id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        source: 'builtin',
        toolName,
        args,
        resultSummary: `Error: ${msg}`,
        durationMs: Date.now() - started,
      });
      return JSON.stringify({ error: msg });
    }
  }

  const recentHistory = history.slice(-10).filter((m) => m.role === 'user' || m.role === 'assistant');
  const maxIterations = 6;

  if (provider.type === 'gemini') {
    const contents: Array<Record<string, unknown>> = recentHistory.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    contents.push({ role: 'user', parts: [{ text: userMessage }] });

    let finalText = '';
    for (let step = 0; step < maxIterations; step++) {
      const turn = await callGemini(provider, systemPrompt, contents, allTools);
      if (turn.rawAssistantMessage) {
        contents.push(turn.rawAssistantMessage as Record<string, unknown>);
      }
      if (turn.toolCalls.length === 0) {
        finalText = turn.text;
        break;
      }
      const responseParts = [];
      for (const tc of turn.toolCalls) {
        const resultStr = await executeTool(tc.name, tc.args);
        responseParts.push({
          functionResponse: {
            name: tc.name,
            response: { result: resultStr },
          },
        });
      }
      contents.push({ role: 'user', parts: responseParts });
      finalText = turn.text;
    }
    return { content: finalText, toolTraces, writeSuggestions, readSuggestions };
  }

  if (provider.type === 'anthropic') {
    const messages: Array<Record<string, unknown>> = recentHistory.map((m) => ({
      role: m.role,
      content: m.content,
    }));
    messages.push({ role: 'user', content: userMessage });

    let finalText = '';
    for (let step = 0; step < maxIterations; step++) {
      const turn = await callAnthropic(provider, systemPrompt, messages, allTools);
      if (turn.rawAssistantMessage) {
        messages.push({ role: 'assistant', content: turn.rawAssistantMessage });
      }
      if (turn.toolCalls.length === 0) {
        finalText = turn.text;
        break;
      }
      const toolResults = [];
      for (const tc of turn.toolCalls) {
        const resultStr = await executeTool(tc.name, tc.args);
        toolResults.push({
          type: 'tool_result',
          tool_use_id: tc.id,
          content: resultStr,
        });
      }
      messages.push({ role: 'user', content: toolResults });
      finalText = turn.text;
    }
    return { content: finalText, toolTraces, writeSuggestions, readSuggestions };
  }

  // OpenAI & OpenAI-compatible
  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemPrompt },
    ...recentHistory.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMessage },
  ];

  let finalText = '';
  for (let step = 0; step < maxIterations; step++) {
    const turn = await callOpenAiCompatible(provider, messages, allTools);
    if (turn.rawAssistantMessage) {
      messages.push(turn.rawAssistantMessage as Record<string, unknown>);
    }
    if (turn.toolCalls.length === 0) {
      finalText = turn.text;
      break;
    }
    for (const tc of turn.toolCalls) {
      const resultStr = await executeTool(tc.name, tc.args);
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: resultStr,
      });
    }
    finalText = turn.text;
  }

  return { content: finalText, toolTraces, writeSuggestions, readSuggestions };
}
