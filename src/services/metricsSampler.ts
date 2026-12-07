export interface NodeMetricPoint {
  id: string;
  name: string;
  cpuPercent: number;
  heapPercent: number;
  heapUsedBytes: number;
  heapMaxBytes: number;
  diskPercent: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
  searchTotal: number;
  searchTimeMs: number;
  indexingTotal: number;
  indexingTimeMs: number;
  threadRejected: number;
}

export interface ClusterMetricSample {
  timestamp: number;
  timeLabel: string;
  avgCpuPercent: number;
  maxCpuPercent: number;
  heapPercent: number;
  heapUsedBytes: number;
  heapMaxBytes: number;
  diskPercent: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
  totalSearchQueries: number;
  totalSearchTimeMs: number;
  totalIndexingOps: number;
  totalIndexingTimeMs: number;
  searchQps: number;
  searchAvgLatencyMs: number;
  indexingRate: number;
  indexingAvgLatencyMs: number;
  segmentsMemoryBytes: number;
  queryCacheBytes: number;
  fielddataBytes: number;
  threadRejectedTotal: number;
  perNode: NodeMetricPoint[];
}

interface RawNodeStatsMap {
  nodes?: Record<
    string,
    {
      name?: string;
      os?: { cpu?: { percent?: number } };
      jvm?: {
        mem?: {
          heap_used_percent?: number;
          heap_used_in_bytes?: number;
          heap_max_in_bytes?: number;
        };
      };
      fs?: {
        total?: {
          total_in_bytes?: number;
          available_in_bytes?: number;
        };
      };
      indices?: {
        search?: { query_total?: number; query_time_in_millis?: number };
        indexing?: { index_total?: number; index_time_in_millis?: number };
        segments?: { memory_in_bytes?: number };
        query_cache?: { memory_size_in_bytes?: number };
        fielddata?: { memory_size_in_bytes?: number };
      };
      thread_pool?: Record<string, { rejected?: number; queue?: number }>;
    }
  >;
}

