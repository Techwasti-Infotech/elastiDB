import { test, expect, chromium, type BrowserContext } from '@playwright/test';
import http from 'http';
import path from 'path';
import fs from 'fs';
import os from 'os';

interface RecordedRequest {
  method: string;
  url: string;
  body: string;
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

function createMockEsServer() {
  const requests: RecordedRequest[] = [];
  const indices: Array<{
    index: string;
    health: string;
    status: string;
    pri: string;
    rep: string;
    docs: number;
  }> = [
    { index: 'logs-2026', health: 'green', status: 'open', pri: '1', rep: '1', docs: 120 },
    { index: 'orders-prod', health: 'yellow', status: 'open', pri: '2', rep: '1', docs: 45 },
  ];

  const docsByIndex: Record<string, Array<{ _id: string; _source: Record<string, unknown> }>> = {
    'logs-2026': [
      { _id: 'log-1', _source: { level: 'INFO', service: 'api-gateway', message: 'Started' } },
      { _id: 'log-2', _source: { level: 'ERROR', service: 'auth', message: 'Token expired' } },
    ],
    'orders-prod': [
      { _id: 'ord-100', _source: { customer: 'Alice', total: 199.5, status: 'paid' } },
    ],
  };

  const server = http.createServer(async (req, res) => {
    const body = await readBody(req);
    const urlPath = (req.url || '/').split('?')[0];
    const method = (req.method || 'GET').toUpperCase();
    requests.push({ method, url: req.url || '/', body });

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,HEAD,OPTIONS');

    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (method === 'GET' && urlPath === '/') {
      res.end(
        JSON.stringify({
          name: 'es-node-1',
          cluster_name: 'elastidb-e2e-cluster',
          cluster_uuid: 'uuid-e2e-1234',
          version: { number: '8.15.2', lucene_version: '9.11.1' },
          tagline: 'You Know, for Search',
        })
      );
      return;
    }

    if (urlPath === '/_cluster/health') {
      res.end(
        JSON.stringify({
          cluster_name: 'elastidb-e2e-cluster',
          status: 'yellow',
          timed_out: false,
          number_of_nodes: 2,
          number_of_data_nodes: 2,
          active_primary_shards: 3,
          active_shards: 5,
          relocating_shards: 0,
          initializing_shards: 0,
          unassigned_shards: 1,
          number_of_pending_tasks: 0,
          active_shards_percent_as_number: 83.3,
        })
      );
      return;
    }

    if (urlPath === '/_cat/indices') {
      res.end(
        JSON.stringify(
          indices.map((i) => ({
            health: i.health,
            status: i.status,
            index: i.index,
            uuid: `uuid-${i.index}`,
            pri: i.pri,
            rep: i.rep,
            'docs.count': String(i.docs),
            'docs.deleted': '0',
            'store.size': String(i.docs * 1024),
            'pri.store.size': String(i.docs * 512),
          }))
        )
      );
      return;
    }

    if (urlPath.startsWith('/_nodes/stats')) {
      res.end(
        JSON.stringify({
          nodes: {
            n1: {
              name: 'es-node-1',
              host: '127.0.0.1',
              ip: '127.0.0.1',
              os: { cpu: { percent: 18 } },
              jvm: { mem: { heap_used_percent: 42, heap_used_in_bytes: 512000000, heap_max_in_bytes: 1024000000 } },
              fs: { total: { total_in_bytes: 10000000000, available_in_bytes: 7000000000 } },
              indices: { docs: { count: 165 }, search: { query_total: 420 } },
            },
          },
        })
      );
      return;
    }

    if (urlPath.startsWith('/_nodes/')) {
      res.end(
        JSON.stringify({
          nodes: {
            n1: { version: '8.15.2', roles: ['master', 'data', 'ingest'] },
          },
        })
      );
      return;
    }

    if (urlPath === '/_cat/shards') {
      res.end(
        JSON.stringify([
          { index: 'logs-2026', shard: '0', prirep: 'p', state: 'STARTED', docs: '120', store: '120kb', node: 'es-node-1' },
          { index: 'orders-prod', shard: '0', prirep: 'p', state: 'STARTED', docs: '45', store: '45kb', node: 'es-node-1' },
          { index: 'orders-prod', shard: '0', prirep: 'r', state: 'UNASSIGNED', 'unassigned.reason': 'CLUSTER_RECOVERED' },
        ])
      );
      return;
    }

    if (urlPath === '/_cluster/allocation/explain') {
      res.end(
        JSON.stringify({
          index: 'orders-prod',
          shard: 0,
          primary: false,
          current_state: 'unassigned',
          can_allocate: 'no',
          allocate_explanation: 'cannot allocate replica on the same node as primary',
        })
      );
      return;
    }

    if (urlPath === '/_tasks') {
      res.end(
        JSON.stringify({
          nodes: {
            n1: {
              name: 'es-node-1',
              tasks: {
                'n1:99': {
                  action: 'cluster:monitor/tasks/lists',
                  start_time_in_millis: Date.now() - 5000,
                  running_time_in_nanos: 5000000,
                  cancellable: false,
                  description: 'list tasks',
                },
              },
            },
          },
        })
      );
      return;
    }

    if (urlPath === '/_cat/aliases') {
      res.end(JSON.stringify([{ alias: 'logs-current', index: 'logs-2026', is_write_index: 'true' }]));
      return;
    }

    if (urlPath === '/_index_template') {
      res.end(JSON.stringify({ index_templates: [{ name: 'logs-tpl' }] }));
      return;
    }
    if (urlPath === '/_component_template') {
      res.end(JSON.stringify({ component_templates: [] }));
      return;
    }
    if (urlPath === '/_template') {
      res.end(JSON.stringify({}));
      return;
    }
    if (urlPath === '/_snapshot/_all') {
      res.end(JSON.stringify({ 'backup-repo': { type: 'fs' } }));
      return;
    }
    if (urlPath === '/_snapshot/backup-repo/_all') {
      res.end(
        JSON.stringify({
          snapshots: [{ snapshot: 'snap-2026-01', state: 'SUCCESS', indices: ['logs-2026'], start_time: '2026-01-01T00:00:00Z' }],
        })
      );
      return;
    }

    // Index create
    if (method === 'PUT' && /^\/[^/_]+$/.test(urlPath)) {
      const idx = urlPath.slice(1);
      if (!indices.some((i) => i.index === idx)) {
        indices.push({ index: idx, health: 'green', status: 'open', pri: '1', rep: '0', docs: 0 });
        docsByIndex[idx] = [];
      }
      res.end(JSON.stringify({ acknowledged: true, index: idx }));
      return;
    }

    // Index delete
    if (method === 'DELETE' && /^\/[^/_]+$/.test(urlPath)) {
      const idx = urlPath.slice(1);
      const pos = indices.findIndex((i) => i.index === idx);
      if (pos >= 0) indices.splice(pos, 1);
      res.end(JSON.stringify({ acknowledged: true }));
      return;
    }

    // Index inspect endpoints
    if (urlPath === '/_all/_mapping') {
      res.end(
        JSON.stringify({
          'logs-2026': {
            mappings: {
              properties: {
                level: { type: 'keyword' },
                service: { type: 'keyword' },
                message: { type: 'text', analyzer: 'standard' },
              },
            },
          },
          'orders-prod': {
            mappings: {
              properties: {
                customer: { type: 'keyword' },
                total: { type: 'double' },
                message: { type: 'keyword' },
              },
            },
          },
        })
      );
      return;
    }

    if (urlPath === '/_analyze' || /^\/[^/]+\/_analyze$/.test(urlPath)) {
      const parsed = JSON.parse(body || '{}') as { text?: string };
      const words = String(parsed.text || '').split(/[^a-zA-Z0-9]+/).filter(Boolean);
      let pos = 0;
      const tokens = words.map((w, idx) => {
        const start = pos;
        pos += w.length + 1;
        return {
          token: w.toLowerCase(),
          start_offset: start,
          end_offset: start + w.length,
          type: '<ALPHANUM>',
          position: idx,
        };
      });
      res.end(JSON.stringify({ tokens }));
      return;
    }

    const idxInspect = urlPath.match(/^\/([^/]+)\/(_mapping|_settings|_stats|_alias)$/);
    if (idxInspect) {
      const idx = idxInspect[1];
      res.end(
        JSON.stringify({
          [idx]: {
            mappings: { properties: { level: { type: 'keyword' }, message: { type: 'text' } } },
            settings: { index: { number_of_shards: '1', number_of_replicas: '1' } },
          },
        })
      );
      return;
    }

    // Document create/update
    const docPut = urlPath.match(/^\/([^/]+)\/_doc(?:\/([^/]+))?$/);
    if ((method === 'PUT' || method === 'POST') && docPut) {
      const idx = docPut[1];
      const docId = docPut[2] || `doc-${Date.now()}`;
      const source = JSON.parse(body || '{}');
      docsByIndex[idx] = docsByIndex[idx] || [];
      const existing = docsByIndex[idx].findIndex((d) => d._id === docId);
      if (existing >= 0) docsByIndex[idx][existing]._source = source;
      else docsByIndex[idx].unshift({ _id: docId, _source: source });
      res.end(JSON.stringify({ _index: idx, _id: docId, result: 'created' }));
      return;
    }

    // Search
    if (urlPath === '/_search' || /^\/[^/]+\/_search$/.test(urlPath)) {
      const reqBody = JSON.parse(body || '{}') as { profile?: boolean };
      const targetIdx = urlPath === '/_search' ? null : urlPath.split('/')[1];
      const hits = targetIdx
        ? (docsByIndex[targetIdx] || []).map((d) => ({ _index: targetIdx, _id: d._id, _score: 1, _source: d._source }))
        : Object.entries(docsByIndex).flatMap(([idx, list]) =>
            list.map((d) => ({ _index: idx, _id: d._id, _score: 1, _source: d._source }))
          );
      res.end(
        JSON.stringify({
          took: 4,
          hits: { total: { value: hits.length, relation: 'eq' }, hits },
          ...(reqBody.profile
            ? {
                profile: {
                  shards: [
                    {
                      id: `[es-node-1][${targetIdx || 'logs-2026'}][0]`,
                      searches: [
                        {
                          query: [
                            {
                              type: 'MatchAllDocsQuery',
                              description: '*:*',
                              time_in_nanos: 3_400_000,
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              }
            : {}),
        })
      );
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ error: { reason: `Unhandled mock route ${method} ${urlPath}` } }));
  });

  return { server, requests };
}

function createMockMcpServer() {
  const server = http.createServer(async (req, res) => {
    const body = await readBody(req);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const rpc = JSON.parse(body || '{}') as { id?: number; method: string; params?: { name?: string } };
    if (rpc.method === 'initialize') {
      res.setHeader('mcp-session-id', 'e2e-mcp-session');
      res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2024-11-05' } }));
      return;
    }
    if (rpc.method === 'notifications/initialized') {
      res.writeHead(202);
      res.end();
      return;
    }
    if (rpc.method === 'tools/list') {
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: rpc.id,
          result: {
            tools: [
              {
                name: 'get_es_diagnostics',
                description: 'Fetch read-only Elasticsearch diagnostic report',
                annotations: { readOnlyHint: true },
                inputSchema: { type: 'object', properties: {} },
              },
              {
                name: 'drop_all_indices',
                description: 'Destructive delete all indices',
                annotations: { destructiveHint: true },
                inputSchema: { type: 'object', properties: {} },
              },
            ],
          },
        })
      );
      return;
    }
    if (rpc.method === 'tools/call') {
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: rpc.id,
          result: {
            content: [{ type: 'text', text: 'MCP_DIAG_OK: replica shard unassigned due to single-node/anti-affinity rule.' }],
          },
        })
      );
      return;
    }
    res.writeHead(404);
    res.end('{}');
  });
  return server;
}

