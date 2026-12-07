import type { CatIndex, ClusterEnvironment, NodeSummary } from '../types';

export interface MappedField {
  path: string;
  type: string;
  analyzer?: string;
  searchAnalyzer?: string;
  normalizer?: string;
  index?: boolean;
  docValues?: boolean;
  hasKeywordSubfield?: boolean;
}

export interface MappingDiffItem {
  path: string;
  status: 'added' | 'removed' | 'changed' | 'unchanged';
  sourceType?: string;
  targetType?: string;
  breaking: boolean;
  note?: string;
}

export interface ArchitectureFinding {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: 'sharding' | 'availability' | 'mapping' | 'storage';
  indexName?: string;
  title: string;
  observation: string;
  recommendation: string;
  suggestedRest?: {
    method: 'GET' | 'POST' | 'PUT';
    path: string;
    body?: string;
  };
}

export interface CapacityEstimateInput {
  dailyIngestionGb: number;
  retentionDays: number;
  replicas: number;
  targetShardSizeGb: number;
  compressionRatio: number; // e.g. 0.8 (source -> indexed size factor)
}

export interface CapacityEstimateResult {
  dailyIndexedGb: number;
  totalPrimaryGb: number;
  totalWithReplicasGb: number;
  recommendedPrimaryShardsPerDay: number;
  avgShardSizeGb: number;
  totalShardsAcrossRetention: number;
  recommendedTotalHeapGb: number;
}

export interface ProfilePhaseEntry {
  shardId: string;
  type: string;
  description: string;
  timeMs: number;
  percentOfMax: number;
  breakdown: Record<string, number>;
}

/**
 * Flattens an Elasticsearch/OpenSearch index mapping response into dotted field paths.
 */
