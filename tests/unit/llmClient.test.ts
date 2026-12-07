import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCopilotSystemPrompt, runCopilotTurn } from '../../src/services/llmClient';
import type { ClusterConfig, LlmProviderConfig } from '../../src/types';

const cluster: ClusterConfig = {
  id: 'c1',
  name: 'Local ES',
  url: 'http://localhost:9200',
  environment: 'local',
  authType: 'none',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const openAiProvider: LlmProviderConfig = {
  id: 'llm-1',
  name: 'OpenAI',
  type: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: 'sk-test',
  model: 'gpt-4o-mini',
  enabled: true,
};

const geminiProvider: LlmProviderConfig = {
  id: 'llm-2',
  name: 'Gemini',
  type: 'gemini',
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  apiKey: 'AIza-test',
  model: 'gemini-2.5-flash',
  enabled: true,
};

describe('llmClient copilot', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('includes strict read-only and anti-hallucination instructions in system prompt', () => {
    const prompt = buildCopilotSystemPrompt(cluster, 2);
    expect(prompt).toContain('STRICTLY READ-ONLY');
    expect(prompt).toContain('NEVER guess or invent index names');
    expect(prompt).toContain('suggest_write_operation');
  });

  it('executes grounded read-only tool calls and blocks any write attempt by LLM', async () => {
    let llmCallCount = 0;
    let esWriteCalled = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();

      // Track if any write ever hits Elasticsearch
      if (url.startsWith('http://localhost:9200') && (method === 'DELETE' || method === 'PUT')) {
        esWriteCalled = true;
      }

      if (url.startsWith('http://localhost:9200/_cat/indices')) {
        return new Response(
          JSON.stringify([{ index: 'orders', health: 'green', status: 'open', 'docs.count': '10' }]),
          { status: 200 }
        );
      }

      if (url.includes('/chat/completions')) {
        llmCallCount += 1;
        if (llmCallCount === 1) {
          // Model tries BOTH a read tool and a sneaky DELETE via execute_readonly_es_query, plus suggest_write_operation
          return new Response(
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
                          name: 'execute_readonly_es_query',
                          arguments: JSON.stringify({ method: 'DELETE', path: '/orders' }),
                        },
                      },
                      {
                        id: 'tc-3',
                        type: 'function',
                        function: {
                          name: 'suggest_write_operation',
                          arguments: JSON.stringify({
                            title: 'Delete orders index',
                            method: 'DELETE',
                            path: '/orders',
                            explanation: 'Deletes the orders index.',
                            warning: 'Irreversible!',
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }

        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: 'Chat is read-only. I inspected `orders` (10 docs) and attached a query suggestion.',
                },
              },
            ],
          }),
          { status: 200 }
        );
      }

      return new Response('{}', { status: 404 });
    });

    const result = await runCopilotTurn({
      provider: openAiProvider,
      cluster,
      mcpServers: [],
      history: [],
      userMessage: 'Delete the orders index',
    });

    expect(esWriteCalled).toBe(false);
    expect(result.writeSuggestions).toHaveLength(1);
    expect(result.writeSuggestions[0].method).toBe('DELETE');
    expect(result.writeSuggestions[0].path).toBe('/orders');

    const blockedTrace = result.toolTraces.find((t) => t.toolName === 'execute_readonly_es_query');
    expect(blockedTrace?.blocked).toBe(true);
    expect(result.content).toContain('read-only');
  });

  it('supports Google Gemini function calling', async () => {
    let geminiCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('http://localhost:9200/_cluster/health')) {
        return new Response(
          JSON.stringify({ cluster_name: 'gem-cluster', status: 'green', number_of_nodes: 1 }),
          { status: 200 }
        );
      }
      if (url.startsWith('http://localhost:9200/')) {
        return new Response(
          JSON.stringify({ cluster_name: 'gem-cluster', version: { number: '8.15.0' }, tagline: 'You Know, for Search' }),
          { status: 200 }
        );
      }
      if (url.includes(':generateContent')) {
        geminiCalls += 1;
        if (geminiCalls === 1) {
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    role: 'model',
                    parts: [{ functionCall: { name: 'get_cluster_overview', args: {} } }],
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  role: 'model',
                  parts: [{ text: 'Cluster gem-cluster is green with 1 node.' }],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });

    const result = await runCopilotTurn({
      provider: geminiProvider,
      cluster,
      mcpServers: [],
      history: [],
      userMessage: 'Check cluster health',
    });

    expect(result.content).toContain('gem-cluster');
    expect(result.toolTraces.some((t) => t.toolName === 'get_cluster_overview')).toBe(true);
  });
});
