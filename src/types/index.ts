export type ClusterAuthType = 'none' | 'basic' | 'apikey' | 'bearer';
export type ClusterEnvironment = 'local' | 'dev' | 'staging' | 'production';
export type EngineType = 'elasticsearch' | 'opensearch' | 'unknown';

export interface ClusterConfig {
  id: string;
  name: string;
  url: string;
  environment: ClusterEnvironment;
  authType: ClusterAuthType;
  username?: string;
  password?: string;
  apiKey?: string;
  bearerToken?: string;
  sessionOnlyCredentials?: boolean;
  readOnlyCluster?: boolean;
  createdAt: string;
  lastConnectedAt?: string;
  version?: string;
  engine?: EngineType;
}

export type EsErrorKind = 'network' | 'cors' | 'auth' | 'tls' | 'timeout' | 'api_error' | 'unknown';

export interface EsClientError extends Error {
  kind: EsErrorKind;
  status?: number;
  details?: string;
  hint?: string;
}

export interface ClusterInfo {
  name: string;
  cluster_name: string;
  cluster_uuid: string;
  version: {
    number: string;
    distribution?: string;
    build_flavor?: string;
    lucene_version?: string;
  };
  tagline: string;
}

export interface ClusterHealth {
  cluster_name: string;
  status: 'green' | 'yellow' | 'red';
  timed_out: boolean;
  number_of_nodes: number;
  number_of_data_nodes: number;
  active_primary_shards: number;
  active_shards: number;
  relocating_shards: number;
  initializing_shards: number;
  unassigned_shards: number;
  delayed_unassigned_shards?: number;
  number_of_pending_tasks: number;
  number_of_in_flight_fetch?: number;
  active_shards_percent_as_number: number;
}

export interface CatIndex {
  health: string;
  status: string;
  index: string;
  uuid: string;
  pri: string;
  rep: string;
  'docs.count': string;
  'docs.deleted': string;
  'store.size': string;
  'pri.store.size': string;
}

export interface CatShard {
  index: string;
  shard: string;
  prirep: 'p' | 'r';
  state: string;
  docs?: string;
  store?: string;
  ip?: string;
  node?: string;
  'unassigned.reason'?: string;
}

export interface CatAlias {
  alias: string;
  index: string;
  filter?: string;
  'routing.index'?: string;
  'routing.search'?: string;
  is_write_index?: string;
}

export interface NodeSummary {
  id: string;
  name: string;
  host?: string;
  ip?: string;
  roles?: string[];
  version?: string;
  cpuPercent?: number;
  heapPercent?: number;
  heapUsedBytes?: number;
  heapMaxBytes?: number;
  diskUsedBytes?: number;
  diskTotalBytes?: number;
  diskPercent?: number;
  docsCount?: number;
  searchTotal?: number;
  indexingTotal?: number;
}

export interface RunningTask {
  id: string;
  node: string;
  action: string;
  type?: string;
  description?: string;
  start_time_in_millis: number;
  running_time_in_nanos: number;
  cancellable?: boolean;
  parent_task_id?: string;
}

export interface SnapshotRepository {
  name: string;
  type: string;
  settings?: Record<string, unknown>;
}

export interface SnapshotItem {
  snapshot: string;
  uuid?: string;
  version?: string;
  indices?: string[];
  state: string;
  start_time?: string;
  end_time?: string;
  duration_in_millis?: number;
  failures?: unknown[];
}

export interface SavedQuery {
  id: string;
  name: string;
  method: string;
  path: string;
  body: string;
  tags: string[];
  createdAt: string;
}

export interface RestHistoryEntry {
  id: string;
  method: string;
  path: string;
  body: string;
  status: number;
  durationMs: number;
  timestamp: string;
}

export interface RestTab {
  id: string;
  title: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD';
  path: string;
  body: string;
  responseStatus?: number;
  responseBody?: string;
  responseDurationMs?: number;
  responseSizeBytes?: number;
  responseError?: string;
  loading?: boolean;
}

// LLM & MCP Types
export type LlmProviderType = 'openai' | 'gemini' | 'anthropic' | 'openai-compatible';

export interface LlmProviderConfig {
  id: string;
  name: string;
  type: LlmProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  enabled: boolean;
}

export interface McpToolSchema {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
  };
  readOnlyAllowed: boolean;
  blockReason?: string;
}

export interface McpServerConfig {
  id: string;
  name: string;
  url: string;
  headers: Record<string, string>;
  enabled: boolean;
  tools: McpToolSchema[];
  lastTestedAt?: string;
  lastError?: string;
}

export interface WriteQuerySuggestion {
  id: string;
  title: string;
  method: 'PUT' | 'POST' | 'DELETE';
  path: string;
  body?: string;
  explanation: string;
  warning: string;
}

export interface ToolTraceItem {
  id: string;
  source: 'builtin' | 'mcp';
  serverName?: string;
  toolName: string;
  args: Record<string, unknown>;
  blocked?: boolean;
  blockReason?: string;
  resultSummary: string;
  durationMs: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  toolTraces?: ToolTraceItem[];
  writeSuggestions?: WriteQuerySuggestion[];
  readSuggestions?: Array<{
    title: string;
    method: 'GET' | 'POST';
    path: string;
    body?: string;
  }>;
  error?: string;
}

export type AppPage =
  | 'dashboard'
  | 'monitoring'
  | 'nodes'
  | 'indices'
  | 'documents'
  | 'console'
  | 'architect'
  | 'templates'
  | 'snapshots'
  | 'tasks'
  | 'settings';