function createMockLlmServer() {
  const server = http.createServer(async (req, res) => {
    const body = await readBody(req);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const payload = JSON.parse(body || '{}') as {
      messages: Array<{ role: string; content?: string; tool_calls?: Array<{ function: { name: string } }> }>;
    };
    const msgs = payload.messages || [];
    const lastUser = [...msgs].reverse().find((m) => m.role === 'user')?.content || '';
    const lastMsg = msgs[msgs.length - 1];

    // Step 1: initial user prompt -> trigger tool calls
    if (lastMsg?.role === 'user') {
      if (lastUser === 'Reply OK') {
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'OK' } }] }));
        return;
      }

      if (lastUser.toLowerCase().includes('delete')) {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: null,
                  tool_calls: [
                    {
                      id: 'call-blocked-write',
                      type: 'function',
                      function: {
                        name: 'execute_readonly_es_query',
                        arguments: JSON.stringify({ method: 'DELETE', path: '/logs-2026' }),
                      },
                    },
                    {
                      id: 'call-suggest-write',
                      type: 'function',
                      function: {
                        name: 'suggest_write_operation',
                        arguments: JSON.stringify({
                          title: 'Delete logs-2026 index',
                          method: 'DELETE',
                          path: '/logs-2026',
                          explanation: 'Permanently removes the logs-2026 index.',
                          warning: 'Irreversible data loss!',
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          })
        );
        return;
      }

      if (lastUser.toLowerCase().includes('mcp')) {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: null,
                  tool_calls: [
                    {
                      id: 'call-mcp-diag',
                      type: 'function',
                      function: {
                        name: 'mcp_0_get_es_diagnostics',
                        arguments: '{}',
                      },
                    },
                  ],
                },
              },
            ],
          })
        );
        return;
      }

      // Default read-only cluster inspection
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call-overview',
                    type: 'function',
                    function: { name: 'get_cluster_overview', arguments: '{}' },
                  },
                  {
                    id: 'call-indices',
                    type: 'function',
                    function: { name: 'list_indices', arguments: '{}' },
                  },
                ],
              },
            },
          ],
        })
      );
      return;
    }

    // Step 2: after tool results return
    const toolMsgs = msgs.filter((m) => m.role === 'tool').map((m) => m.content || '').join('\n');
    if (toolMsgs.includes('suggestion_recorded')) {
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content:
                  'Chat is strictly read-only, so the DELETE request was blocked. I prepared a query suggestion card below so you can review and open it in the REST Console.',
              },
            },
          ],
        })
      );
      return;
    }

    if (toolMsgs.includes('MCP_DIAG_OK')) {
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content:
                  'MCP diagnostics confirmed: MCP_DIAG_OK: replica shard unassigned due to single-node/anti-affinity rule.',
              },
            },
          ],
        })
      );
      return;
    }

    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              role: 'assistant',
              content:
                'Cluster "elastidb-e2e-cluster" is yellow (1 unassigned shard) with indices logs-2026 (120 docs) and orders-prod (45 docs).',
            },
          },
        ],
      })
    );
  });
  return server;
}

