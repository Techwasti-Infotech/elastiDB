import React, { useEffect, useState } from 'react';
import { Layers, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CatAlias } from '../types';
import { JsonViewer } from '../components/JsonViewer';

export const TemplatesAliasesPage: React.FC = () => {
  const { esClient, activeCluster } = useApp();
  const [tab, setTab] = useState<'aliases' | 'composable' | 'component' | 'legacy'>('aliases');
  const [aliases, setAliases] = useState<CatAlias[]>([]);
  const [templates, setTemplates] = useState<{
    composable: unknown;
    component: unknown;
    legacy: unknown;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [aliasIndex, setAliasIndex] = useState('');
  const [aliasName, setAliasName] = useState('');

  const load = async () => {
    if (!esClient) return;
    setLoading(true);
    setError(null);
    try {
      const [al, tpl] = await Promise.all([
        esClient.listAliases().catch(() => []),
        esClient.listIndexTemplates(),
      ]);
      setAliases(al);
      setTemplates(tpl);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCluster?.id]);

  const handleAddAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esClient || !aliasIndex.trim() || !aliasName.trim()) return;
    setError(null);
    try {
      await esClient.updateAliases([
        { add: { index: aliasIndex.trim(), alias: aliasName.trim() } },
      ]);
      setAliasIndex('');
      setAliasName('');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRemoveAlias = async (index: string, alias: string) => {
    if (!esClient) return;
    try {
      await esClient.updateAliases([{ remove: { index, alias } }]);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Templates &amp; Aliases
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage index aliases and inspect composable, component, and legacy templates
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        {(
          [
            { id: 'aliases', label: `Aliases (${aliases.length})` },
            { id: 'composable', label: 'Composable Templates' },
            { id: 'component', label: 'Component Templates' },
            { id: 'legacy', label: 'Legacy Templates' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 text-xs font-medium border-b-2 ${
              tab === t.id
                ? 'border-cyan-500 text-cyan-600 dark:text-cyan-400'
                : 'border-transparent text-slate-500'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'aliases' && (
        <div className="space-y-4">
          {!activeCluster?.readOnlyCluster && (
            <form
              onSubmit={handleAddAlias}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3 text-xs"
            >
              <Layers className="w-4 h-4 text-cyan-500" />
              <input
                required
                value={aliasIndex}
                onChange={(e) => setAliasIndex(e.target.value)}
                placeholder="Index name"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono"
              />
              <input
                required
                value={aliasName}
                onChange={(e) => setAliasName(e.target.value)}
                placeholder="Alias name"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white px-3 py-1.5 font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Alias
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Alias</th>
                  <th className="px-4 py-2.5 font-medium">Index</th>
                  <th className="px-4 py-2.5 font-medium">Write Index</th>
                  <th className="px-4 py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {aliases.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      No aliases configured.
                    </td>
                  </tr>
                ) : (
                  aliases.map((a, i) => (
                    <tr key={`${a.alias}-${a.index}-${i}`}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                        {a.alias}
                      </td>
                      <td className="px-4 py-2.5 font-mono">{a.index}</td>
                      <td className="px-4 py-2.5">{a.is_write_index || '-'}</td>
                      <td className="px-4 py-2.5 text-right">
                        {!activeCluster?.readOnlyCluster && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveAlias(a.index, a.alias)}
                            className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab !== 'aliases' && templates && (
        <JsonViewer data={templates[tab]} maxHeight="520px" />
      )}
    </div>
  );
};