export function flattenMappingFields(
  mappingResponse: Record<string, unknown>,
  indexName?: string
): MappedField[] {
  const rootKeys = Object.keys(mappingResponse || {});
  const targetKey = indexName && mappingResponse[indexName] ? indexName : rootKeys[0];
  const indexObj = (targetKey ? mappingResponse[targetKey] : mappingResponse) as
    | Record<string, unknown>
    | undefined;

  const mappingsNode = (indexObj?.mappings as Record<string, unknown> | undefined) || indexObj;
  const props = mappingsNode?.properties as Record<string, Record<string, unknown>> | undefined;
  if (!props || typeof props !== 'object') return [];

  const results: MappedField[] = [];

  function walk(properties: Record<string, Record<string, unknown>>, prefix: string) {
    for (const [name, def] of Object.entries(properties)) {
      if (!def || typeof def !== 'object') continue;
      const path = prefix ? `${prefix}.${name}` : name;
      const subFields = def.fields as Record<string, Record<string, unknown>> | undefined;
      const nestedProps = def.properties as Record<string, Record<string, unknown>> | undefined;

      const type =
        typeof def.type === 'string'
          ? def.type
          : nestedProps
          ? 'object'
          : 'unknown';

      results.push({
        path,
        type,
        analyzer: typeof def.analyzer === 'string' ? def.analyzer : undefined,
        searchAnalyzer: typeof def.search_analyzer === 'string' ? def.search_analyzer : undefined,
        normalizer: typeof def.normalizer === 'string' ? def.normalizer : undefined,
        index: typeof def.index === 'boolean' ? def.index : undefined,
        docValues: typeof def.doc_values === 'boolean' ? def.doc_values : undefined,
        hasKeywordSubfield: Boolean(subFields && subFields.keyword?.type === 'keyword'),
      });

      if (subFields && typeof subFields === 'object') {
        for (const [sfName, sfDef] of Object.entries(subFields)) {
          if (!sfDef || typeof sfDef !== 'object') continue;
          results.push({
            path: `${path}.${sfName}`,
            type: typeof sfDef.type === 'string' ? sfDef.type : 'unknown',
            normalizer: typeof sfDef.normalizer === 'string' ? sfDef.normalizer : undefined,
            analyzer: typeof sfDef.analyzer === 'string' ? sfDef.analyzer : undefined,
          });
        }
      }

      if (nestedProps && typeof nestedProps === 'object') {
        walk(nestedProps, path);
      }
    }
  }

  walk(props, '');
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Compares two index mappings and detects added, removed, and breaking type changes.
 */
export function diffIndexMappings(
  sourceFields: MappedField[],
  targetFields: MappedField[]
): MappingDiffItem[] {
  const srcMap = new Map(sourceFields.map((f) => [f.path, f]));
  const tgtMap = new Map(targetFields.map((f) => [f.path, f]));
  const allPaths = Array.from(new Set([...srcMap.keys(), ...tgtMap.keys()])).sort();

  return allPaths.map((path) => {
    const s = srcMap.get(path);
    const t = tgtMap.get(path);
    if (!s && t) {
      return {
        path,
        status: 'added',
        targetType: t.type,
        breaking: false,
        note: 'Field exists only in target index.',
      };
    }
    if (s && !t) {
      return {
        path,
        status: 'removed',
        sourceType: s.type,
        breaking: true,
        note: 'Field missing in target index; queries/aggregations referencing it may fail.',
      };
    }
    if (s && t) {
      const typeChanged = s.type !== t.type;
      const analyzerChanged = (s.analyzer || '') !== (t.analyzer || '');
      if (typeChanged || analyzerChanged) {
        return {
          path,
          status: 'changed',
          sourceType: s.type,
          targetType: t.type,
          breaking: typeChanged,
          note: typeChanged
            ? `Type changed from "${s.type}" to "${t.type}" (requires reindex).`
            : `Analyzer changed from "${s.analyzer || 'default'}" to "${t.analyzer || 'default'}".`,
        };
      }
      return {
        path,
        status: 'unchanged',
        sourceType: s.type,
        targetType: t.type,
        breaking: false,
      };
    }
    return { path, status: 'unchanged', breaking: false };
  });
}

function esTypeToTs(esType: string): string {
  switch (esType) {
    case 'long':
    case 'integer':
    case 'short':
    case 'byte':
    case 'double':
    case 'float':
    case 'half_float':
    case 'scaled_float':
    case 'unsigned_long':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'date':
    case 'date_nanos':
    case 'text':
    case 'keyword':
    case 'ip':
    case 'binary':
    case 'version':
      return 'string';
    case 'geo_point':
      return '{ lat: number; lon: number } | string';
    case 'dense_vector':
      return 'number[]';
    default:
      return 'unknown';
  }
}

function toPascalCase(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  return cleaned ? `${cleaned}Document` : 'IndexDocument';
}

/**
 * Generates a clean TypeScript interface from live Elasticsearch field mappings.
 */
export function generateTypeScriptInterface(
  indexName: string,
  fields: MappedField[]
): string {
  // Exclude multi-field subpaths like "message.keyword" because they aren't separate JSON properties in _source
  const sourcePaths = new Set(fields.map((f) => f.path));
  const topAndNested = fields.filter((f) => {
    const parts = f.path.split('.');
    if (parts.length === 1) return true;
    const parentPath = parts.slice(0, -1).join('.');
    const parent = fields.find((p) => p.path === parentPath);
    return parent?.type === 'object' || parent?.type === 'nested';
  });

  interface TreeNode {
    type?: string;
    children: Map<string, TreeNode>;
  }
  const root: TreeNode = { children: new Map() };

  for (const field of topAndNested) {
    if (!sourcePaths.has(field.path)) continue;
    const segments = field.path.split('.');
    let cursor = root;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!cursor.children.has(seg)) {
        cursor.children.set(seg, { children: new Map() });
      }
      cursor = cursor.children.get(seg)!;
      if (i === segments.length - 1) {
        cursor.type = field.type;
      }
    }
  }

  function renderNode(node: TreeNode, indent: string): string[] {
    const lines: string[] = [];
    for (const [key, child] of node.children.entries()) {
      const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `'${key}'`;
      if (child.children.size > 0) {
        const suffix = child.type === 'nested' ? '[]' : '';
        lines.push(`${indent}${safeKey}?: {`);
        lines.push(...renderNode(child, indent + '  '));
        lines.push(`${indent}}${suffix};`);
      } else {
        lines.push(`${indent}${safeKey}?: ${esTypeToTs(child.type || 'unknown')};`);
      }
    }
    return lines;
  }

  const ifaceName = toPascalCase(indexName);
  const bodyLines = renderNode(root, '  ');
  if (bodyLines.length === 0) {
    return `export interface ${ifaceName} {\n  [key: string]: unknown;\n}`;
  }
  return `export interface ${ifaceName} {\n${bodyLines.join('\n')}\n}`;
}

/**
 * Deterministic, non-hallucinated architecture & schema audit based strictly on live cluster metadata.
 */
