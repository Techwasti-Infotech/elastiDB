import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  Cpu,
  Database,
  HardDrive,
  LineChart,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CatIndex } from '../types';
import {
  extractClusterMetricSample,
  type ClusterMetricSample,
} from '../services/metricsSampler';
import { HorizontalBarChart, TimeSeriesChart } from '../components/MetricsCharts';
import { formatBytes, formatNumber } from '../utils/format';

const MAX_SAMPLES = 30;

export const MonitoringPage: React.FC = () => {
  const { esClient, activeCluster, askCopilotWithPrompt } = useApp();

  const [samples, setSamples] = useState<ClusterMetricSample[]>([]);
  const [indices, setIndices] = useState<CatIndex[]>([]);
  const [intervalSec, setIntervalSec] = useState<number>(5);
  const [paused, setPaused] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const prevSampleRef = useRef<ClusterMetricSample | undefined>(undefined);

  const sampleOnce = useCallback(async () => {
    if (!esClient) return;
    setLoading(true);
    setError(null);
    try {
      const [rawStats, idxList] = await Promise.all([
        esClient.getDetailedNodeStatsRaw(),
        esClient.listIndices().catch(() => []),
      ]);
      const sample = extractClusterMetricSample(
        rawStats as Parameters<typeof extractClusterMetricSample>[0],
        prevSampleRef.current
      );
      prevSampleRef.current = sample;
      setSamples((prev) => [...prev, sample].slice(-MAX_SAMPLES));
      if (idxList.length > 0) setIndices(idxList);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [esClient]);

  useEffect(() => {
    prevSampleRef.current = undefined;
    setSamples([]);
    void sampleOnce();
  }, [activeCluster?.id, sampleOnce]);

  useEffect(() => {
    if (paused || intervalSec <= 0 || !esClient) return;
    const id = setInterval(() => {
      void sampleOnce();
    }, intervalSec * 1000);
    return () => clearInterval(id);
  }, [paused, intervalSec, esClient, sampleOnce]);

  const latest = samples[samples.length - 1];
  const labels = samples.map((s) => s.timeLabel);

  const topIndicesBars = [...indices]
    .filter((i) => !i.index.startsWith('.'))
    .sort((a, b) => Number(b['store.size'] || 0) - Number(a['store.size'] || 0))
    .slice(0, 6)
    .map((i) => ({
      label: i.index,
      value: Number(i['store.size'] || 0),
      displayValue: `${formatBytes(i['store.size'])} (${formatNumber(i['docs.count'])} docs)`,
      color: i.health === 'green' ? '#10b981' : i.health === 'yellow' ? '#f59e0b' : '#f43f5e',
    }));

  const nodeHeapBars = (latest?.perNode || []).map((n) => ({
    label: n.name,
    value: n.heapPercent,
    displayValue: `${n.heapPercent}% (${formatBytes(n.heapUsedBytes)} / ${formatBytes(
      n.heapMaxBytes
    )})`,
    color: n.heapPercent > 85 ? '#f43f5e' : n.heapPercent > 70 ? '#f59e0b' : '#6366f1',
  }));

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <LineChart className="w-5 h-5 text-cyan-500" />
            Cluster Resource Monitoring
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live polling resource graphs for CPU, JVM heap, disk, throughput, latency, and node
            memory pools ({samples.length}/{MAX_SAMPLES} samples)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Polling Interval"
            value={intervalSec}
            onChange={(e) => setIntervalSec(Number(e.target.value))}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
          >
            <option value={5}>Every 5s</option>
            <option value={10}>Every 10s</option>
            <option value={30}>Every 30s</option>
          </select>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium"
          >
            {paused ? <Play className="w-3.5 h-3.5 text-emerald-500" /> : <Pause className="w-3.5 h-3.5 text-amber-500" />}
            {paused ? 'Resume' : 'Pause'}
          </button>

          <button
            type="button"
            onClick={() => void sampleOnce()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sample Now
          </button>

          <button
            type="button"
            onClick={() => {
              prevSampleRef.current = undefined;
              setSamples([]);
              void sampleOnce();
            }}
            title="Reset Graph History"
            className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-500"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              askCopilotWithPrompt(
                'Inspect get_nodes_and_shards and summarize CPU, JVM heap, disk pressure, and any resource bottlenecks.'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 font-semibold text-cyan-600 dark:text-cyan-300"
          >
            <Bot className="w-3.5 h-3.5" />
            Analyze Load with AI
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Live Resource KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Cluster CPU (Avg / Peak)</span>
            <Cpu className="w-4 h-4 text-cyan-500" />
          </div>
          <div className="text-2xl font-bold" data-testid="mon-cpu-kpi">
            {latest?.avgCpuPercent ?? 0}%{' '}
            <span className="text-xs font-normal text-slate-500">
              / peak {latest?.maxCpuPercent ?? 0}%
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>JVM Heap Utilization</span>
            <Activity className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold" data-testid="mon-heap-kpi">
            {latest?.heapPercent ?? 0}%{' '}
            <span className="text-xs font-normal text-slate-500">
              ({formatBytes(latest?.heapUsedBytes)} / {formatBytes(latest?.heapMaxBytes)})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Disk Utilization</span>
            <HardDrive className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold" data-testid="mon-disk-kpi">
            {latest?.diskPercent ?? 0}%{' '}
            <span className="text-xs font-normal text-slate-500">
              ({formatBytes(latest?.diskUsedBytes)} / {formatBytes(latest?.diskTotalBytes)})
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Memory Pools &amp; Rejections</span>
            <Database className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-sm font-semibold pt-1">
            Segments: {formatBytes(latest?.segmentsMemoryBytes)} · Cache:{' '}
            {formatBytes(latest?.queryCacheBytes)}
          </div>
          <div className="text-[11px] text-slate-500">
            Thread Pool Rejected:{' '}
            <span
              className={
                (latest?.threadRejectedTotal ?? 0) > 0 ? 'text-rose-500 font-bold' : ''
              }
            >
              {latest?.threadRejectedTotal ?? 0}
            </span>
          </div>
        </div>
      </div>

      {/* Time-Series Graphs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <TimeSeriesChart
          title="CPU Utilization (%)"
          subtitle="Cluster average vs hottest node CPU"
          labels={labels}
          unit="%"
          maxValue={100}
          series={[
            {
              name: 'Avg CPU',
              color: '#06b6d4',
              values: samples.map((s) => s.avgCpuPercent),
            },
            {
              name: 'Peak CPU',
              color: '#f59e0b',
              values: samples.map((s) => s.maxCpuPercent),
            },
          ]}
        />

        <TimeSeriesChart
          title="JVM Heap & Disk Utilization (%)"
          subtitle="Aggregate memory pressure and filesystem usage"
          labels={labels}
          unit="%"
          maxValue={100}
          series={[
            {
              name: 'JVM Heap',
              color: '#6366f1',
              values: samples.map((s) => s.heapPercent),
            },
            {
              name: 'Disk Used',
              color: '#10b981',
              values: samples.map((s) => s.diskPercent),
            },
          ]}
        />

        <TimeSeriesChart
          title="Search & Indexing Rate (ops/s)"
          subtitle="Measured across polling intervals"
          labels={labels}
          unit="/s"
          series={[
            {
              name: 'Search QPS',
              color: '#22d3ee',
              values: samples.map((s) => s.searchQps),
            },
            {
              name: 'Indexing/s',
              color: '#a855f7',
              values: samples.map((s) => s.indexingRate),
            },
          ]}
        />

        <TimeSeriesChart
          title="Average Operation Latency (ms)"
          subtitle="Mean search & indexing latency per interval"
          labels={labels}
          unit="ms"
          series={[
            {
              name: 'Search ms',
              color: '#3b82f6',
              values: samples.map((s) => s.searchAvgLatencyMs),
            },
            {
              name: 'Index ms',
              color: '#ec4899',
              values: samples.map((s) => s.indexingAvgLatencyMs),
            },
          ]}
        />
      </div>

      {/* Breakdown Bar Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <HorizontalBarChart
          title="Per-Node JVM Heap Usage"
          subtitle="Identify uneven memory load or hot nodes"
          maxValue={100}
          items={nodeHeapBars}
        />

        <HorizontalBarChart
          title="Top Indices by Disk Storage"
          subtitle="Largest user indices on cluster"
          items={topIndicesBars}
        />
      </div>
    </div>
  );
};
