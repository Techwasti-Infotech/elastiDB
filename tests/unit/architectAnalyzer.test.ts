import { describe, expect, it } from 'vitest';
import {
  auditClusterArchitecture,
  diffIndexMappings,
  estimateClusterCapacity,
  flattenMappingFields,
  generateTypeScriptInterface,
  parseQueryProfile,
} from '../../src/services/architectAnalyzer';
import type { CatIndex, NodeSummary } from '../../src/types';

describe('architectAnalyzer', () => {
  it('flattens nested and multi-field mappings accurately', () => {
    const raw = {
      orders: {
        mappings: {
          properties: {
            orderId: { type: 'keyword' },
            amount: { type: 'double' },
            customer: {
              properties: {
                name: {
                  type: 'text',
                  analyzer: 'standard',
                  fields: { keyword: { type: 'keyword' } },
                },
              },
            },
            items: {
              type: 'nested',
              properties: {
                sku: { type: 'keyword' },
                qty: { type: 'integer' },
              },
            },
          },
        },
      },
    };

    const fields = flattenMappingFields(raw, 'orders');
    expect(fields.map((f) => f.path)).toEqual([
      'amount',
      'customer',
      'customer.name',
      'customer.name.keyword',
      'items',
      'items.qty',
      'items.sku',
      'orderId',
    ]);
    expect(fields.find((f) => f.path === 'customer.name')?.hasKeywordSubfield).toBe(true);
  });

  it('diffs mappings and flags breaking type changes and removals', () => {
    const src = flattenMappingFields({
      v1: {
        mappings: {
          properties: {
            id: { type: 'integer' },
            legacyFlag: { type: 'boolean' },
            title: { type: 'text', analyzer: 'standard' },
          },
        },
      },
    });
    const tgt = flattenMappingFields({
      v2: {
        mappings: {
          properties: {
            id: { type: 'keyword' },
            title: { type: 'text', analyzer: 'english' },
            region: { type: 'keyword' },
          },
        },
      },
    });

    const diff = diffIndexMappings(src, tgt);
    const idDiff = diff.find((d) => d.path === 'id');
    const legacyDiff = diff.find((d) => d.path === 'legacyFlag');
    const titleDiff = diff.find((d) => d.path === 'title');
    const regionDiff = diff.find((d) => d.path === 'region');

    expect(idDiff?.status).toBe('changed');
    expect(idDiff?.breaking).toBe(true);
    expect(legacyDiff?.status).toBe('removed');
    expect(legacyDiff?.breaking).toBe(true);
    expect(titleDiff?.status).toBe('changed');
    expect(titleDiff?.breaking).toBe(false);
    expect(regionDiff?.status).toBe('added');
  });

  it('generates TypeScript interface from live mapping fields', () => {
    const fields = flattenMappingFields({
      'orders-v2': {
        mappings: {
          properties: {
            total: { type: 'double' },
            paid: { type: 'boolean' },
            message: {
              type: 'text',
              fields: { keyword: { type: 'keyword' } },
            },
            items: {
              type: 'nested',
              properties: {
                sku: { type: 'keyword' },
              },
            },
          },
        },
      },
    });

    const ts = generateTypeScriptInterface('orders-v2', fields);
    expect(ts).toContain('export interface OrdersV2Document');
    expect(ts).toContain('total?: number;');
    expect(ts).toContain('paid?: boolean;');
    expect(ts).toContain('message?: string;');
    expect(ts).not.toContain('keyword?:');
    expect(ts).toContain('items?: {');
    expect(ts).toContain('sku?: string;');
    expect(ts).toContain('}[];');
  });

  it('audits cluster architecture deterministically for oversharding, replicas, and deleted docs', () => {
    const indices: CatIndex[] = [
      {
        health: 'green',
        status: 'open',
        index: 'tiny-oversharded',
        uuid: '1',
        pri: '10',
        rep: '0',
        'docs.count': '100',
        'docs.deleted': '60',
        'store.size': String(5 * 1024 * 1024),
        'pri.store.size': String(5 * 1024 * 1024),
      },
    ];
    const nodes: NodeSummary[] = [
      { id: 'n1', name: 'node-1', heapMaxBytes: 1024 * 1024 * 1024 },
      { id: 'n2', name: 'node-2', heapMaxBytes: 1024 * 1024 * 1024 },
    ];

    const findings = auditClusterArchitecture({
      indices,
      mappingsByIndex: {},
      nodes,
      environment: 'production',
    });

    expect(findings.some((f) => f.id === 'overshard-tiny-oversharded')).toBe(true);
    expect(findings.some((f) => f.id === 'noreplica-tiny-oversharded' && f.severity === 'critical')).toBe(true);
    expect(findings.some((f) => f.id === 'deleted-tiny-oversharded')).toBe(true);
  });

  it('calculates cluster capacity and parses query profile timings', () => {
    const cap = estimateClusterCapacity({
      dailyIngestionGb: 100,
      retentionDays: 10,
      replicas: 1,
      targetShardSizeGb: 30,
      compressionRatio: 0.8,
    });
    expect(cap.dailyIndexedGb).toBe(80);
    expect(cap.recommendedPrimaryShardsPerDay).toBe(3);
    expect(cap.totalWithReplicasGb).toBe(1600);

    const phases = parseQueryProfile({
      profile: {
        shards: [
          {
            id: '[node1][logs][0]',
            searches: [
              {
                query: [
                  {
                    type: 'BooleanQuery',
                    description: '+level:ERROR',
                    time_in_nanos: 12_500_000,
                    children: [
                      {
                        type: 'TermQuery',
                        description: 'level:ERROR',
                        time_in_nanos: 2_500_000,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    expect(phases).toHaveLength(2);
    expect(phases[0].type).toBe('BooleanQuery');
    expect(phases[0].timeMs).toBe(12.5);
    expect(phases[0].percentOfMax).toBe(100);
  });
});