export function auditClusterArchitecture(params: {
  indices: CatIndex[];
  mappingsByIndex: Record<string, Record<string, unknown>>;
  nodes: NodeSummary[];
  environment: ClusterEnvironment;
}): ArchitectureFinding[] {
  const { indices, mappingsByIndex, nodes, environment } = params;
  const findings: ArchitectureFinding[] = [];
  const userIndices = indices.filter((i) => !i.index.startsWith('.'));

  for (const idx of userIndices) {
    const pri = Math.max(1, Number(idx.pri) || 1);
    const rep = Math.max(0, Number(idx.rep) || 0);
    const docs = Number(idx['docs.count'] || 0);
    const deleted = Number(idx['docs.deleted'] || 0);
    const priBytes = Number(idx['pri.store.size'] || idx['store.size'] || 0);
    const priGb = priBytes / (1024 * 1024 * 1024);
    const avgShardMb = priBytes / pri / (1024 * 1024);

    // 1. Oversharding check (many primary shards for very little data)
    if (pri > 1 && avgShardMb < 100 && docs > 0) {
      findings.push({
        id: `overshard-${idx.index}`,
        severity: 'warning',
        category: 'sharding',
        indexName: idx.index,
        title: `Oversharded index "${idx.index}"`,
        observation: `${pri} primary shards holding ${avgShardMb.toFixed(1)} MB/shard (${docs.toLocaleString()} docs).`,
        recommendation:
          'Target 10–50 GB per shard. Consider shrinking or recreating with 1 primary shard to reduce cluster state and JVM heap overhead.',
        suggestedRest: {
          method: 'POST',
          path: `/${idx.index}/_shrink/${idx.index}-shrunk`,
          body: JSON.stringify({ settings: { 'index.number_of_shards': 1 } }, null, 2),
        },
      });
    }

    // 2. Oversized shard check (> 50 GB/shard)
    if (priGb / pri > 50) {
      findings.push({
        id: `bigshard-${idx.index}`,
        severity: 'critical',
        category: 'sharding',
        indexName: idx.index,
        title: `Oversized shard detected in "${idx.index}"`,
        observation: `Average primary shard size is ${(priGb / pri).toFixed(1)} GB (exceeds 50 GB best-practice ceiling).`,
        recommendation:
          'Split the index or configure an ILM rollover policy around 30–50 GB per shard to prevent slow recoveries and heap pressure.',
      });
    }

    // 3. Zero replicas check
    if (rep === 0 && nodes.length > 1) {
      findings.push({
        id: `noreplica-${idx.index}`,
        severity: environment === 'production' ? 'critical' : 'warning',
        category: 'availability',
        indexName: idx.index,
        title: `Zero replicas on "${idx.index}"`,
        observation: `Index has 0 replicas across ${nodes.length} nodes; a single node loss risks data unavailability.`,
        recommendation: 'Set number_of_replicas to at least 1 for high availability and read throughput.',
        suggestedRest: {
          method: 'PUT',
          path: `/${idx.index}/_settings`,
          body: JSON.stringify({ index: { number_of_replicas: 1 } }, null, 2),
        },
      });
    } else if (rep > 0 && nodes.length === 1 && idx.health === 'yellow') {
      findings.push({
        id: `singlenode-yellow-${idx.index}`,
        severity: 'info',
        category: 'availability',
        indexName: idx.index,
        title: `Replica unassigned on single-node cluster ("${idx.index}")`,
        observation: `Index requests ${rep} replica(s), but only 1 node is present so replicas remain unassigned (yellow).`,
        recommendation:
          'Add a second data node for HA, or set number_of_replicas: 0 on local/dev single-node setups.',
        suggestedRest: {
          method: 'PUT',
          path: `/${idx.index}/_settings`,
          body: JSON.stringify({ index: { number_of_replicas: 0 } }, null, 2),
        },
      });
    }

    // 4. Deleted documents bloat (> 25% deleted)
    if (docs + deleted > 100 && deleted / (docs + deleted) > 0.25) {
      const pct = ((deleted / (docs + deleted)) * 100).toFixed(1);
      findings.push({
        id: `deleted-${idx.index}`,
        severity: 'warning',
        category: 'storage',
        indexName: idx.index,
        title: `High deleted-document ratio in "${idx.index}"`,
        observation: `${deleted.toLocaleString()} deleted docs (${pct}% of segment docs) still occupying disk until background merges complete.`,
        recommendation:
          'For read-only / closed-write time-series indices, schedule a manual _forcemerge?only_expunge_deletes=true.',
        suggestedRest: {
          method: 'POST',
          path: `/${idx.index}/_forcemerge?only_expunge_deletes=true`,
        },
      });
    }

    // 5. Mapping field audit
    const rawMap = mappingsByIndex[idx.index];
    if (rawMap) {
      const fields = flattenMappingFields(rawMap, idx.index);
      if (fields.length > 200) {
        findings.push({
          id: `fieldcount-${idx.index}`,
          severity: fields.length > 800 ? 'critical' : 'warning',
          category: 'mapping',
          indexName: idx.index,
          title: `High field count in "${idx.index}" (${fields.length} mapped paths)`,
          observation: `Large mappings increase cluster state size and risk hitting index.mapping.total_fields.limit (default 1000).`,
          recommendation:
            'Consider flattened field type for arbitrary JSON metadata or dynamic: strict / false on unstructured sub-objects.',
        });
      }
    }
  }

  // Cluster-wide total shard density check
  const totalActiveShards = userIndices.reduce(
    (sum, i) => sum + (Number(i.pri) || 0) * (1 + (Number(i.rep) || 0)),
    0
  );
  const totalHeapGb =
    nodes.reduce((sum, n) => sum + (n.heapMaxBytes || 0), 0) / (1024 * 1024 * 1024);

  if (totalHeapGb > 0 && totalActiveShards / totalHeapGb > 20) {
    findings.push({
      id: 'cluster-shard-density',
      severity: 'critical',
      category: 'sharding',
      title: 'High cluster shard-to-heap density',
      observation: `${totalActiveShards} configured shards across ${totalHeapGb.toFixed(1)} GB total JVM heap (${(
        totalActiveShards / totalHeapGb
      ).toFixed(1)} shards/GB, exceeding the 20 shards/GB guideline).`,
      recommendation:
        'Consolidate small indices using ILM rollover or data streams, or increase JVM heap / add data nodes.',
    });
  }

  return findings;
}

