import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Cpu, HardDrive, RefreshCw, Server } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CatShard, NodeSummary } from '../types';
import { formatBytes, formatNumber } from '../utils/format';
import { JsonViewer } from '../components/JsonViewer';
import { smartMatch } from '../services/esClient';

export const NodesShardsPage: React.FC = () => {
  const { esClient, activeCluster } = useApp();
  const [nodes, setNodes] = useState<NodeSummary[]>([]);
  const [shards, setShards] = useState<CatShard[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [explainData, setExplainData] = useState<unknown | null>(null);
  const [explainTitle, setExplainTitle] = useState('');

  const load = async () => {
    if (!esClient) return;
    setLoading(true);
    setError(null);
    try {
      const [n, s] = await Promise.all([esClient.listNodes(), esClient.listShards()]);
      setNodes(n);
      setShards(s);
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

  const indexNames = useMemo(() => {
    const unique = Array.from(new Set(shards.map((s) => s.index))).sort();
    return unique.filter((name) => smartMatch(name, filter));
  }, [shards, filter]);

  const nodeNames = useMemo(() => {
    const names = nodes.map((n) => n.name);
    for (const s of shards) {
      if (s.node && !names.includes(s.node)) {
        names.push(s.node);
      }
    }
    return names;
  }, [nodes, shards]);

  const handleExplain = async (shard: CatShard) => {
    if (!esClient) return;
    setExplainTitle(`${shard.index} [${shard.shard}] (${shard.prirep === 'p' ? 'Primary' : 'Replica'})`);
    try {
      const res = await esClient.explainShardAllocation(
        shard.index,
        Number(shard.shard),
        shard.prirep === 'p'
      );
      setExplainData(res);
    } catch (err: unknown) {
      setExplainData({ error: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Nodes &amp; Shard Allocation Matrix
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inspect node utilization and click any shard badge to view allocation explanation
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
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

      {/* Nodes Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {nodes.map((n) => (
          <div
            key={n.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-cyan-500" />
                <div>
                  <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                    {n.name}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {n.ip || n.host || n.id} · v{n.version || '?'}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 justify-end">
                {(n.roles || []).slice(0, 4).map((r) => (
                  <span
                    key={r}
                    className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-300"
                  >
                    {r}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-0.5">
                  <span className="flex items-center gap-1">
                    <Cpu className="w-3 h-3" /> CPU
                  </span>
                  <span>{n.cpuPercent ?? 0}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-cyan-500 rounded-full"
                    style={{ width: `${Math.min(100, n.cpuPercent ?? 0)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-0.5">
                  <span>JVM Heap</span>
                  <span>
                    {n.heapPercent ?? 0}% ({formatBytes(n.heapUsedBytes)} /{' '}
                    {formatBytes(n.heapMaxBytes)})
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      (n.heapPercent ?? 0) > 85 ? 'bg-rose-500' : 'bg-indigo-500'
                    }`}
                    style={{ width: `${Math.min(100, n.heapPercent ?? 0)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-0.5">
                  <span className="flex items-center gap-1">
                    <HardDrive className="w-3 h-3" /> Disk
                  </span>
                  <span>
                    {n.diskPercent ?? 0}% ({formatBytes(n.diskUsedBytes)} /{' '}
                    {formatBytes(n.diskTotalBytes)})
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      (n.diskPercent ?? 0) > 85 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, n.diskPercent ?? 0)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-1 border-t border-slate-200 dark:border-slate-800 flex justify-between text-[11px] text-slate-500">
              <span>Docs: {formatNumber(n.docsCount)}</span>
              <span>Searches: {formatNumber(n.searchTotal)}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Visual Shard Allocation Matrix */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Shard Allocation Matrix
            </h2>
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Primary (P)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-cyan-500" /> Replica (R)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded bg-amber-500" /> Unassigned
              </span>
            </div>
          </div>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Smart filter indices (e.g. 'logs 26')..."
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs outline-none focus:border-cyan-500"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Index</th>
                {nodeNames.map((nn) => (
                  <th key={nn} className="px-3 py-2.5 font-medium font-mono">
                    {nn}
                  </th>
                ))}
                <th className="px-3 py-2.5 font-medium text-amber-500">Unassigned</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {indexNames.length === 0 ? (
                <tr>
                  <td colSpan={nodeNames.length + 2} className="px-4 py-6 text-center text-slate-500">
                    No shards match the current filter.
                  </td>
                </tr>
              ) : (
                indexNames.map((idx) => {
                  const idxShards = shards.filter((s) => s.index === idx);
                  const unassigned = idxShards.filter((s) => s.state === 'UNASSIGNED' || !s.node);
                  return (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                        {idx}
                      </td>
                      {nodeNames.map((nn) => {
                        const cellShards = idxShards.filter((s) => s.node === nn);
                        return (
                          <td key={nn} className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              {cellShards.map((s, i) => (
                                <button
                                  key={`${s.shard}-${s.prirep}-${i}`}
                                  type="button"
                                  onClick={() => void handleExplain(s)}
                                  title={`${s.state} · ${s.docs || '0'} docs · ${s.store || ''}`}
                                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold border ${
                                    s.prirep === 'p'
                                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                                      : 'bg-cyan-500/15 border-cyan-500/40 text-cyan-600 dark:text-cyan-300'
                                  }`}
                                >
                                  {s.prirep.toUpperCase()}
                                  {s.shard}
                                </button>
                              ))}
                            </div>
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {unassigned.map((s, i) => (
                            <button
                              key={`un-${s.shard}-${s.prirep}-${i}`}
                              type="button"
                              onClick={() => void handleExplain(s)}
                              title={s['unassigned.reason'] || 'Click to explain allocation'}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] font-bold bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-300"
                            >
                              <AlertTriangle className="w-2.5 h-2.5" />
                              {s.prirep.toUpperCase()}
                              {s.shard}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {explainData !== null && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Allocation Explanation: {explainTitle}
            </h3>
            <button
              type="button"
              onClick={() => setExplainData(null)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Close
            </button>
          </div>
          <JsonViewer data={explainData} maxHeight="300px" />
        </div>
      )}
    </div>
  );
};
