import { chromium } from '@playwright/test';
import http from 'http';
import path from 'path';
import fs from 'fs';
import os from 'os';

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

function startMockServers() {
  let statsPoll = 0;
  const indices = [
    { index: 'logs-2026-02', health: 'green', status: 'open', pri: '2', rep: '1', docs: 482100, size: 84000000 },
    { index: 'orders-prod', health: 'yellow', status: 'open', pri: '3', rep: '1', docs: 129450, size: 32000000 },
    { index: 'users-v2', health: 'green', status: 'open', pri: '1', rep: '1', docs: 54200, size: 12500000 },
  ];

  const esServer = http.createServer(async (req, res) => {
    const body = await readBody(req);
    const urlPath = (req.url || '/').split('?')[0];
    const method = (req.method || 'GET').toUpperCase();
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
          name: 'es-prod-node-1',
          cluster_name: 'prod-search-cluster',
          cluster_uuid: '9xK2-elastidb-8150',
          version: { number: '8.15.2', lucene_version: '9.11.1' },
          tagline: 'You Know, for Search',
        })
      );
      return;
    }

    if (urlPath === '/_cluster/health') {
      res.end(
        JSON.stringify({
          cluster_name: 'prod-search-cluster',
          status: 'yellow',
          timed_out: false,
          number_of_nodes: 2,
          number_of_data_nodes: 2,
          active_primary_shards: 6,
          active_shards: 11,
          relocating_shards: 0,
          initializing_shards: 0,
          unassigned_shards: 1,
          number_of_pending_tasks: 0,
          active_shards_percent_as_number: 91.7,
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
            'docs.deleted': i.index === 'orders-prod' ? '68000' : '120',
            'store.size': String(i.size),
            'pri.store.size': String(Math.round(i.size / 2)),
          }))
        )
      );
      return;
    }

    if (urlPath.startsWith('/_nodes/stats')) {
      statsPoll += 1;
      res.end(
        JSON.stringify({
          nodes: {
            n1: {
              name: 'es-prod-node-1',
              host: '10.0.1.12',
              ip: '10.0.1.12',
              os: { cpu: { percent: 26 + ((statsPoll * 7) % 18) } },
              jvm: { mem: { heap_used_percent: 48, heap_used_in_bytes: 2048000000, heap_max_in_bytes: 4294967296 } },
              fs: { total: { total_in_bytes: 250000000000, available_in_bytes: 162000000000 } },
              indices: {
                docs: { count: 340000 },
                search: { query_total: 18420 + statsPoll * 120, query_time_in_millis: 92000 + statsPoll * 480 },
                indexing: { index_total: 4200 + statsPoll * 45, index_time_in_millis: 12000 + statsPoll * 135 },
                segments: { memory_in_bytes: 64000000 },
                query_cache: { memory_size_in_bytes: 28000000 },
              },
            },
            n2: {
              name: 'es-prod-node-2',
              host: '10.0.1.13',
              ip: '10.0.1.13',
              os: { cpu: { percent: 21 + ((statsPoll * 5) % 14) } },
              jvm: { mem: { heap_used_percent: 39, heap_used_in_bytes: 1680000000, heap_max_in_bytes: 4294967296 } },
              fs: { total: { total_in_bytes: 250000000000, available_in_bytes: 178000000000 } },
              indices: {
                docs: { count: 325750 },
                search: { query_total: 15910 + statsPoll * 90, query_time_in_millis: 74000 + statsPoll * 360 },
                indexing: { index_total: 3900 + statsPoll * 30, index_time_in_millis: 11000 + statsPoll * 90 },
                segments: { memory_in_bytes: 58000000 },
                query_cache: { memory_size_in_bytes: 22000000 },
              },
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
            n2: { version: '8.15.2', roles: ['data', 'ingest'] },
          },
        })
      );
      return;
    }

    if (urlPath === '/_cat/shards') {
      res.end(
        JSON.stringify([
          { index: 'logs-2026-02', shard: '0', prirep: 'p', state: 'STARTED', docs: '241000', node: 'es-prod-node-1' },
          { index: 'logs-2026-02', shard: '0', prirep: 'r', state: 'STARTED', docs: '241000', node: 'es-prod-node-2' },
          { index: 'logs-2026-02', shard: '1', prirep: 'p', state: 'STARTED', docs: '241100', node: 'es-prod-node-2' },
          { index: 'logs-2026-02', shard: '1', prirep: 'r', state: 'STARTED', docs: '241100', node: 'es-prod-node-1' },
          { index: 'orders-prod', shard: '0', prirep: 'p', state: 'STARTED', docs: '65000', node: 'es-prod-node-1' },
          { index: 'orders-prod', shard: '0', prirep: 'r', state: 'UNASSIGNED', 'unassigned.reason': 'ALLOCATION_FAILED' },
          { index: 'users-v2', shard: '0', prirep: 'p', state: 'STARTED', docs: '54200', node: 'es-prod-node-2' },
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
          allocate_explanation: 'node does not match index setting [index.routing.allocation.require.tier: hot]',
        })
      );
      return;
    }

    if (urlPath === '/_all/_mapping') {
      res.end(
        JSON.stringify({
          'logs-2026-02': {
            mappings: {
              properties: {
                timestamp: { type: 'date' },
                level: { type: 'keyword' },
                service: { type: 'keyword' },
                latencyMs: { type: 'integer' },
                message: { type: 'text', analyzer: 'standard', fields: { keyword: { type: 'keyword' } } },
              },
            },
          },
          'orders-prod': {
            mappings: {
              properties: {
                orderId: { type: 'keyword' },
                customer: { type: 'keyword' },
                total: { type: 'double' },
                status: { type: 'keyword' },
                message: { type: 'keyword' },
                items: {
                  type: 'nested',
                  properties: { sku: { type: 'keyword' }, qty: { type: 'integer' } },
                },
              },
            },
          },
          'users-v2': {
            mappings: {
              properties: {
                userId: { type: 'keyword' },
                email: { type: 'keyword' },
                active: { type: 'boolean' },
              },
            },
          },
        })
      );
      return;
    }

    if (urlPath === '/_analyze' || /^\/[^/]+\/_analyze$/.test(urlPath)) {
      const parsed = JSON.parse(body || '{}');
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

    if (urlPath === '/_search' || /^\/[^/]+\/_search$/.test(urlPath)) {
      const reqBody = JSON.parse(body || '{}');
      res.end(
        JSON.stringify({
          took: 6,
          hits: {
            total: { value: 3, relation: 'eq' },
            hits: [
              {
                _index: 'logs-2026-02',
                _id: 'evt-901',
                _score: 1.0,
                _source: {
                  timestamp: '2026-12-07T08:10:00Z',
                  level: 'ERROR',
                  service: 'checkout-api',
                  latencyMs: 412,
                  message: 'Gateway timeout connecting to payment provider',
                },
              },
              {
                _index: 'logs-2026-02',
                _id: 'evt-902',
                _score: 1.0,
                _source: {
                  timestamp: '2026-12-07T08:10:15Z',
                  level: 'INFO',
                  service: 'auth-service',
                  latencyMs: 14,
                  message: 'Token refresh succeeded',
                },
              },
              {
                _index: 'logs-2026-02',
                _id: 'evt-903',
                _score: 1.0,
                _source: {
                  timestamp: '2026-12-07T08:11:02Z',
                  level: 'WARN',
                  service: 'inventory-sync',
                  latencyMs: 185,
                  message: 'Retry queue depth reached 80%',
                },
              },
            ],
          },
          ...(reqBody.profile
            ? {
                profile: {
                  shards: [
                    {
                      id: '[es-prod-node-1][logs-2026-02][0]',
                      searches: [
                        {
                          query: [
                            {
                              type: 'BooleanQuery',
                              description: '+level:ERROR +service:checkout-api',
                              time_in_nanos: 14_820_000,
                              children: [
                                {
                                  type: 'TermQuery',
                                  description: 'level:ERROR',
                                  time_in_nanos: 4_120_000,
                                },
                              ],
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

    res.end(JSON.stringify({ ok: true }));
  });

  const mcpServer = http.createServer(async (req, res) => {
    const body = await readBody(req);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const rpc = JSON.parse(body || '{}');
    if (rpc.method === 'initialize') {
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
                description: 'Read-only shard & cluster diagnostics',
                annotations: { readOnlyHint: true },
              },
              {
                name: 'delete_index_dangerous',
                description: 'Delete index',
                annotations: { destructiveHint: true },
              },
            ],
          },
        })
      );
      return;
    }
    res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text: 'Diagnostics OK' }] } }));
  });

  const llmServer = http.createServer(async (req, res) => {
    const body = await readBody(req);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const payload = JSON.parse(body || '{}');
    const msgs = payload.messages || [];
    const lastUser = [...msgs].reverse().find((m) => m.role === 'user')?.content || '';
    const lastMsg = msgs[msgs.length - 1];

    if (lastMsg?.role === 'user') {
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
                      id: 'tc-1',
                      type: 'function',
                      function: { name: 'list_indices', arguments: '{}' },
                    },
                    {
                      id: 'tc-2',
                      type: 'function',
                      function: {
                        name: 'suggest_write_operation',
                        arguments: JSON.stringify({
                          title: 'Delete logs older than 30 days',
                          method: 'POST',
                          path: '/logs-2026-02/_delete_by_query',
                          body: JSON.stringify(
                            { query: { range: { timestamp: { lt: 'now-30d/d' } } } },
                            null,
                            2
                          ),
                          explanation: 'Removes documents in logs-2026-02 where timestamp is older than 30 days.',
                          warning: 'Permanent deletion! Test with _count first before running in REST Console.',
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

      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  { id: 'tc-a', type: 'function', function: { name: 'get_cluster_overview', arguments: '{}' } },
                  { id: 'tc-b', type: 'function', function: { name: 'list_indices', arguments: '{}' } },
                ],
              },
            },
          ],
        })
      );
      return;
    }

    const toolContent = msgs.filter((m) => m.role === 'tool').map((m) => m.content || '').join('\n');
    if (toolContent.includes('suggestion_recorded')) {
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: 'assistant',
                content:
                  'Chat execution is strictly read-only, so no documents were modified. I verified `logs-2026-02` exists (482,100 docs) and prepared a `_delete_by_query` suggestion card below for manual review in the REST Console.',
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
                'Cluster `prod-search-cluster` (v8.15.2) is **yellow** with 2 nodes, 11 active shards, and 1 unassigned replica shard on `orders-prod`. Largest index is `logs-2026-02` with 482,100 docs.',
            },
          },
        ],
      })
    );
  });

  return { esServer, mcpServer, llmServer };
}

