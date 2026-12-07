import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Database,
  Eye,
  FileSearch,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CatIndex } from '../types';
import { smartMatch } from '../services/esClient';
import { formatBytes, formatNumber } from '../utils/format';
import { JsonViewer } from '../components/JsonViewer';

export const IndicesPage: React.FC = () => {
  const {
    esClient,
    activeCluster,
    setSelectedIndexForDocs,
    setActivePage,
    askCopilotWithPrompt,
  } = useApp();

  const [indices, setIndices] = useState<CatIndex[]>([]);
  const [filter, setFilter] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create Index Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newIndexName, setNewIndexName] = useState('');
  const [newIndexShards, setNewIndexShards] = useState('1');
  const [newIndexReplicas, setNewIndexReplicas] = useState('1');
  const [newIndexMappings, setNewIndexMappings] = useState('{\n  "properties": {}\n}');

  // Inspect Drawer
  const [inspectIndex, setInspectIndex] = useState<string | null>(null);
  const [inspectTab, setInspectTab] = useState<'mapping' | 'settings' | 'stats' | 'aliases'>('mapping');
  const [inspectDetails, setInspectDetails] = useState<{
    mapping: Record<string, unknown>;
    settings: Record<string, unknown>;
    stats: Record<string, unknown>;
    aliases: Record<string, unknown>;
  } | null>(null);

  const loadIndices = async () => {
    if (!esClient) return;
    setLoading(true);
    setError(null);
    try {
      const list = await esClient.listIndices();
      setIndices(list);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadIndices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCluster?.id]);

  const filtered = useMemo(() => {
    return indices
      .filter((i) => (showHidden ? true : !i.index.startsWith('.')))
      .filter((i) => smartMatch(`${i.index} ${i.health} ${i.status}`, filter))
      .sort((a, b) => a.index.localeCompare(b.index));
  }, [indices, filter, showHidden]);

  const handleCreateIndex = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esClient || !newIndexName.trim()) return;
    setError(null);
    try {
      const mappings = newIndexMappings.trim() ? JSON.parse(newIndexMappings) : undefined;
      await esClient.createIndex(newIndexName.trim(), {
        settings: {
          number_of_shards: Number(newIndexShards) || 1,
          number_of_replicas: Number(newIndexReplicas) || 1,
        },
        ...(mappings ? { mappings } : {}),
      });
      setCreateOpen(false);
      setNewIndexName('');
      await loadIndices();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleInspect = async (indexName: string) => {
    if (!esClient) return;
    setInspectIndex(indexName);
    setInspectDetails(null);
    try {
      const details = await esClient.getIndexDetails(indexName);
      setInspectDetails(details);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAction = async (
    indexName: string,
    action: 'refresh' | 'flush' | 'open' | 'close' | 'delete'
  ) => {
    if (!esClient) return;
    if (action === 'delete') {
      if (activeCluster?.environment === 'production') {
        const typed = window.prompt(
          `PRODUCTION SAFETY CHECK: Type "${indexName}" to confirm permanent deletion:`
        );
        if (typed !== indexName) return;
      } else if (!window.confirm(`Delete index "${indexName}" permanently?`)) {
        return;
      }
    }
    setError(null);
    try {
      if (action === 'refresh') await esClient.refreshIndex(indexName);
      if (action === 'flush') await esClient.flushIndex(indexName);
      if (action === 'open') await esClient.openIndex(indexName);
      if (action === 'close') await esClient.closeIndex(indexName);
      if (action === 'delete') await esClient.deleteIndex(indexName);
      await loadIndices();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Indices</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Smart search supports space-separated tokens (e.g. &quot;logs 2026&quot;)
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!activeCluster?.readOnlyCluster && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white px-3 py-1.5 text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Index
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadIndices()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Smart filter indices..."
          className="w-full sm:w-80 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs outline-none focus:border-cyan-500"
        />
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={showHidden}
            onChange={(e) => setShowHidden(e.target.checked)}
            className="rounded border-slate-400"
          />
          Show hidden system indices (.kibana, .security, etc.)
        </label>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Health</th>
                <th className="px-4 py-2.5 font-medium">Index Name</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">P / R</th>
                <th className="px-4 py-2.5 font-medium">Docs</th>
                <th className="px-4 py-2.5 font-medium">Store Size</th>
                <th className="px-4 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No matching indices found.
                  </td>
                </tr>
              ) : (
                filtered.map((idx) => (
                  <tr
                    key={idx.index}
                    data-testid={`index-row-${idx.index}`}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block w-2.5 h-2.5 rounded-full ${
                          idx.health === 'green'
                            ? 'bg-emerald-500'
                            : idx.health === 'yellow'
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        }`}
                      />
                    </td>
                    <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {idx.index}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase">
                        {idx.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {idx.pri} / {idx.rep}
                    </td>
                    <td className="px-4 py-2.5">{formatNumber(idx['docs.count'])}</td>
                    <td className="px-4 py-2.5">{formatBytes(idx['store.size'])}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIndexForDocs(idx.index);
                            setActivePage('documents');
                          }}
                          title="Browse Documents"
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-cyan-600 dark:text-cyan-400"
                        >
                          <FileSearch className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleInspect(idx.index)}
                          title="Inspect Mappings & Settings"
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            askCopilotWithPrompt(
                              `Inspect the mapping of index "${idx.index}" and summarize its key fields.`
                            )
                          }
                          title="Ask AI Copilot"
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-indigo-500"
                        >
                          <Bot className="w-3.5 h-3.5" />
                        </button>
                        {!activeCluster?.readOnlyCluster && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void handleAction(
                                  idx.index,
                                  idx.status === 'open' ? 'close' : 'open'
                                )
                              }
                              title={idx.status === 'open' ? 'Close Index' : 'Open Index'}
                              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-amber-500"
                            >
                              {idx.status === 'open' ? (
                                <Lock className="w-3.5 h-3.5" />
                              ) : (
                                <Unlock className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAction(idx.index, 'delete')}
                              title="Delete Index"
                              className="p-1.5 rounded hover:bg-rose-500/10 text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect Modal */}
      {inspectIndex && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-cyan-500" />
                <span className="font-mono font-semibold text-sm">{inspectIndex}</span>
              </div>
              <button
                type="button"
                onClick={() => setInspectIndex(null)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-2">
              {(['mapping', 'settings', 'stats', 'aliases'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setInspectTab(t)}
                  className={`px-3 py-1.5 text-xs font-medium capitalize border-b-2 transition ${
                    inspectTab === t
                      ? 'border-cyan-500 text-cyan-600 dark:text-cyan-400'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="p-5">
              {inspectDetails ? (
                <JsonViewer data={inspectDetails[inspectTab]} maxHeight="420px" />
              ) : (
                <div className="py-12 text-center text-xs text-slate-500">Loading details...</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Index Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleCreateIndex}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Create New Index</h2>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Index Name</label>
                <input
                  required
                  value={newIndexName}
                  onChange={(e) => setNewIndexName(e.target.value)}
                  placeholder="e.g. app-logs-2026"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Primary Shards</label>
                  <input
                    type="number"
                    min="1"
                    value={newIndexShards}
                    onChange={(e) => setNewIndexShards(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Replicas</label>
                  <input
                    type="number"
                    min="0"
                    value={newIndexReplicas}
                    onChange={(e) => setNewIndexReplicas(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Mappings JSON (optional)</label>
                <textarea
                  rows={5}
                  value={newIndexMappings}
                  onChange={(e) => setNewIndexMappings(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
              >
                Create Index
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
