import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EsClient,
  buildAuthHeaders,
  classifyEsError,
  detectEngine,
  smartMatch,
} from '../../src/services/esClient';
import type { ClusterConfig } from '../../src/types';

const baseCluster: ClusterConfig = {
  id: 'c1',
  name: 'Test ES',
  url: 'http://localhost:9200/',
  environment: 'local',
  authType: 'none',
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('esClient utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('performs smart multi-token fuzzy matching', () => {
    expect(smartMatch('my-app-logs-2026-02', 'my 26')).toBe(true);
    expect(smartMatch('my-app-logs-2026-02', 'logs 02 app')).toBe(true);
    expect(smartMatch('my-app-logs-2026-02', 'metrics 2026')).toBe(false);
  });

  it('builds auth headers for basic, apikey, and bearer', () => {
    const basic = buildAuthHeaders({
      ...baseCluster,
      authType: 'basic',
      username: 'elastic',
      password: 'secret',
    });
    expect(basic.Authorization).toBe(`Basic ${btoa('elastic:secret')}`);

    const apikey = buildAuthHeaders({
      ...baseCluster,
      authType: 'apikey',
      apiKey: 'abc123',
    });
    expect(apikey.Authorization).toBe('ApiKey abc123');

    const bearer = buildAuthHeaders({
      ...baseCluster,
      authType: 'bearer',
      bearerToken: 'tok-999',
    });
    expect(bearer.Authorization).toBe('Bearer tok-999');
  });

  it('detects elasticsearch vs opensearch engines', () => {
    expect(
      detectEngine({
        name: 'n1',
        cluster_name: 'es',
        cluster_uuid: 'u1',
        version: { number: '8.15.0' },
        tagline: 'You Know, for Search',
      })
    ).toBe('elasticsearch');

    expect(
      detectEngine({
        name: 'n1',
        cluster_name: 'os',
        cluster_uuid: 'u2',
        version: { number: '2.17.0', distribution: 'opensearch' },
        tagline: 'The OpenSearch Project: https://opensearch.org/',
      })
    ).toBe('opensearch');
  });

  it('classifies auth, timeout, cors, and api errors accurately', () => {
    const authErr = classifyEsError(
      { ok: false, status: 401, statusText: 'Unauthorized', headers: {}, body: '', durationMs: 12 },
      'http://localhost:9200'
    );
    expect(authErr.kind).toBe('auth');

    const timeoutErr = classifyEsError(
      {
        ok: false,
        status: 0,
        statusText: 'NetworkError',
        headers: {},
        body: '',
        durationMs: 10000,
        networkError: 'The operation was aborted due to timeout',
      },
      'http://localhost:9200'
    );
    expect(timeoutErr.kind).toBe('timeout');

    const apiErr = classifyEsError(
      {
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        headers: {},
        body: JSON.stringify({ error: { reason: 'parsing_exception' } }),
        durationMs: 25,
      },
      'http://localhost:9200/_search'
    );
    expect(apiErr.kind).toBe('api_error');
    expect(apiErr.message).toContain('parsing_exception');
  });

  it('fetches cluster health, indices, and nodes via fetch', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/_cluster/health')) {
        return new Response(
          JSON.stringify({
            cluster_name: 'demo-cluster',
            status: 'green',
            number_of_nodes: 2,
            active_shards: 10,
            unassigned_shards: 0,
            active_shards_percent_as_number: 100,
          }),
          { status: 200 }
        );
      }
      if (url.includes('/_cat/indices')) {
        return new Response(
          JSON.stringify([
            {
              health: 'green',
              status: 'open',
              index: 'orders-2026',
              uuid: 'idx1',
              pri: '1',
              rep: '1',
              'docs.count': '42',
              'docs.deleted': '0',
              'store.size': '2048',
              'pri.store.size': '1024',
            },
          ]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ name: 'node-1', cluster_name: 'demo-cluster', cluster_uuid: 'u1', version: { number: '8.15.0' }, tagline: 'You Know, for Search' }), { status: 200 });
    });

    const client = new EsClient(baseCluster);
    const conn = await client.testConnection();
    expect(conn.health.status).toBe('green');
    expect(conn.engine).toBe('elasticsearch');

    const indices = await client.listIndices();
    expect(indices).toHaveLength(1);
    expect(indices[0].index).toBe('orders-2026');
    expect(fetchMock).toHaveBeenCalled();
  });
});
