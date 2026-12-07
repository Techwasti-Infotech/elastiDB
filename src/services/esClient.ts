import type {
  CatAlias,
  CatIndex,
  CatShard,
  ClusterConfig,
  ClusterHealth,
  ClusterInfo,
  EngineType,
  EsClientError,
  EsErrorKind,
  NodeSummary,
  RunningTask,
  SnapshotItem,
  SnapshotRepository,
} from '../types';
import { performHttpRequest, type HttpResponse } from './httpClient';

export function buildAuthHeaders(cluster: ClusterConfig): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (cluster.authType === 'basic' && cluster.username) {
    const token = btoa(unescape(encodeURIComponent(`${cluster.username}:${cluster.password ?? ''}`)));
    headers['Authorization'] = `Basic ${token}`;
  } else if (cluster.authType === 'apikey' && cluster.apiKey) {
    headers['Authorization'] = `ApiKey ${cluster.apiKey}`;
  } else if (cluster.authType === 'bearer' && cluster.bearerToken) {
    headers['Authorization'] = `Bearer ${cluster.bearerToken}`;
  }

  return headers;
}

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function classifyEsError(
  res: HttpResponse,
  url: string
): EsClientError {
  let kind: EsErrorKind = 'unknown';
  let message = res.networkError || `HTTP ${res.status} ${res.statusText}`;
  let hint: string | undefined;

  if (res.status === 0) {
    const errLower = (res.networkError || '').toLowerCase();
    if (errLower.includes('abort') || errLower.includes('timeout')) {
      kind = 'timeout';
      message = `Connection to ${url} timed out after ${res.durationMs}ms.`;
      hint = 'Verify the host/port is reachable and not firewalled.';
    } else if (errLower.includes('cert') || errLower.includes('ssl') || errLower.includes('tls')) {
      kind = 'tls';
      message = `TLS/SSL certificate error connecting to ${url}.`;
      hint = 'If using a self-signed certificate, open the cluster URL directly in Chrome once or configure a trusted CA.';
    } else if (errLower.includes('failed to fetch') || errLower.includes('cors') || errLower.includes('networkerror')) {
      kind = typeof chrome !== 'undefined' && chrome.runtime?.id ? 'network' : 'cors';
      message =
        kind === 'cors'
          ? `Blocked by CORS or network unreachable for ${url}.`
          : `Unable to reach ${url} (${res.networkError || 'network error'}).`;
      hint =
        kind === 'cors'
          ? 'In a regular browser tab, enable http.cors.enabled: true in elasticsearch.yml, or run inside the ElastiDB Chrome Extension.'
          : 'Check that Elasticsearch/OpenSearch is running and listening on this host and port.';
    } else {
      kind = 'network';
      message = `Network error connecting to ${url}: ${res.networkError || 'Unknown'}`;
      hint = 'Ensure the cluster node is running and accessible from your machine.';
    }
  } else if (res.status === 401 || res.status === 403) {
    kind = 'auth';
    message = `Authentication/Authorization failed (HTTP ${res.status}).`;
    hint = 'Verify your username/password, API key, or Bearer token in Cluster Settings.';
  } else if (res.status >= 400) {
    kind = 'api_error';
    try {
      const parsed = JSON.parse(res.body);
      const reason =
        parsed?.error?.root_cause?.[0]?.reason ||
        parsed?.error?.reason ||
        parsed?.message ||
        res.statusText;
      message = `Elasticsearch API Error (${res.status}): ${reason}`;
    } catch {
      message = `HTTP ${res.status} ${res.statusText}`;
    }
  }

  const error = new Error(message) as EsClientError;
  error.name = 'EsClientError';
  error.kind = kind;
  error.status = res.status;
  error.details = res.body;
  error.hint = hint;
  return error;
}

/**
 * Smart multi-token fuzzy filter (inspired by & improving Elasticvue 2.0's smart table search).
 * e.g. "my 2" matches "my-logs-2026-02" or "logs-my-v2".
 */
export function smartMatch(haystack: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const target = haystack.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every((token) => target.includes(token));
}

