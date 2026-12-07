import React, { useEffect, useState } from 'react';
import { RefreshCw, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { RunningTask } from '../types';
import { formatDurationMs } from '../utils/format';

export const TasksPage: React.FC = () => {
  const { esClient, activeCluster } = useApp();
  const [tasks, setTasks] = useState<RunningTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = async () => {
    if (!esClient) return;
    setLoading(true);
    setError(null);
    try {
      const list = await esClient.listTasks();
      setTasks(list);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTasks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCluster?.id]);

  const handleCancel = async (taskId: string) => {
    if (!esClient) return;
    if (!window.confirm(`Cancel task ${taskId}?`)) return;
    try {
      await esClient.cancelTask(taskId);
      await loadTasks();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Running Tasks</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live cluster task monitor with duration and cancellation support
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTasks()}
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

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Task ID</th>
                <th className="px-4 py-2.5 font-medium">Node</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Duration</th>
                <th className="px-4 py-2.5 font-medium">Description</th>
                <th className="px-4 py-2.5 font-medium text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {tasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No active tasks running.
                  </td>
                </tr>
              ) : (
                tasks.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{t.id}</td>
                    <td className="px-4 py-2.5">{t.node}</td>
                    <td className="px-4 py-2.5 font-mono">{t.action}</td>
                    <td className="px-4 py-2.5">
                      {formatDurationMs(t.running_time_in_nanos / 1_000_000)}
                    </td>
                    <td className="px-4 py-2.5 max-w-xs truncate">{t.description || '-'}</td>
                    <td className="px-4 py-2.5 text-right">
                      {t.cancellable && !activeCluster?.readOnlyCluster && (
                        <button
                          type="button"
                          onClick={() => void handleCancel(t.id)}
                          className="inline-flex items-center gap-1 text-rose-500 hover:underline"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel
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
    </div>
  );
};
