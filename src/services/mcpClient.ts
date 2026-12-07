import type { McpServerConfig, McpToolSchema } from '../types';
import { performHttpRequest } from './httpClient';
import { classifyMcpToolReadOnly } from './readonlyGuard';

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

function parseMcpBody(body: string, contentType?: string): JsonRpcResponse {
  const trimmed = (body || '').trim();
  if (!trimmed) return {};

  // Handle Streamable HTTP SSE format (`data: {...}`)
  if ((contentType || '').includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const lines = trimmed.split(/\r?\n/);
    let lastJson: JsonRpcResponse = {};
    for (const line of lines) {
      if (line.startsWith('data:')) {
        const payload = line.slice(5).trim();
        if (payload && payload !== '[DONE]') {
          try {
            lastJson = JSON.parse(payload) as JsonRpcResponse;
          } catch {
            // ignore non-json SSE lines
          }
        }
      }
    }
    return lastJson;
  }

  return JSON.parse(trimmed) as JsonRpcResponse;
}

export class McpClient {
  private sessionIds = new Map<string, string>();
  private nextId = 1;

  private async rpc(
    server: McpServerConfig,
    method: string,
    params?: Record<string, unknown>,
    isNotification = false
  ): Promise<unknown> {
    const id = isNotification ? undefined : this.nextId++;
    const payload = isNotification
      ? { jsonrpc: '2.0', method, params: params ?? {} }
      : { jsonrpc: '2.0', id, method, params: params ?? {} };

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(server.headers || {}),
    };

    const existingSession = this.sessionIds.get(server.id);
    if (existingSession) {
      headers['mcp-session-id'] = existingSession;
    }

    const res = await performHttpRequest({
      url: server.url.trim(),
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      timeoutMs: 20000,
    });

    const sessionHeader = res.headers['mcp-session-id'] || res.headers['Mcp-Session-Id'];
    if (sessionHeader) {
      this.sessionIds.set(server.id, sessionHeader);
    }

    if (!res.ok) {
      throw new Error(
        res.networkError ||
          `MCP server "${server.name}" returned HTTP ${res.status} ${res.statusText}: ${res.body.slice(0, 200)}`
      );
    }

    if (isNotification || !res.body.trim()) {
      return {};
    }

    const parsed = parseMcpBody(res.body, res.headers['content-type']);
    if (parsed.error) {
      throw new Error(`MCP error (${parsed.error.code}): ${parsed.error.message}`);
    }
    return parsed.result;
  }

  async initializeAndListTools(server: McpServerConfig): Promise<McpToolSchema[]> {
    await this.rpc(server, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      clientInfo: { name: 'ElastiDB', version: '1.0.0' },
    });

    // Send initialized notification (ignore errors if server doesn't require it)
    await this.rpc(server, 'notifications/initialized', {}, true).catch(() => undefined);

    const result = (await this.rpc(server, 'tools/list', {})) as {
      tools?: Array<{
        name: string;
        description?: string;
        inputSchema?: Record<string, unknown>;
        annotations?: McpToolSchema['annotations'];
      }>;
    };

    const rawTools = result?.tools || [];
    return rawTools.map((t) => {
      const check = classifyMcpToolReadOnly(t);
      return {
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema || { type: 'object', properties: {} },
        annotations: t.annotations,
        readOnlyAllowed: check.readOnlyAllowed,
        blockReason: check.blockReason,
      };
    });
  }

  async callReadOnlyTool(
    server: McpServerConfig,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<string> {
    // Re-verify against known tool schema & ReadOnly Guard before executing
    const registered = server.tools.find((t) => t.name === toolName);
    const guard = registered
      ? classifyMcpToolReadOnly(registered)
      : classifyMcpToolReadOnly({ name: toolName });

    if (!guard.readOnlyAllowed) {
      throw new Error(
        guard.blockReason ||
          `MCP tool "${toolName}" is blocked in read-only chat mode.`
      );
    }

    if (!this.sessionIds.has(server.id)) {
      await this.rpc(server, 'initialize', {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        clientInfo: { name: 'ElastiDB', version: '1.0.0' },
      }).catch(() => undefined);
    }

    const result = (await this.rpc(server, 'tools/call', {
      name: toolName,
      arguments: args,
    })) as {
      content?: Array<{ type: string; text?: string; [key: string]: unknown }>;
      isError?: boolean;
    };

    if (result?.isError) {
      const msg = (result.content || [])
        .map((c) => c.text || JSON.stringify(c))
        .join('\n');
      throw new Error(`MCP tool error: ${msg}`);
    }

    if (Array.isArray(result?.content)) {
      return result.content
        .map((c) => (c.type === 'text' && typeof c.text === 'string' ? c.text : JSON.stringify(c)))
        .join('\n');
    }

    return JSON.stringify(result, null, 2);
  }
}

export const mcpClient = new McpClient();
