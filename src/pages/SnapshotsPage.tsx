import React, { useEffect, useState } from 'react';
import { Camera, Plus, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { SnapshotItem, SnapshotRepository } from '../types';

export const SnapshotsPage: React.FC = () => {
  const { esClient, activeCluster } = useApp();
  const [repos, setRepos] = useState<SnapshotRepository[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<string>('');
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [newSnapName, setNewSnapName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRepos = async () => {
    if (!esClient) return;
    setLoading(true);
    setError(null);
    try {
      const list = await esClient.listSnapshotRepositories();
      setRepos(list);
      const repoName = selectedRepo || list[0]?.name || '';
      setSelectedRepo(repoName);
      if (repoName) {
        const snaps = await esClient.listSnapshots(repoName);
        setSnapshots(snaps);
      } else {
        setSnapshots([]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRepos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCluster?.id]);

  useEffect(() => {
    if (!esClient || !selectedRepo) return;
    esClient
      .listSnapshots(selectedRepo)
      .then(setSnapshots)
      .catch(() => setSnapshots([]));
  }, [esClient, selectedRepo]);

  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esClient || !selectedRepo || !newSnapName.trim()) return;
    setError(null);
    try {
      await esClient.createSnapshot(selectedRepo, newSnapName.trim());
      setNewSnapName('');
      const snaps = await esClient.listSnapshots(selectedRepo);
      setSnapshots(snaps);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Snapshots &amp; Repositories
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inspect snapshot repositories and trigger cluster backups
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadRepos()}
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Repos List */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h2 className="text-sm font-semibold">Repositories ({repos.length})</h2>
          {repos.length === 0 ? (
            <p className="text-xs text-slate-500">No snapshot repositories registered.</p>
          ) : (
            <div className="space-y-1.5">
              {repos.map((r) => (
                <button
                  key={r.name}
                  type="button"
                  onClick={() => setSelectedRepo(r.name)}
                  className={`w-full text-left rounded-lg border px-3 py-2 text-xs ${
                    selectedRepo === r.name
                      ? 'border-cyan-500 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="font-mono">{r.name}</div>
                  <div className="text-[10px] text-slate-500">Type: {r.type}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Snapshots */}
        <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Camera className="w-4 h-4 text-cyan-500" />
              Snapshots {selectedRepo ? `in "${selectedRepo}"` : ''}
            </h2>
            {selectedRepo && !activeCluster?.readOnlyCluster && (
              <form onSubmit={handleCreateSnapshot} className="flex items-center gap-2 text-xs">
                <input
                  required
                  value={newSnapName}
                  onChange={(e) => setNewSnapName(e.target.value)}
                  placeholder="Snapshot name"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white px-3 py-1.5 font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Take Snapshot
                </button>
              </form>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Snapshot</th>
                  <th className="px-3 py-2 font-medium">State</th>
                  <th className="px-3 py-2 font-medium">Indices</th>
                  <th className="px-3 py-2 font-medium">Start Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {snapshots.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                      No snapshots found.
                    </td>
                  </tr>
                ) : (
                  snapshots.map((s) => (
                    <tr key={s.snapshot}>
                      <td className="px-3 py-2 font-mono font-medium">{s.snapshot}</td>
                      <td className="px-3 py-2">
                        <span className="rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-bold">
                          {s.state}
                        </span>
                      </td>
                      <td className="px-3 py-2">{s.indices?.length ?? 0}</td>
                      <td className="px-3 py-2 text-slate-500">{s.start_time || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