test.describe('ElastiDB Chrome Extension End-to-End', () => {
  let esMock: ReturnType<typeof createMockEsServer>;
  let mcpMock: http.Server;
  let llmMock: http.Server;
  let esPort: number;
  let mcpPort: number;
  let llmPort: number;
  let context: BrowserContext;
  let userDataDir: string;

  test.beforeAll(async () => {
    esMock = createMockEsServer();
    mcpMock = createMockMcpServer();
    llmMock = createMockLlmServer();

    await new Promise<void>((r) => esMock.server.listen(0, '127.0.0.1', r));
    await new Promise<void>((r) => mcpMock.listen(0, '127.0.0.1', r));
    await new Promise<void>((r) => llmMock.listen(0, '127.0.0.1', r));

    esPort = (esMock.server.address() as { port: number }).port;
    mcpPort = (mcpMock.address() as { port: number }).port;
    llmPort = (llmMock.address() as { port: number }).port;

    const extensionPath = path.resolve(process.cwd(), 'dist');
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elastidb-e2e-'));
    context = await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        '--headless=new',
      ],
    });
  });

  test.afterAll(async () => {
    await context?.close();
    esMock?.server.close();
    mcpMock?.close();
    llmMock?.close();
    if (userDataDir && fs.existsSync(userDataDir)) {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('full extension workflow: cluster, indices, documents, console, MCP, and read-only AI copilot', async () => {
    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) {
      serviceWorker = await context.waitForEvent('serviceworker');
    }
    const extensionId = serviceWorker.url().split('/')[2];
    expect(extensionId).toBeTruthy();

    // Verify popup opens cleanly
    const popupPage = await context.newPage();
    const popupErrors: string[] = [];
    popupPage.on('pageerror', (e) => popupErrors.push(e.message));
    await popupPage.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popupPage.getByText('ElastiDB Studio')).toBeVisible();
    await popupPage.close();

    // Open full extension studio
    const page = await context.newPage();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(`chrome-extension://${extensionId}/index.html`);
    await expect(page.getByText('Welcome to ElastiDB Studio')).toBeVisible();

    // 1. Add Elasticsearch Cluster in Settings
    await page.getByRole('button', { name: 'Add Your First Cluster' }).click();
    await page.getByLabel('Cluster Name').fill('E2E Cluster');
    await page.getByLabel('Cluster URL').fill(`http://127.0.0.1:${esPort}`);
    await page.getByRole('button', { name: 'Save & Connect' }).click();
    await expect(page.getByText(/Connected to elastidb-e2e-cluster/)).toBeVisible();

    // 2. Configure OpenAI-Compatible LLM Provider
    await page.getByRole('button', { name: /LLM Providers/ }).click();
    await page.getByLabel('Provider Type').selectOption('openai-compatible');
    await page.getByLabel('LLM Display Name').fill('E2E Mock GPT');
    await page.getByLabel('LLM Base URL').fill(`http://127.0.0.1:${llmPort}/v1`);
    await page.getByLabel('LLM Model ID').fill('gpt-4o-mini');
    await page.getByLabel('LLM API Key').fill('sk-e2e');
    await page.getByRole('button', { name: 'Save Provider' }).click();
    await expect(page.getByText(/Saved & activated "E2E Mock GPT"/)).toBeVisible();

    // 3. Configure MCP Server & Verify Tool Discovery (Read-Only allowed, Destructive blocked)
    await page.getByRole('button', { name: /MCP Servers/ }).click();
    await page.getByLabel('MCP Server Name').fill('E2E ES MCP');
    await page.getByLabel('MCP Server URL').fill(`http://127.0.0.1:${mcpPort}/mcp`);
    await page.getByRole('button', { name: /Connect & Discover Tools/ }).click();
    await expect(page.getByText(/1 read-only allowed, 1 write-blocked/)).toBeVisible();

    // 4. Dashboard Check
    await page.getByTestId('nav-dashboard').click();
    await expect(page.getByTestId('cluster-health-badge')).toHaveText('yellow');
    await expect(page.getByText('logs-2026')).toBeVisible();

    // 4b. Resource Monitoring Graphs Check
    await page.getByTestId('nav-monitoring').click();
    await expect(page.getByTestId('mon-cpu-kpi')).toContainText('18%');
    await page.getByRole('button', { name: 'Sample Now' }).click();
    await expect(page.getByRole('img', { name: 'CPU Utilization (%)' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'JVM Heap & Disk Utilization (%)' })).toBeVisible();

    // 5. Nodes & Shards Matrix + Explain Unassigned Shard
    await page.getByTestId('nav-nodes').click();
    await expect(page.getByRole('columnheader', { name: 'es-node-1' })).toBeVisible();
    await page.getByRole('button', { name: 'R0' }).click();
    await expect(page.getByText(/Allocation Explanation: orders-prod/)).toBeVisible();

    // 6. Indices Page: Create Index & Smart Filter
    await page.getByTestId('nav-indices').click();
    await page.getByRole('button', { name: 'Create Index' }).click();
    await page.getByPlaceholder('e.g. app-logs-2026').fill('metrics-2026');
    await page.locator('form').getByRole('button', { name: 'Create Index' }).click();
    await expect(page.getByTestId('index-row-metrics-2026')).toBeVisible();

    // 7. Documents Explorer
    await page.getByTestId('nav-documents').click();
    await expect(page.getByText('api-gateway')).toBeVisible();

    // 8. REST Console: Run query & Save to Library
    await page.getByTestId('nav-console').click();
    await page.getByLabel('Request Path').fill('/_cluster/health');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByTestId('rest-response-status')).toHaveText('HTTP 200');

    // 9. Architect & Developer Lab: Audit, Schema Diff & TS Codegen, Analyzer Workbench, Query Profiler
    await page.getByTestId('nav-architect').click();
    await expect(page.getByText('Architect & Developer Lab')).toBeVisible();
    await expect(page.getByTestId('calc-primary-shards')).toBeVisible();

    await page.getByTestId('lab-tab-diff').click();
    await expect(page.getByTestId('generated-ts-code')).toContainText('export interface Logs2026Document');

    await page.getByTestId('lab-tab-analyzer').click();
    await page.getByRole('button', { name: /Inspect Tokens/ }).click();
    await expect(page.getByTestId('analyzer-tokens')).toContainText('elastidb');

    await page.getByTestId('lab-tab-profiler').click();
    await page.getByRole('button', { name: 'Run Query Profiler' }).click();
    await expect(page.getByTestId('profile-results')).toContainText('MatchAllDocsQuery');

    // 10. Templates & Aliases + Snapshots + Tasks
    await page.getByTestId('nav-templates').click();
    await expect(page.getByText('logs-current')).toBeVisible();
    await page.getByTestId('nav-snapshots').click();
    await expect(page.getByText('snap-2026-01')).toBeVisible();
    await page.getByTestId('nav-tasks').click();
    await expect(page.getByText('cluster:monitor/tasks/lists')).toBeVisible();

    // 10. AI Copilot: Grounded Read-Only Query + MCP Tool + Write Guard Enforcement
    const writeRequestsBeforeChat = esMock.requests.filter(
      (r) => r.method === 'DELETE' || r.method === 'PUT'
    ).length;

    await page.getByTestId('toggle-copilot-btn').click();
    const drawer = page.getByTestId('copilot-drawer');
    await expect(drawer).toBeVisible();

    // 10a. Grounded Read-Only Question
    const chatInput = drawer.locator('textarea');
    await chatInput.fill('What indices exist and what is the cluster health?');
    await drawer.getByLabel('Send message').click();
    await expect(drawer.getByText(/elastidb-e2e-cluster/)).toBeVisible();
    await expect(drawer.getByText(/Verified Tool Calls \(2\)/)).toBeVisible();

    // 10b. MCP Tool Invocation
    await chatInput.fill('Use MCP diagnostics tool to inspect the cluster');
    await drawer.getByLabel('Send message').click();
    await expect(drawer.getByText(/MCP_DIAG_OK/)).toBeVisible();

    // 10c. Write Request -> Blocked by Read-Only Guard, emits Write Suggestion Card, opens in REST Console
    await chatInput.fill('Delete the logs-2026 index now');
    await drawer.getByLabel('Send message').click();
    await expect(drawer.getByTestId('write-suggestion-card')).toBeVisible();

    // Verify ZERO write requests were sent to Elasticsearch from the chat window!
    const writeRequestsAfterChat = esMock.requests.filter(
      (r) => r.method === 'DELETE' || r.method === 'PUT'
    ).length;
    expect(writeRequestsAfterChat).toBe(writeRequestsBeforeChat);

    // Click "Open in REST Console" on suggestion card
    await drawer.getByRole('button', { name: 'Open in REST Console' }).click();
    await expect(page.getByLabel('HTTP Method')).toHaveValue('DELETE');
    await expect(page.getByLabel('Request Path')).toHaveValue('/logs-2026');

    expect(popupErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
