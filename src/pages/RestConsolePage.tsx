import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  Copy,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { RestTab } from '../types';
import {
  formatBytes,
  formatDurationMs,
  formatJsonSafe,
  generateCurlSnippet,
  generateFetchSnippet,
} from '../utils/format';
import { JsonViewer } from '../components/JsonViewer';

const COMMON_PATHS = [
  '/_cluster/health',
  '/_cluster/stats',
  '/_cluster/settings?include_defaults=true',
  '/_cat/indices?v',
  '/_cat/nodes?v',
  '/_cat/shards?v',
  '/_cat/aliases?v',
  '/_nodes/stats',
  '/_search',
  '/_tasks?detailed=true',
  '/_index_template',
  '/_snapshot/_all',
];

export const RestConsolePage: React.FC = () => {
  const {
    esClient,
    activeCluster,
    restTabs,
    activeRestTabId,
    setActiveRestTabId,
    updateRestTab,
    addRestTab,
    closeRestTab,
    savedQueries,
    saveQuery,
    deleteSavedQuery,
    restHistory,
    addRestHistory,
  } = useApp();

  const [sidebarTab, setSidebarTab] = useState<'library' | 'history'>('library');
  const [indexPaths, setIndexPaths] = useState<string[]>([]);
  const [saveName, setSaveName] = useState('');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [copiedMode, setCopiedMode] = useState<string | null>(null);

  const activeTab = restTabs.find((t) => t.id === activeRestTabId) || restTabs[0];

  useEffect(() => {
    if (!esClient) return;
    esClient
      .listIndices()
      .then((list) => {
        const paths = list.flatMap((i) => [
          `/${i.index}/_search`,
          `/${i.index}/_mapping`,
          `/${i.index}/_settings`,
          `/${i.index}/_count`,
        ]);
        setIndexPaths(paths);
      })
      .catch(() => undefined);
  }, [esClient]);

  const executeTab = async () => {
    if (!esClient || !activeTab) return;
    if (
      activeCluster?.readOnlyCluster &&
      ['PUT', 'DELETE'].includes(activeTab.method)
    ) {
      updateRestTab(activeTab.id, {
        responseError: 'Cluster is marked Read-Only in Cluster Settings.',
      });
      return;
    }

    updateRestTab(activeTab.id, { loading: true, responseError: undefined });
    try {
      const res = await esClient.requestRaw(
        activeTab.method,
        activeTab.path,
        activeTab.body
      );
      updateRestTab(activeTab.id, {
        loading: false,
        responseStatus: res.status,
        responseBody: res.body,
        responseDurationMs: res.durationMs,
        responseSizeBytes: new Blob([res.body]).size,
        responseError: res.networkError,
      });
      await addRestHistory({
        method: activeTab.method,
        path: activeTab.path,
        body: activeTab.body,
        status: res.status,
        durationMs: res.durationMs,
      });
    } catch (err: unknown) {
      updateRestTab(activeTab.id, {
        loading: false,
        responseError: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleSaveQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab || !saveName.trim()) return;
    await saveQuery({
      name: saveName.trim(),
      method: activeTab.method,
      path: activeTab.path,
      body: activeTab.body,
      tags: ['custom'],
    });
    setSaveName('');
    setSaveModalOpen(false);
  };

  const copySnippet = async (kind: 'curl' | 'fetch') => {
    if (!activeTab) return;
    const text =
      kind === 'curl'
        ? generateCurlSnippet(activeCluster, activeTab.method, activeTab.path, activeTab.body)
        : generateFetchSnippet(activeCluster, activeTab.method, activeTab.path, activeTab.body);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(kind);
      setTimeout(() => setCopiedMode(null), 1500);
    } catch {
      // ignore
    }
  };

  const allSuggestions = [...COMMON_PATHS, ...indexPaths];

  return (
    <div className="h-full flex flex-col lg:flex-row gap-4">
      {/* Main Console */}
      <div className="flex-1 flex flex-col gap-3 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              REST API Console
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Press <kbd className="px-1 rounded bg-slate-200 dark:bg-slate-800">Ctrl+Enter</kbd> to
              execute
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void copySnippet('curl')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {copiedMode === 'curl' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Copy cURL
            </button>
            <button
              type="button"
              onClick={() => void copySnippet('fetch')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {copiedMode === 'fetch' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Copy Fetch
            </button>
          </div>
        </div>

        {/* Tab Strip */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {restTabs.map((tab) => (
            <div
              key={tab.id}
              className={`group flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs cursor-pointer shrink-0 ${
                tab.id === activeTab?.id
                  ? 'border-cyan-500 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 font-semibold'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400'
              }`}
              onClick={() => setActiveRestTabId(tab.id)}
            >
              <span className="font-mono text-[10px]">{tab.method}</span>
              <span className="max-w-[140px] truncate">{tab.title}</span>
              {restTabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeRestTab(tab.id);
                  }}
                  className="opacity-60 hover:opacity-100"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() => addRestTab()}
            className="p-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 hover:text-cyan-500"
            title="New Tab"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {activeTab && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            {/* Request Line */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="HTTP Method"
                value={activeTab.method}
                onChange={(e) =>
                  updateRestTab(activeTab.id, {
                    method: e.target.value as RestTab['method'],
                  })
                }
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono font-bold"
              >
                {(['GET', 'POST', 'PUT', 'DELETE', 'HEAD'] as const).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <input
                list="es-path-suggestions"
                aria-label="Request Path"
                value={activeTab.path}
                onChange={(e) =>
                  updateRestTab(activeTab.id, {
                    path: e.target.value,
                    title: e.target.value || 'Request',
                  })
                }
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void executeTab();
                  }
                }}
                placeholder="/_search"
                className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono outline-none focus:border-cyan-500"
              />
              <datalist id="es-path-suggestions">
                {allSuggestions.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>

              <button
                type="button"
                onClick={() => setSaveModalOpen(true)}
                title="Save to Query Library"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Bookmark className="w-3.5 h-3.5" />
                Save
              </button>

              <button
                type="button"
                onClick={() => void executeTab()}
                disabled={activeTab.loading || !esClient}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white px-4 py-2 text-xs font-semibold"
              >
                <Play className="w-3.5 h-3.5" />
                {activeTab.loading ? 'Running...' : 'Send'}
              </button>
            </div>

            {/* Body */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Request Body (JSON)</span>
                <button
                  type="button"
                  onClick={() =>
                    updateRestTab(activeTab.id, {
                      body: formatJsonSafe(activeTab.body),
                    })
                  }
                  className="inline-flex items-center gap-1 text-cyan-600 dark:text-cyan-400 hover:underline"
                >
                  <Sparkles className="w-3 h-3" /> Format JSON
                </button>
              </div>
              <textarea
                rows={7}
                aria-label="Request Body"
                value={activeTab.body}
                onChange={(e) => updateRestTab(activeTab.id, { body: e.target.value })}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void executeTab();
                  }
                }}
                placeholder='{"query": {"match_all": {}}}'
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono outline-none focus:border-cyan-500"
              />
            </div>

            {/* Response */}
            {(activeTab.responseStatus !== undefined || activeTab.responseError) && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {activeTab.responseStatus !== undefined && (
                    <span
                      data-testid="rest-response-status"
                      className={`rounded-full px-2.5 py-0.5 font-mono font-bold ${
                        activeTab.responseStatus >= 200 && activeTab.responseStatus < 300
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      HTTP {activeTab.responseStatus}
                    </span>
                  )}
                  {activeTab.responseDurationMs !== undefined && (
                    <span className="text-slate-500">
                      {formatDurationMs(activeTab.responseDurationMs)}
                    </span>
                  )}
                  {activeTab.responseSizeBytes !== undefined && (
                    <span className="text-slate-500">
                      {formatBytes(activeTab.responseSizeBytes)}
                    </span>
                  )}
                </div>

                {activeTab.responseError && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
                    {activeTab.responseError}
                  </div>
                )}

                {activeTab.responseBody !== undefined && (
                  <JsonViewer data={activeTab.responseBody} maxHeight="360px" />
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Query Library & History Sidebar */}
      <div className="w-full lg:w-72 shrink-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden">
        <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 text-xs font-medium">
          <button
            type="button"
            onClick={() => setSidebarTab('library')}
            className={`py-2.5 flex items-center justify-center gap-1.5 ${
              sidebarTab === 'library'
                ? 'border-b-2 border-cyan-500 text-cyan-600 dark:text-cyan-400'
                : 'text-slate-500'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            Library ({savedQueries.length})
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('history')}
            className={`py-2.5 flex items-center justify-center gap-1.5 ${
              sidebarTab === 'history'
                ? 'border-b-2 border-cyan-500 text-cyan-600 dark:text-cyan-400'
                : 'text-slate-500'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            History ({restHistory.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5 max-h-[540px]">
          {sidebarTab === 'library'
            ? savedQueries.map((sq) => (
                <div
                  key={sq.id}
                  onClick={() => {
                    if (activeTab) {
                      updateRestTab(activeTab.id, {
                        title: sq.name,
                        method: sq.method as RestTab['method'],
                        path: sq.path,
                        body: sq.body,
                      });
                    }
                  }}
                  className="group rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 hover:border-cyan-500/50 cursor-pointer text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {sq.name}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteSavedQuery(sq.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-rose-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="font-mono text-[10px] text-slate-500 truncate">
                    <span className="text-cyan-500 font-bold">{sq.method}</span> {sq.path}
                  </div>
                </div>
              ))
            : restHistory.map((h) => (
                <div
                  key={h.id}
                  onClick={() => {
                    if (activeTab) {
                      updateRestTab(activeTab.id, {
                        title: h.path,
                        method: h.method as RestTab['method'],
                        path: h.path,
                        body: h.body,
                      });
                    }
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 hover:border-cyan-500/50 cursor-pointer text-xs space-y-1"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-mono font-bold text-cyan-500">{h.method}</span>
                    <span className="text-slate-400">
                      HTTP {h.status} · {h.durationMs}ms
                    </span>
                  </div>
                  <div className="font-mono text-[11px] truncate text-slate-700 dark:text-slate-300">
                    {h.path}
                  </div>
                </div>
              ))}
        </div>
      </div>

      {/* Save Query Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveQuery}
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xl"
          >
            <h2 className="text-sm font-semibold">Save to Query Library</h2>
            <input
              required
              autoFocus
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="e.g. Error logs last 24h"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-cyan-600 text-white text-xs font-semibold"
              >
                Save Query
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