/**
 * Computes shard count, storage footprint, and JVM heap recommendations for cluster architects.
 */
export function estimateClusterCapacity(
  input: CapacityEstimateInput
): CapacityEstimateResult {
  const dailyRaw = Math.max(0.1, input.dailyIngestionGb);
  const days = Math.max(1, Math.round(input.retentionDays));
  const replicas = Math.max(0, Math.round(input.replicas));
  const targetShardGb = Math.max(1, input.targetShardSizeGb);
  const ratio = Math.max(0.1, Math.min(2, input.compressionRatio));

  const dailyIndexedGb = dailyRaw * ratio;
  const recommendedPrimaryShardsPerDay = Math.max(1, Math.ceil(dailyIndexedGb / targetShardGb));
  const avgShardSizeGb = dailyIndexedGb / recommendedPrimaryShardsPerDay;
  const totalPrimaryGb = dailyIndexedGb * days;
  const totalWithReplicasGb = totalPrimaryGb * (1 + replicas);
  const totalShardsAcrossRetention = recommendedPrimaryShardsPerDay * (1 + replicas) * days;
  // Best practice: keep <= 20 shards per GB of JVM heap (minimum 2 GB)
  const recommendedTotalHeapGb = Math.max(2, Math.ceil(totalShardsAcrossRetention / 20));

  return {
    dailyIndexedGb: Number(dailyIndexedGb.toFixed(2)),
    totalPrimaryGb: Number(totalPrimaryGb.toFixed(2)),
    totalWithReplicasGb: Number(totalWithReplicasGb.toFixed(2)),
    recommendedPrimaryShardsPerDay,
    avgShardSizeGb: Number(avgShardSizeGb.toFixed(2)),
    totalShardsAcrossRetention,
    recommendedTotalHeapGb,
  };
}

/**
 * Extracts flattened Lucene execution phases from an Elasticsearch `_search` `profile` response.
 */
export function parseQueryProfile(profileResponse: {
  profile?: {
    shards?: Array<{
      id: string;
      searches?: Array<{
        query?: Array<{
          type: string;
          description: string;
          time_in_nanos: number;
          breakdown?: Record<string, number>;
          children?: Array<{
            type: string;
            description: string;
            time_in_nanos: number;
            breakdown?: Record<string, number>;
          }>;
        }>;
      }>;
    }>;
  };
}): ProfilePhaseEntry[] {
  const entries: ProfilePhaseEntry[] = [];
  const shards = profileResponse?.profile?.shards || [];

  for (const shard of shards) {
    for (const search of shard.searches || []) {
      for (const q of search.query || []) {
        entries.push({
          shardId: shard.id,
          type: q.type,
          description: q.description,
          timeMs: Number((q.time_in_nanos / 1_000_000).toFixed(3)),
          percentOfMax: 0,
          breakdown: q.breakdown || {},
        });
        for (const child of q.children || []) {
          entries.push({
            shardId: shard.id,
            type: `↳ ${child.type}`,
            description: child.description,
            timeMs: Number((child.time_in_nanos / 1_000_000).toFixed(3)),
            percentOfMax: 0,
            breakdown: child.breakdown || {},
          });
        }
      }
    }
  }

  const maxMs = Math.max(0.001, ...entries.map((e) => e.timeMs));
  return entries
    .map((e) => ({
      ...e,
      percentOfMax: Math.round((e.timeMs / maxMs) * 100),
    }))
    .sort((a, b) => b.timeMs - a.timeMs);
}