export function detectEngine(info: ClusterInfo): EngineType {
  const dist = (info.version?.distribution || '').toLowerCase();
  const tagline = (info.tagline || '').toLowerCase();
  if (dist.includes('opensearch') || tagline.includes('opensearch')) {
    return 'opensearch';
  }
  if (tagline.includes('you know, for search') || info.version?.number) {
    return 'elasticsearch';
  }
  return 'unknown';
}

export class EsClient {
  constructor(private readonly cluster: ClusterConfig) {}

  async requestRaw(
    method: string,
    path: string,
    body?: string,
    timeoutMs = 30000
  ): Promise<HttpResponse> {
    const base = normalizeBaseUrl(this.cluster.url);
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${base}${cleanPath}`;
    const headers = buildAuthHeaders(this.cluster);

    return performHttpRequest({
      url,
      method: method.toUpperCase(),
      headers,
      body,
      timeoutMs,
    });
  }

  async requestJson<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    timeoutMs = 30000
  ): Promise<T> {
    const bodyStr =
      body === undefined
        ? undefined
        : typeof body === 'string'
        ? body
        : JSON.stringify(body);
    const res = await this.requestRaw(method, path, bodyStr, timeoutMs);
    if (!res.ok) {
      throw classifyEsError(res, `${normalizeBaseUrl(this.cluster.url)}${path}`);
    }
    if (!res.body) return {} as T;
    try {
      return JSON.parse(res.body) as T;
    } catch {
      return res.body as unknown as T;
    }
  }

  async testConnection(): Promise<{ info: ClusterInfo; health: ClusterHealth; engine: EngineType }> {
    const info = await this.requestJson<ClusterInfo>('GET', '/', undefined, 10000);
    const health = await this.requestJson<ClusterHealth>('GET', '/_cluster/health', undefined, 10000);
    return { info, health, engine: detectEngine(info) };
  }

  async getClusterInfo(): Promise<ClusterInfo> {
    return this.requestJson<ClusterInfo>('GET', '/');
  }

  async getClusterHealth(): Promise<ClusterHealth> {
    return this.requestJson<ClusterHealth>('GET', '/_cluster/health');
  }

  async getClusterStats(): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>('GET', '/_cluster/stats');
  }

  async getClusterSettings(): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>('GET', '/_cluster/settings?include_defaults=true');
  }

  async listIndices(): Promise<CatIndex[]> {
    return this.requestJson<CatIndex[]>(
      'GET',
      '/_cat/indices?format=json&bytes=b&h=health,status,index,uuid,pri,rep,docs.count,docs.deleted,store.size,pri.store.size'
    );
  }

  async getIndexDetails(indexName: string): Promise<{
    mapping: Record<string, unknown>;
    settings: Record<string, unknown>;
    stats: Record<string, unknown>;
    aliases: Record<string, unknown>;
  }> {
    const encoded = encodeURIComponent(indexName);
    const [mapping, settings, stats, aliases] = await Promise.all([
      this.requestJson<Record<string, unknown>>('GET', `/${encoded}/_mapping`),
      this.requestJson<Record<string, unknown>>('GET', `/${encoded}/_settings`),
      this.requestJson<Record<string, unknown>>('GET', `/${encoded}/_stats`),
      this.requestJson<Record<string, unknown>>('GET', `/${encoded}/_alias`),
    ]);
    return { mapping, settings, stats, aliases };
  }

  async createIndex(indexName: string, body?: Record<string, unknown>): Promise<unknown> {
    return this.requestJson('PUT', `/${encodeURIComponent(indexName)}`, body || {});
  }

  async deleteIndex(indexName: string): Promise<unknown> {
    return this.requestJson('DELETE', `/${encodeURIComponent(indexName)}`);
  }

  async refreshIndex(indexName: string): Promise<unknown> {
    return this.requestJson('POST', `/${encodeURIComponent(indexName)}/_refresh`);
  }

  async flushIndex(indexName: string): Promise<unknown> {
    return this.requestJson('POST', `/${encodeURIComponent(indexName)}/_flush`);
  }

  async closeIndex(indexName: string): Promise<unknown> {
    return this.requestJson('POST', `/${encodeURIComponent(indexName)}/_close`);
  }

  async openIndex(indexName: string): Promise<unknown> {
    return this.requestJson('POST', `/${encodeURIComponent(indexName)}/_open`);
  }

  async listNodes(): Promise<NodeSummary[]> {
    const data = await this.requestJson<{
      nodes?: Record<
        string,
        {
          name: string;
          host?: string;
          ip?: string;
          roles?: string[];
          version?: string;
          os?: { cpu?: { percent?: number } };
          jvm?: {
            mem?: {
              heap_used_percent?: number;
              heap_used_in_bytes?: number;
              heap_max_in_bytes?: number;
            };
          };
          fs?: {
            total?: {
              total_in_bytes?: number;
              available_in_bytes?: number;
            };
          };
          indices?: {
            docs?: { count?: number };
            search?: { query_total?: number };
            indexing?: { index_total?: number };
          };
        }
      >;
    }>('GET', '/_nodes/stats/os,jvm,fs,indices');

    let infoNodes: Record<string, { version?: string; roles?: string[] }> = {};
    try {
      const infoRes = await this.requestJson<{
        nodes?: Record<string, { version?: string; roles?: string[] }>;
      }>('GET', '/_nodes/os,jvm?filter_path=nodes.*.version,nodes.*.roles');
      infoNodes = infoRes.nodes || {};
    } catch {
      // Optional metadata; ignore on older versions
    }

    const nodesMap = data.nodes || {};
    return Object.entries(nodesMap).map(([id, n]) => {
      const totalDisk = n.fs?.total?.total_in_bytes ?? 0;
      const availDisk = n.fs?.total?.available_in_bytes ?? 0;
      const usedDisk = Math.max(0, totalDisk - availDisk);
      const diskPercent = totalDisk > 0 ? Math.round((usedDisk / totalDisk) * 100) : 0;

      return {
        id,
        name: n.name,
        host: n.host,
        ip: n.ip,
        roles: infoNodes[id]?.roles || n.roles || [],
        version: infoNodes[id]?.version || n.version,
        cpuPercent: n.os?.cpu?.percent,
        heapPercent: n.jvm?.mem?.heap_used_percent,
        heapUsedBytes: n.jvm?.mem?.heap_used_in_bytes,
        heapMaxBytes: n.jvm?.mem?.heap_max_in_bytes,
        diskUsedBytes: usedDisk,
        diskTotalBytes: totalDisk,
        diskPercent,
        docsCount: n.indices?.docs?.count,
        searchTotal: n.indices?.search?.query_total,
        indexingTotal: n.indices?.indexing?.index_total,
      };
    });
  }

  async listShards(): Promise<CatShard[]> {
    return this.requestJson<CatShard[]>(
      'GET',
      '/_cat/shards?format=json&h=index,shard,prirep,state,docs,store,ip,node,unassigned.reason'
    );
  }

  async explainShardAllocation(index: string, shard: number, primary: boolean): Promise<unknown> {
    return this.requestJson('POST', '/_cluster/allocation/explain', {
      index,
      shard,
      primary,
    });
  }

  async listAliases(): Promise<CatAlias[]> {
    return this.requestJson<CatAlias[]>('GET', '/_cat/aliases?format=json');
  }

  async updateAliases(actions: Array<Record<string, unknown>>): Promise<unknown> {
    return this.requestJson('POST', '/_aliases', { actions });
  }

  async searchDocuments(
    indexName: string,
    dslQuery: Record<string, unknown>
  ): Promise<{
    took: number;
    hits: {
      total: { value: number; relation?: string } | number;
      hits: Array<{
        _index: string;
        _id: string;
        _score: number | null;
        _source: Record<string, unknown>;
      }>;
    };
    aggregations?: Record<string, unknown>;
  }> {
    const path = indexName ? `/${encodeURIComponent(indexName)}/_search` : '/_search';
    return this.requestJson('POST', path, dslQuery);
  }

  async indexDocument(
    indexName: string,
    docId: string | undefined,
    source: Record<string, unknown>
  ): Promise<unknown> {
    const encodedIndex = encodeURIComponent(indexName);
    if (docId && docId.trim()) {
      return this.requestJson(
        'PUT',
        `/${encodedIndex}/_doc/${encodeURIComponent(docId.trim())}?refresh=wait_for`,
        source
      );
    }
    return this.requestJson('POST', `/${encodedIndex}/_doc?refresh=wait_for`, source);
  }

  async deleteDocument(indexName: string, docId: string): Promise<unknown> {
    return this.requestJson(
      'DELETE',
      `/${encodeURIComponent(indexName)}/_doc/${encodeURIComponent(docId)}?refresh=wait_for`
    );
  }

  async listTasks(): Promise<RunningTask[]> {
    const data = await this.requestJson<{
      nodes?: Record<
        string,
        {
          name?: string;
          tasks?: Record<string, Omit<RunningTask, 'id' | 'node'>>;
        }
      >;
    }>('GET', '/_tasks?detailed=true');

    const result: RunningTask[] = [];
    for (const [nodeId, nodeData] of Object.entries(data.nodes || {})) {
      const nodeLabel = nodeData.name || nodeId;
      for (const [taskId, task] of Object.entries(nodeData.tasks || {})) {
        result.push({
          ...task,
          id: taskId,
          node: nodeLabel,
        });
      }
    }
    return result.sort((a, b) => b.running_time_in_nanos - a.running_time_in_nanos);
  }

  async cancelTask(taskId: string): Promise<unknown> {
    return this.requestJson('POST', `/_tasks/${encodeURIComponent(taskId)}/_cancel`);
  }

  async listIndexTemplates(): Promise<{
    composable: unknown;
    component: unknown;
    legacy: unknown;
  }> {
    const [composable, component, legacy] = await Promise.all([
      this.requestJson('GET', '/_index_template').catch(() => ({ index_templates: [] })),
      this.requestJson('GET', '/_component_template').catch(() => ({ component_templates: [] })),
      this.requestJson('GET', '/_template').catch(() => ({})),
    ]);
    return { composable, component, legacy };
  }

  async listSnapshotRepositories(): Promise<SnapshotRepository[]> {
    const raw = await this.requestJson<Record<string, { type: string; settings?: Record<string, unknown> }>>(
      'GET',
      '/_snapshot/_all'
    ).catch(() => ({}));
    return Object.entries(raw).map(([name, val]) => ({
      name,
      type: val.type,
      settings: val.settings,
    }));
  }

  async listSnapshots(repo: string): Promise<SnapshotItem[]> {
    const raw = await this.requestJson<{ snapshots?: SnapshotItem[] }>(
      'GET',
      `/_snapshot/${encodeURIComponent(repo)}/_all`
    ).catch(() => ({ snapshots: [] }));
    return raw.snapshots || [];
  }

  async createSnapshot(repo: string, name: string, indices?: string[]): Promise<unknown> {
    const body: Record<string, unknown> = {};
    if (indices && indices.length > 0) {
      body.indices = indices.join(',');
    }
    return this.requestJson(
      'PUT',
      `/_snapshot/${encodeURIComponent(repo)}/${encodeURIComponent(name)}`,
      body
    );
  }

  async getAllMappings(): Promise<Record<string, Record<string, unknown>>> {
    return this.requestJson<Record<string, Record<string, unknown>>>('GET', '/_all/_mapping');
  }

  async getDetailedNodeStatsRaw(): Promise<Record<string, unknown>> {
    return this.requestJson<Record<string, unknown>>(
      'GET',
      '/_nodes/stats/os,jvm,fs,indices,thread_pool'
    );
  }

  async analyzeText(params: {
    indexName?: string;
    field?: string;
    analyzer?: string;
    text: string;
  }): Promise<{
    tokens: Array<{
      token: string;
      start_offset: number;
      end_offset: number;
      type: string;
      position: number;
    }>;
  }> {
    const path = params.indexName
      ? `/${encodeURIComponent(params.indexName)}/_analyze`
      : '/_analyze';
    const body: Record<string, unknown> = { text: params.text };
    if (params.field) body.field = params.field;
    else if (params.analyzer) body.analyzer = params.analyzer;
    return this.requestJson('POST', path, body);
  }

  async profileSearch(
    indexName: string,
    dslQuery: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const path = indexName ? `/${encodeURIComponent(indexName)}/_search` : '/_search';
    return this.requestJson('POST', path, { ...dslQuery, profile: true });
  }
}