function formatClock(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function extractClusterMetricSample(
  raw: RawNodeStatsMap,
  prevSample?: ClusterMetricSample,
  nowMs = Date.now()
): ClusterMetricSample {
  const nodesMap = raw?.nodes || {};
  const perNode: NodeMetricPoint[] = [];

  let cpuSum = 0;
  let maxCpu = 0;
  let heapUsedSum = 0;
  let heapMaxSum = 0;
  let diskUsedSum = 0;
  let diskTotalSum = 0;
  let searchTotalSum = 0;
  let searchTimeSum = 0;
  let indexTotalSum = 0;
  let indexTimeSum = 0;
  let segmentsMemSum = 0;
  let queryCacheSum = 0;
  let fielddataSum = 0;
  let rejectedSum = 0;

  for (const [id, n] of Object.entries(nodesMap)) {
    const cpu = n.os?.cpu?.percent ?? 0;
    const heapUsed = n.jvm?.mem?.heap_used_in_bytes ?? 0;
    const heapMax = n.jvm?.mem?.heap_max_in_bytes ?? 0;
    const heapPct =
      n.jvm?.mem?.heap_used_percent ??
      (heapMax > 0 ? Math.round((heapUsed / heapMax) * 100) : 0);

    const diskTotal = n.fs?.total?.total_in_bytes ?? 0;
    const diskAvail = n.fs?.total?.available_in_bytes ?? 0;
    const diskUsed = Math.max(0, diskTotal - diskAvail);
    const diskPct = diskTotal > 0 ? Math.round((diskUsed / diskTotal) * 100) : 0;

    const searchTotal = n.indices?.search?.query_total ?? 0;
    const searchTimeMs = n.indices?.search?.query_time_in_millis ?? 0;
    const indexingTotal = n.indices?.indexing?.index_total ?? 0;
    const indexingTimeMs = n.indices?.indexing?.index_time_in_millis ?? 0;

    let nodeRejected = 0;
    for (const pool of Object.values(n.thread_pool || {})) {
      nodeRejected += pool?.rejected ?? 0;
    }

    cpuSum += cpu;
    if (cpu > maxCpu) maxCpu = cpu;
    heapUsedSum += heapUsed;
    heapMaxSum += heapMax;
    diskUsedSum += diskUsed;
    diskTotalSum += diskTotal;
    searchTotalSum += searchTotal;
    searchTimeSum += searchTimeMs;
    indexTotalSum += indexingTotal;
    indexTimeSum += indexingTimeMs;
    segmentsMemSum += n.indices?.segments?.memory_in_bytes ?? 0;
    queryCacheSum += n.indices?.query_cache?.memory_size_in_bytes ?? 0;
    fielddataSum += n.indices?.fielddata?.memory_size_in_bytes ?? 0;
    rejectedSum += nodeRejected;

    perNode.push({
      id,
      name: n.name || id,
      cpuPercent: cpu,
      heapPercent: heapPct,
      heapUsedBytes: heapUsed,
      heapMaxBytes: heapMax,
      diskPercent: diskPct,
      diskUsedBytes: diskUsed,
      diskTotalBytes: diskTotal,
      searchTotal,
      searchTimeMs,
      indexingTotal,
      indexingTimeMs,
      threadRejected: nodeRejected,
    });
  }

  const nodeCount = Math.max(1, perNode.length);
  const avgCpuPercent = perNode.length > 0 ? Math.round(cpuSum / nodeCount) : 0;
  const heapPercent =
    heapMaxSum > 0 ? Math.round((heapUsedSum / heapMaxSum) * 100) : 0;
  const diskPercent =
    diskTotalSum > 0 ? Math.round((diskUsedSum / diskTotalSum) * 100) : 0;

  let searchQps = 0;
  let searchAvgLatencyMs = 0;
  let indexingRate = 0;
  let indexingAvgLatencyMs = 0;

  if (prevSample && nowMs > prevSample.timestamp) {
    const dtSec = (nowMs - prevSample.timestamp) / 1000;
    const dSearch = Math.max(0, searchTotalSum - prevSample.totalSearchQueries);
    const dSearchTime = Math.max(0, searchTimeSum - prevSample.totalSearchTimeMs);
    const dIndex = Math.max(0, indexTotalSum - prevSample.totalIndexingOps);
    const dIndexTime = Math.max(0, indexTimeSum - prevSample.totalIndexingTimeMs);

    searchQps = Number((dSearch / dtSec).toFixed(1));
    searchAvgLatencyMs = dSearch > 0 ? Number((dSearchTime / dSearch).toFixed(2)) : 0;
    indexingRate = Number((dIndex / dtSec).toFixed(1));
    indexingAvgLatencyMs = dIndex > 0 ? Number((dIndexTime / dIndex).toFixed(2)) : 0;
  }

  return {
    timestamp: nowMs,
    timeLabel: formatClock(nowMs),
    avgCpuPercent,
    maxCpuPercent: maxCpu,
    heapPercent,
    heapUsedBytes: heapUsedSum,
    heapMaxBytes: heapMaxSum,
    diskPercent,
    diskUsedBytes: diskUsedSum,
    diskTotalBytes: diskTotalSum,
    totalSearchQueries: searchTotalSum,
    totalSearchTimeMs: searchTimeSum,
    totalIndexingOps: indexTotalSum,
    totalIndexingTimeMs: indexTimeSum,
    searchQps,
    searchAvgLatencyMs,
    indexingRate,
    indexingAvgLatencyMs,
    segmentsMemoryBytes: segmentsMemSum,
    queryCacheBytes: queryCacheSum,
    fielddataBytes: fielddataSum,
    threadRejectedTotal: rejectedSum,
    perNode: perNode.sort((a, b) => a.name.localeCompare(b.name)),
  };
}
