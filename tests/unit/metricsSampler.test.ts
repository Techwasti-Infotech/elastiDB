import { describe, expect, it } from 'vitest';
import { extractClusterMetricSample } from '../../src/services/metricsSampler';

describe('metricsSampler', () => {
  it('computes aggregate CPU, heap, disk, memory pools, and deltas across samples', () => {
    const t0 = 1_700_000_000_000;
    const raw1 = {
      nodes: {
        n1: {
          name: 'node-1',
          os: { cpu: { percent: 20 } },
          jvm: { mem: { heap_used_percent: 40, heap_used_in_bytes: 400, heap_max_in_bytes: 1000 } },
          fs: { total: { total_in_bytes: 1000, available_in_bytes: 600 } },
          indices: {
            search: { query_total: 100, query_time_in_millis: 500 },
            indexing: { index_total: 50, index_time_in_millis: 250 },
            segments: { memory_in_bytes: 1024 },
            query_cache: { memory_size_in_bytes: 512 },
          },
          thread_pool: { search: { rejected: 1 }, write: { rejected: 2 } },
        },
        n2: {
          name: 'node-2',
          os: { cpu: { percent: 40 } },
          jvm: { mem: { heap_used_percent: 60, heap_used_in_bytes: 600, heap_max_in_bytes: 1000 } },
          fs: { total: { total_in_bytes: 1000, available_in_bytes: 400 } },
          indices: {
            search: { query_total: 200, query_time_in_millis: 1000 },
            indexing: { index_total: 100, index_time_in_millis: 500 },
            segments: { memory_in_bytes: 2048 },
            query_cache: { memory_size_in_bytes: 256 },
          },
          thread_pool: { search: { rejected: 0 } },
        },
      },
    };

    const s1 = extractClusterMetricSample(raw1, undefined, t0);
    expect(s1.avgCpuPercent).toBe(30);
    expect(s1.maxCpuPercent).toBe(40);
    expect(s1.heapPercent).toBe(50);
    expect(s1.diskPercent).toBe(50);
    expect(s1.segmentsMemoryBytes).toBe(3072);
    expect(s1.queryCacheBytes).toBe(768);
    expect(s1.threadRejectedTotal).toBe(3);
    expect(s1.perNode).toHaveLength(2);
    expect(s1.searchQps).toBe(0);

    // 5 seconds later: +100 searches taking +400ms total, +50 indexing ops taking +150ms total
    const raw2 = {
      nodes: {
        ...raw1.nodes,
        n1: {
          ...raw1.nodes.n1,
          indices: {
            ...raw1.nodes.n1.indices,
            search: { query_total: 200, query_time_in_millis: 900 },
            indexing: { index_total: 100, index_time_in_millis: 400 },
          },
        },
      },
    };

    const s2 = extractClusterMetricSample(raw2, s1, t0 + 5000);
    expect(s2.searchQps).toBe(20);
    expect(s2.searchAvgLatencyMs).toBe(4);
    expect(s2.indexingRate).toBe(10);
    expect(s2.indexingAvgLatencyMs).toBe(3);
  });
});
