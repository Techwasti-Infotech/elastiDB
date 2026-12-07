import { afterEach, describe, expect, it, vi } from 'vitest';
import { McpClient } from '../../src/services/mcpClient';
import type { McpServerConfig } from '../../src/types';

const server: McpServerConfig = {
  id: 'mcp-1',
  name: 'Test MCP',
  url: 'http://localhost:3100/mcp',
  headers: { Authorization: 'Bearer secret' },
  enabled: true,
  tools: [],
};

describe('McpClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('discovers tools and marks write tools as blocked', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const req = JSON.parse(String(init?.body || '{}')) as { id?: number; method: string };
      if (req.method === 'initialize') {
        return new Response(
          JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }),
          { status: 200, headers: { 'mcp-session-id': 'sess-1', 'content-type': 'application/json' } }
        );
      }
      if (req.method === 'notifications/initialized') {
        return new Response('', { status: 202 });
      }
      if (req.method === 'tools/list') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: req.id,
            result: {
              tools: [
                {
                  name: 'es_get_cluster_stats',
                  description: 'Read cluster stats',
                  annotations: { readOnlyHint: true },
                },
                {
                  name: 'es_delete_index',
                  description: 'Delete an index',
                  annotations: { destructiveHint: true },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (req.method === 'tools/call') {
        return new Response(
          `event: message\ndata: ${JSON.stringify({
            jsonrpc: '2.0',
            id: req.id,
            result: { content: [{ type: 'text', text: '{"status":"green"}' }] },
          })}\n\n`,
          { status: 200, headers: { 'content-type': 'text/event-stream' } }
        );
      }
      return new Response('{}', { status: 404 });
    });

    const client = new McpClient();
    const tools = await client.initializeAndListTools(server);
    expect(tools).toHaveLength(2);
    expect(tools[0].readOnlyAllowed).toBe(true);
    expect(tools[1].readOnlyAllowed).toBe(false);

    const updatedServer: McpServerConfig = { ...server, tools };
    const output = await client.callReadOnlyTool(updatedServer, 'es_get_cluster_stats', {});
    expect(output).toContain('green');

    await expect(
      client.callReadOnlyTool(updatedServer, 'es_delete_index', { index: 'logs' })
    ).rejects.toThrow(/blocked/i);
  });
});
