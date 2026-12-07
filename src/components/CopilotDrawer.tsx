import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Lock,
  Plug,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const STARTER_PROMPTS = [
  'Summarize cluster health and check for unassigned shards',
  'List all indices and their document counts',
  'Suggest a query to delete documents older than 30 days (read-only suggestion)',
  'Help me write an aggregation query for the largest index',
];

export const CopilotDrawer: React.FC = () => {
  const {
    copilotOpen,
    setCopilotOpen,
    chatMessages,
    chatLoading,
    sendChatMessage,
    clearChat,
    activeCluster,
    activeLlmProvider,
    llmProviders,
    setActiveLlmProviderId,
    mcpServers,
    openInRestConsole,
    setActivePage,
  } = useApp();

  const [input, setInput] = useState('');
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatLoading]);

  if (!copilotOpen) return null;

  const activeMcpToolCount = mcpServers
    .filter((s) => s.enabled)
    .reduce((acc, s) => acc + s.tools.filter((t) => t.readOnlyAllowed).length, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || chatLoading) return;
    const text = input;
    setInput('');
    await sendChatMessage(text);
  };

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <aside
      data-testid="copilot-drawer"
      className="w-full sm:w-[440px] lg:w-[480px] shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full shadow-2xl z-30"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-950/60">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-500">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ElastiDB AI Copilot
              </h2>
              <span
                title="Write, update, delete, and mutating cluster actions are strictly blocked in chat."
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400"
              >
                <Lock className="w-2.5 h-2.5" />
                Read-Only
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
              {activeCluster ? `Cluster: ${activeCluster.name}` : 'No cluster selected'}
              {activeMcpToolCount > 0 ? ` · ${activeMcpToolCount} MCP tools` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={clearChat}
            title="Clear conversation"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setActivePage('settings');
            }}
            title="Configure LLM & MCP"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setCopilotOpen(false)}
            aria-label="Close Copilot"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Active Provider Bar */}
      <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs bg-slate-50/40 dark:bg-slate-900">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Sparkles className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
          {llmProviders.filter((p) => p.enabled).length > 0 ? (
            <select
              aria-label="Select LLM Provider"
              value={activeLlmProvider?.id || ''}
              onChange={(e) => void setActiveLlmProviderId(e.target.value)}
              className="w-full truncate rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-slate-800 dark:text-slate-200 outline-none"
            >
              {llmProviders
                .filter((p) => p.enabled)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.model})
                  </option>
                ))}
            </select>
          ) : (
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="text-amber-600 dark:text-amber-400 hover:underline font-medium truncate"
            >
              + Configure LLM Provider (OpenAI, Gemini, Claude, Ollama)
            </button>
          )}
        </div>
        {activeMcpToolCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/10 border border-violet-500/30 px-2 py-0.5 text-[10px] font-medium text-violet-600 dark:text-violet-300 shrink-0">
            <Plug className="w-3 h-3" />
            MCP Active
          </span>
        )}
      </div>

      {/* Read-only Safety Notice */}
      <div className="px-4 py-2 bg-cyan-500/5 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-2">
        <ShieldAlert className="w-3.5 h-3.5 text-cyan-500 shrink-0 mt-0.5" />
        <span>
          <strong>Grounded &amp; Read-Only:</strong> Copilot inspects live mappings &amp; cluster stats
          before answering. Write requests are never executed here — instead, you receive
          reviewable query suggestions for the REST Console.
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {chatMessages.length === 0 && (
          <div className="space-y-4 py-4">
            <div className="text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Ask anything about your Elasticsearch cluster
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Inspect mappings, diagnose unassigned shards, build search queries, or get safe
                write query suggestions.
              </p>
            </div>
            <div className="space-y-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendChatMessage(prompt)}
                  className="w-full text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-cyan-500/50 hover:bg-cyan-500/5 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {chatMessages.map((msg) => (
          <div
            key={msg.id}
            data-testid={`chat-message-${msg.role}`}
            className={`flex flex-col gap-2 ${
              msg.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                msg.role === 'user'
                  ? 'bg-cyan-600 text-white'
                  : msg.error
                  ? 'bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-200'
                  : 'bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700/70'
              }`}
            >
              {msg.content}
            </div>

            {/* Grounded Tool Calls Trace */}
            {msg.toolTraces && msg.toolTraces.length > 0 && (
              <div className="w-[92%] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedTraces((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                  }
                  className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
                >
                  <span className="flex items-center gap-1.5">
                    {expandedTraces[msg.id] ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    Verified Tool Calls ({msg.toolTraces.length})
                  </span>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                    Read-Only Grounded
                  </span>
                </button>
                {expandedTraces[msg.id] && (
                  <div className="border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
                    {msg.toolTraces.map((trace) => (
                      <div key={trace.id} className="p-2.5 text-[11px] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                            {trace.source === 'mcp' ? `[MCP:${trace.serverName}] ` : ''}
                            {trace.toolName}
                          </span>
                          <span className="text-[10px] text-slate-400">{trace.durationMs}ms</span>
                        </div>
                        {trace.blocked && (
                          <div className="rounded bg-amber-500/15 border border-amber-500/30 px-2 py-1 text-amber-600 dark:text-amber-300 font-medium">
                            Blocked: {trace.blockReason}
                          </div>
                        )}
                        <pre className="text-[10px] font-mono text-slate-500 dark:text-slate-400 overflow-x-auto whitespace-pre-wrap">
                          {trace.resultSummary}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Write Query Suggestion Cards */}
            {msg.writeSuggestions?.map((ws) => (
              <div
                key={ws.id}
                data-testid="write-suggestion-card"
                className="w-[95%] rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Write Suggestion (Not Executed): {ws.title}
                  </span>
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-700 dark:text-amber-300">
                    {ws.method}
                  </span>
                </div>
                <p className="text-[11px] text-slate-700 dark:text-slate-300">{ws.explanation}</p>
                <div className="rounded-lg bg-slate-950 text-slate-100 p-2.5 text-[11px] font-mono overflow-x-auto">
                  <div className="text-amber-400 font-semibold">
                    {ws.method} {ws.path}
                  </div>
                  {ws.body && <pre className="mt-1 text-slate-200 whitespace-pre-wrap">{ws.body}</pre>}
                </div>
                <p className="text-[10px] text-amber-700/90 dark:text-amber-400/90">
                  Caution: {ws.warning}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openInRestConsole(ws.method, ws.path, ws.body || '', ws.title)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold px-2.5 py-1 text-[11px]"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Open in REST Console
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(ws.id, `${ws.method} ${ws.path}\n${ws.body || ''}`.trim())
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {copiedId === ws.id ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Copy
                  </button>
                </div>
              </div>
            ))}

            {/* Read-Only Query Cards */}
            {msg.readSuggestions?.map((rq, idx) => (
              <div
                key={`${msg.id}-rq-${idx}`}
                className="w-[95%] rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                    {rq.title}
                  </span>
                  <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-mono font-bold text-cyan-700 dark:text-cyan-300">
                    {rq.method}
                  </span>
                </div>
                <div className="rounded-lg bg-slate-950 text-slate-100 p-2 text-[11px] font-mono overflow-x-auto">
                  <div className="text-cyan-400">
                    {rq.method} {rq.path}
                  </div>
                  {rq.body && <pre className="mt-1 whitespace-pre-wrap">{rq.body}</pre>}
                </div>
                <button
                  type="button"
                  onClick={() => openInRestConsole(rq.method, rq.path, rq.body || '', rq.title)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium px-2.5 py-1 text-[11px]"
                >
                  <ExternalLink className="w-3 h-3" />
                  Open in REST Console
                </button>
              </div>
            ))}
          </div>
        ))}

        {chatLoading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-block w-2 h-2 rounded-full bg-cyan-500 animate-ping" />
            Inspecting cluster &amp; reasoning (read-only)...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            placeholder="Ask about indices, shards, queries, or request a write suggestion..."
            className="flex-1 resize-none rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-cyan-500 outline-none"
          />
          <button
            type="submit"
            disabled={chatLoading || !input.trim()}
            aria-label="Send message"
            className="h-9 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white flex items-center justify-center transition"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </form>
    </aside>
  );
};
