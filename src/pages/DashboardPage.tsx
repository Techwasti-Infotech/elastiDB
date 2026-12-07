import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Bot,
  Database,
  HardDrive,
  Layers,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CatIndex } from '../types';
import { formatBytes, formatNumber } from '../utils/format';

export const DashboardPage: React.FC = () => {
  const {
    activeCluster,
    esClient,
    clusterHealth,
    clusterInfo,
    connectionError,
    connectionHint,
    refreshClusterStatus,
    setActivePage,
    setSelectedIndexForDocs,
    askCopilotWithPrompt,
  } = useApp();

  const [indices, setIndices] = useState<CatIndex[]>([]);
  const [loading, setLoading] = useState(false);

  const loadDashboard = async () => {
    if (!esClient) return;
    setLoading(true);
    try {
      await refreshClusterStatus();
      const idx = await esClient.listIndices();
      setIndices(idx);
    } catch {
      // handled in connectionError
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCluster?.id]);

  if (!activeCluster) {
    return (
      <div className="max-w-2xl mx-auto mt-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-5 shadow-sm">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-500">
          <Database className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Welcome to ElastiDB Studio
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Connect to an Elasticsearch (v1–v9) or OpenSearch (v1–v3) cluster to inspect indices,
            browse shards, run queries, and chat with our read-only AI Copilot.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('settings')}
          className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold px-5 py-2.5 text-sm shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Add Your First Cluster
        </button>
      </div>
    );
  }

  const totalDocs = indices.reduce((sum, i) => sum + Number(i['docs.count'] || 0), 0);
  const totalBytes = indices.reduce((sum, i) => sum + Number(i['store.size'] || 0), 0);
  const topIndices = [...indices]
    .sort((a, b) => Number(b['store.size'] || 0) - Number(a['store.size'] || 0))
    .slice(0, 8);

  const statusColor =
    clusterHealth?.status === 'green'
      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
      : clusterHealth?.status === 'yellow'
      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
      : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30';

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Cluster Dashboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {clusterInfo?.cluster_name || activeCluster.name} ·{' '}
            {clusterInfo?.version?.number ? `v${clusterInfo.version.number}` : activeCluster.url}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              askCopilotWithPrompt(
                'Analyze the current cluster health, unassigned shards, and largest indices.'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-600 dark:text-cyan-300"
          >
            <Bot className="w-3.5 h-3.5" />
            Diagnose with AI
          </button>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {connectionError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-rose-700 dark:text-rose-300">{connectionError}</div>
            {connectionHint && (
              <div className="text-rose-600/90 dark:text-rose-300/80">{connectionHint}</div>
            )}
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Cluster Health</span>
            <Activity className="w-4 h-4 text-cyan-500" />
          </div>
          <div className="flex items-center gap-2">
            <span
              data-testid="cluster-health-badge"
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase ${statusColor}`}
            >
              {clusterHealth?.status || 'unknown'}
            </span>
            <span className="text-xs text-slate-500">
              {clusterHealth?.active_shards_percent_as_number?.toFixed(1) ?? '0'}% shards active
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Nodes &amp; Shards</span>
            <Server className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            {clusterHealth?.number_of_nodes ?? 0}{' '}
            <span className="text-xs font-normal text-slate-500">
              nodes · {clusterHealth?.active_shards ?? 0} active /{' '}
              <span
                className={
                  (clusterHealth?.unassigned_shards ?? 0) > 0
                    ? 'text-amber-500 font-semibold'
                    : ''
                }
              >
                {clusterHealth?.unassigned_shards ?? 0} unassigned
              </span>
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Indices &amp; Documents</span>
            <Layers className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            {indices.length}{' '}
            <span className="text-xs font-normal text-slate-500">
              indices · {formatNumber(totalDocs)} docs
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Store Size</span>
            <HardDrive className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            {formatBytes(totalBytes)}
            <span className="ml-2 text-xs font-normal text-slate-500">
              {clusterHealth?.number_of_pending_tasks ?? 0} pending tasks
            </span>
          </div>
        </div>
      </div>

      {/* Top Indices Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Top Indices by Storage
          </h2>
          <button
            type="button"
            onClick={() => setActivePage('indices')}
            className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
          >
            View all indices →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Health</th>
                <th className="px-4 py-2.5 font-medium">Index</th>
                <th className="px-4 py-2.5 font-medium">Shards (P/R)</th>
                <th className="px-4 py-2.5 font-medium">Docs</th>
                <th className="px-4 py-2.5 font-medium">Size</th>
                <th className="px-4 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {topIndices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No indices found on this cluster.
                  </td>
                </tr>
              ) : (
                topIndices.map((idx) => (
                  <tr key={idx.index} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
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
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {idx.pri} / {idx.rep}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {formatNumber(idx['docs.count'])}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {formatBytes(idx['store.size'])}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIndexForDocs(idx.index);
                          setActivePage('documents');
                        }}
                        className="text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
                      >
                        Browse Docs
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cluster Metadata */}
      {clusterInfo && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>
              Engine: <strong className="text-slate-900 dark:text-slate-200">{clusterInfo.version?.distribution || 'elasticsearch'}</strong>{' '}
              {clusterInfo.version?.number} · Lucene {clusterInfo.version?.lucene_version || 'N/A'}
            </span>
          </div>
          <span className="font-mono text-[11px]">UUID: {clusterInfo.cluster_uuid}</span>
        </div>
      )}
    </div>
  );
};