async function run() {
  const outDir = path.resolve(process.cwd(), 'docs/screenshots');
  fs.mkdirSync(outDir, { recursive: true });

  const { esServer, mcpServer, llmServer } = startMockServers();
  await new Promise((r) => esServer.listen(0, '127.0.0.1', r));
  await new Promise((r) => mcpServer.listen(0, '127.0.0.1', r));
  await new Promise((r) => llmServer.listen(0, '127.0.0.1', r));

  const esPort = esServer.address().port;
  const mcpPort = mcpServer.address().port;
  const llmPort = llmServer.address().port;

  const extensionPath = path.resolve(process.cwd(), 'dist');
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'elastidb-shots-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 1440, height: 900 },
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--headless=new',
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker');
    const extId = sw.url().split('/')[2];

    const page = await context.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`chrome-extension://${extId}/index.html`);

    // Configure Cluster, LLM, and MCP
    await page.getByRole('button', { name: 'Add Your First Cluster' }).click();
    await page.getByLabel('Cluster Name').fill('Prod Search Cluster');
    await page.getByLabel('Cluster URL').fill(`http://127.0.0.1:${esPort}`);
    await page.getByRole('button', { name: 'Save & Connect' }).click();
    await page.getByText(/Connected to prod-search-cluster/).waitFor();

    await page.getByRole('button', { name: /LLM Providers/ }).click();
    await page.getByLabel('Provider Type').selectOption('openai');
    await page.getByLabel('LLM Base URL').fill(`http://127.0.0.1:${llmPort}/v1`);
    await page.getByLabel('LLM API Key').fill('sk-demo');
    await page.getByRole('button', { name: 'Save Provider' }).click();
    await page.getByText(/Saved & activated/).waitFor();

    await page.getByRole('button', { name: /MCP Servers/ }).click();
    await page.getByLabel('MCP Server URL').fill(`http://127.0.0.1:${mcpPort}/mcp`);
    await page.getByRole('button', { name: /Connect & Discover Tools/ }).click();
    await page.getByText(/1 read-only allowed, 1 write-blocked/).waitFor();
    await page.screenshot({ path: path.join(outDir, '09-settings-mcp.png') });

    // 1. Dashboard
    await page.getByTestId('nav-dashboard').click();
    await page.getByText('logs-2026-02').waitFor();
    await page.screenshot({ path: path.join(outDir, '01-dashboard.png') });

    // 1b. Cluster Resource Monitoring Graphs
    await page.getByTestId('nav-monitoring').click();
    await page.getByTestId('mon-cpu-kpi').waitFor();
    await page.getByRole('button', { name: 'Sample Now' }).click();
    await page.getByRole('button', { name: 'Sample Now' }).click();
    await page.getByRole('img', { name: 'CPU Utilization (%)' }).waitFor();
    await page.screenshot({ path: path.join(outDir, '10-monitoring.png') });

    // 2. Nodes & Shards Matrix + Explain
    await page.getByTestId('nav-nodes').click();
    await page.getByRole('columnheader', { name: 'es-prod-node-1' }).waitFor();
    await page.getByRole('button', { name: 'R0' }).last().click();
    await page.getByText(/Allocation Explanation: orders-prod/).waitFor();
    await page.screenshot({ path: path.join(outDir, '02-nodes-shards.png') });

    // 3. Indices
    await page.getByTestId('nav-indices').click();
    await page.getByTestId('index-row-orders-prod').waitFor();
    await page.screenshot({ path: path.join(outDir, '03-indices.png') });

    // 4. Documents
    await page.getByTestId('nav-documents').click();
    await page.getByText('checkout-api').waitFor();
    await page.screenshot({ path: path.join(outDir, '04-documents.png') });

    // 5. REST Console
    await page.getByTestId('nav-console').click();
    await page.getByLabel('Request Path').fill('/_cluster/health');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByTestId('rest-response-status').waitFor();
    await page.screenshot({ path: path.join(outDir, '05-rest-console.png') });

    // 6. Architect Lab: Audit & Capacity + Diff & TS Codegen + Profiler
    await page.getByTestId('nav-architect').click();
    await page.getByTestId('calc-primary-shards').waitFor();
    await page.screenshot({ path: path.join(outDir, '06-architect-audit.png') });

    await page.getByTestId('lab-tab-diff').click();
    await page.getByTestId('generated-ts-code').waitFor();
    await page.screenshot({ path: path.join(outDir, '07-schema-diff-ts.png') });

    // 7. Read-Only AI Copilot Drawer (open alongside Dashboard)
    await page.getByTestId('nav-dashboard').click();
    await page.getByTestId('toggle-copilot-btn').click();
    const drawer = page.getByTestId('copilot-drawer');
    await drawer.locator('textarea').fill('Summarize cluster health and suggest a query to delete logs older than 30 days');
    await drawer.getByLabel('Send message').click();
    await drawer.getByTestId('write-suggestion-card').waitFor();
    await page.screenshot({ path: path.join(outDir, '08-ai-copilot-readonly.png') });

    console.log('Saved screenshots to', outDir);
  } finally {
    await context.close();
    esServer.close();
    mcpServer.close();
    llmServer.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
