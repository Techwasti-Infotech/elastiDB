import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calculator,
  Check,
  Code2,
  Compass,
  Copy,
  ExternalLink,
  FlaskConical,
  Gauge,
  GitCompare,
  Info,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CatIndex, NodeSummary } from '../types';
import {
  auditClusterArchitecture,
  diffIndexMappings,
  estimateClusterCapacity,
  flattenMappingFields,
  generateTypeScriptInterface,
  parseQueryProfile,
  type ArchitectureFinding,
  type ProfilePhaseEntry,
} from '../services/architectAnalyzer';

type LabTab = 'audit' | 'diff' | 'analyzer' | 'profiler';

export const ArchitectStudioPage: React.FC = () => {
  const {
    esClient,
    activeCluster,
    openInRestConsole,
    askCopilotWithPrompt,
  } = useApp();

  const [tab, setTab] = useState<LabTab>('audit');
  const [indices, setIndices] = useState<CatIndex[]>([]);
  const [nodes, setNodes] = useState<NodeSummary[]>([]);
  const [mappingsByIndex, setMappingsByIndex] = useState<Record<string, Record<string, unknown>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Capacity calculator state
  const [dailyGb, setDailyGb] = useState(25);
  const [retentionDays, setRetentionDays] = useState(30);
  const [replicas, setReplicas] = useState(1);
  const [targetShardGb, setTargetShardGb] = useState(30);
  const [compressionRatio, setCompressionRatio] = useState(0.85);

  // Schema Diff & Codegen state
  const [sourceIdx, setSourceIdx] = useState('');
  const [targetIdx, setTargetIdx] = useState('');
  const [copiedTs, setCopiedTs] = useState(false);

  // Analyzer Workbench state
  const [analyzeIndex, setAnalyzeIndex] = useState('');
  const [analyzeField, setAnalyzeField] = useState('');
  const [analyzerName, setAnalyzerName] = useState('standard');
  const [analyzeInput, setAnalyzeInput] = useState(
    'ElastiDB: Fast Elasticsearch & OpenSearch-2026 Debugging!'
  );
  const [tokens, setTokens] = useState<
    Array<{ token: string; start_offset: number; end_offset: number; type: string; position: number }>
  >([]);
  const [analyzing, setAnalyzing] = useState(false);

  // Query Profiler state
  const [profileIndex, setProfileIndex] = useState('');
  const [profileQuery, setProfileQuery] = useState(
    JSON.stringify({ query: { match_all: {} } }, null, 2)
  );
  const [profilePhases, setProfilePhases] = useState<ProfilePhaseEntry[]>([]);
  const [profileTookMs, setProfileTookMs] = useState<number | null>(null);
  const [profiling, setProfiling] = useState(false);

  const loadMetadata = async () => {
    if (!esClient) return;
    setLoading(true);
    setError(null);
    try {
      const [idxList, nodeList, allMappings] = await Promise.all([
        esClient.listIndices(),
        esClient.listNodes().catch(() => []),
        esClient.getAllMappings().catch(() => ({})),
      ]);
      setIndices(idxList);
      setNodes(nodeList);
      setMappingsByIndex(allMappings);

      const userIdx = idxList.filter((i) => !i.index.startsWith('.'));
      if (userIdx.length > 0) {
        if (!sourceIdx) setSourceIdx(userIdx[0].index);
        if (!targetIdx) setTargetIdx((userIdx[1] || userIdx[0]).index);
        if (!profileIndex) setProfileIndex(userIdx[0].index);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMetadata();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCluster?.id]);

  const findings: ArchitectureFinding[] = useMemo(() => {
    return auditClusterArchitecture({
      indices,
      mappingsByIndex,
      nodes,
      environment: activeCluster?.environment || 'local',
    });
  }, [indices, mappingsByIndex, nodes, activeCluster?.environment]);

  const capacity = useMemo(
    () =>
      estimateClusterCapacity({
        dailyIngestionGb: dailyGb,
        retentionDays,
        replicas,
        targetShardSizeGb: targetShardGb,
        compressionRatio,
      }),
    [dailyGb, retentionDays, replicas, targetShardGb, compressionRatio]
  );

  const sourceFields = useMemo(() => {
    if (!sourceIdx || !mappingsByIndex[sourceIdx]) return [];
    return flattenMappingFields(mappingsByIndex[sourceIdx], sourceIdx);
  }, [sourceIdx, mappingsByIndex]);

  const targetFields = useMemo(() => {
    if (!targetIdx || !mappingsByIndex[targetIdx]) return [];
    return flattenMappingFields(mappingsByIndex[targetIdx], targetIdx);
  }, [targetIdx, mappingsByIndex]);

  const diffItems = useMemo(
    () => diffIndexMappings(sourceFields, targetFields),
    [sourceFields, targetFields]
  );

  const tsInterface = useMemo(
    () => generateTypeScriptInterface(sourceIdx || 'document', sourceFields),
    [sourceIdx, sourceFields]
  );

  const handleCopyTs = async () => {
    try {
      await navigator.clipboard.writeText(tsInterface);
      setCopiedTs(true);
      setTimeout(() => setCopiedTs(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleRunAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esClient || !analyzeInput.trim()) return;
    setAnalyzing(true);
    setError(null);
    try {
      const res = await esClient.analyzeText({
        indexName: analyzeIndex || undefined,
        field: analyzeIndex && analyzeField ? analyzeField : undefined,
        analyzer: !(analyzeIndex && analyzeField) ? analyzerName : undefined,
        text: analyzeInput,
      });
      setTokens(res.tokens || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRunProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esClient) return;
    setProfiling(true);
    setError(null);
    try {
      const parsed = JSON.parse(profileQuery) as Record<string, unknown>;
      const res = await esClient.profileSearch(profileIndex, parsed);
      setProfileTookMs(typeof res.took === 'number' ? res.took : null);
      setProfilePhases(parseQueryProfile(res as Parameters<typeof parseQueryProfile>[0]));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setProfiling(false);
    }
  };

  const userIndices = indices.filter((i) => !i.index.startsWith('.'));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Compass className="w-5 h-5 text-cyan-500" />
            Architect &amp; Developer Lab
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Deterministic cluster sizing audit, schema diff &amp; TypeScript codegen, text
            analyzer debugger, and Lucene query profiler
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadMetadata()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Metadata
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800">
        {(
          [
            {
              id: 'audit',
              label: `Architecture Audit & Sizing (${findings.length})`,
              icon: <ShieldAlert className="w-3.5 h-3.5" />,
            },
            {
              id: 'diff',
              label: 'Schema Diff & TS Codegen',
              icon: <GitCompare className="w-3.5 h-3.5" />,
            },
            {
              id: 'analyzer',
              label: 'Text Analyzer Workbench',
              icon: <FlaskConical className="w-3.5 h-3.5" />,
            },
            {
              id: 'profiler',
              label: 'Query Profiler',
              icon: <Gauge className="w-3.5 h-3.5" />,
            },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`lab-tab-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition ${
              tab === t.id
                ? 'border-cyan-500 text-cyan-600 dark:text-cyan-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: ARCHITECTURE AUDIT & CAPACITY CALCULATOR */}
      {tab === 'audit' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Live Cluster Architecture Findings</h2>
              <button
                type="button"
                onClick={() =>
                  askCopilotWithPrompt(
                    'Run audit_cluster_architecture and summarize the top sharding, availability, and mapping risks.'
                  )
                }
                className="inline-flex items-center gap-1.5 text-xs text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
              >
                <Bot className="w-3.5 h-3.5" />
                Review Findings with AI
              </button>
            </div>

            {findings.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-6 text-xs text-emerald-700 dark:text-emerald-300">
                No architectural warnings detected across {userIndices.length} user indices.
              </div>
            ) : (
              findings.map((f) => (
                <div
                  key={f.id}
                  data-testid={`audit-finding-${f.id}`}
                  className={`rounded-xl border p-4 space-y-2 text-xs ${
                    f.severity === 'critical'
                      ? 'border-rose-500/40 bg-rose-500/5'
                      : f.severity === 'warning'
                      ? 'border-amber-500/40 bg-amber-500/5'
                      : 'border-cyan-500/30 bg-cyan-500/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      {f.severity === 'info' ? (
                        <Info className="w-4 h-4 text-cyan-500" />
                      ) : (
                        <AlertTriangle
                          className={`w-4 h-4 ${
                            f.severity === 'critical' ? 'text-rose-500' : 'text-amber-500'
                          }`}
                        />
                      )}
                      <span>{f.title}</span>
                    </div>
                    <span className="rounded px-2 py-0.5 text-[10px] font-bold uppercase bg-slate-900/10 dark:bg-white/10">
                      {f.severity} · {f.category}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">
                    <strong>Observed:</strong> {f.observation}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    <strong>Recommendation:</strong> {f.recommendation}
                  </p>
                  {f.suggestedRest && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          openInRestConsole(
                            f.suggestedRest!.method,
                            f.suggestedRest!.path,
                            f.suggestedRest!.body || '',
                            f.title
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium hover:border-cyan-500"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Open Suggested Fix in REST Console
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Capacity & Shard Sizing Calculator */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 h-fit">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-cyan-500" />
              <h2 className="text-sm font-semibold">Shard &amp; Capacity Planner</h2>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-500 mb-1">Daily Ingestion (GB)</label>
                  <input
                    type="number"
                    min={0.1}
                    step="any"
                    value={dailyGb}
                    onChange={(e) => setDailyGb(Number(e.target.value) || 1)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Retention (Days)</label>
                  <input
                    type="number"
                    min={1}
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value) || 1)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-500 mb-1">Replicas</label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={replicas}
                    onChange={(e) => setReplicas(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Target Shard GB</label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={targetShardGb}
                    onChange={(e) => setTargetShardGb(Number(e.target.value) || 30)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Index Factor</label>
                  <input
                    type="number"
                    min={0.2}
                    max={2}
                    step="0.05"
                    value={compressionRatio}
                    onChange={(e) => setCompressionRatio(Number(e.target.value) || 0.85)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Primary Shards / Day:</span>
                <strong data-testid="calc-primary-shards" className="text-cyan-600 dark:text-cyan-400">
                  {capacity.recommendedPrimaryShardsPerDay} ({capacity.avgShardSizeGb} GB/shard)
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Shards (Retention):</span>
                <strong>{capacity.totalShardsAcrossRetention} shards</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Disk (w/ Replicas):</span>
                <strong>{capacity.totalWithReplicasGb} GB</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Min Recommended JVM Heap:</span>
                <strong>{capacity.recommendedTotalHeapGb} GB</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SCHEMA DIFF & TYPESCRIPT CODEGEN */}
      {tab === 'diff' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Source Index (Codegen &amp; Base)</label>
                <select
                  aria-label="Source Index"
                  value={sourceIdx}
                  onChange={(e) => setSourceIdx(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono"
                >
                  {userIndices.map((i) => (
                    <option key={i.index} value={i.index}>
                      {i.index}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Target Index (Compare To)</label>
                <select
                  aria-label="Target Index"
                  value={targetIdx}
                  onChange={(e) => setTargetIdx(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono"
                >
                  {userIndices.map((i) => (
                    <option key={i.index} value={i.index}>
                      {i.index}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[420px] border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/70 text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-3 py-2 font-medium">Field Path</th>
                    <th className="px-3 py-2 font-medium">Diff</th>
                    <th className="px-3 py-2 font-medium">Source → Target</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {diffItems.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-slate-500">
                        No mapped fields available to compare.
                      </td>
                    </tr>
                  ) : (
                    diffItems.map((d) => (
                      <tr key={d.path} className={d.breaking ? 'bg-rose-500/5' : ''}>
                        <td className="px-3 py-2 font-mono">{d.path}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              d.status === 'added'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : d.status === 'removed' || d.breaking
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : d.status === 'changed'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {d.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {d.sourceType || '-'} → {d.targetType || '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* TypeScript Interface Codegen */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Code2 className="w-4 h-4 text-cyan-500" />
                Generated TypeScript Interface ({sourceIdx || 'index'})
              </div>
              <button
                type="button"
                onClick={() => void handleCopyTs()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs"
              >
                {copiedTs ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedTs ? 'Copied' : 'Copy TS'}
              </button>
            </div>
            <pre
              data-testid="generated-ts-code"
              className="rounded-lg bg-slate-950 text-cyan-200 p-4 text-xs font-mono overflow-auto max-h-[420px] whitespace-pre"
            >
              {tsInterface}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 3: TEXT ANALYZER WORKBENCH */}
      {tab === 'analyzer' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <form onSubmit={handleRunAnalyze} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Index (optional)</label>
                <select
                  aria-label="Analyze Index"
                  value={analyzeIndex}
                  onChange={(e) => setAnalyzeIndex(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                >
                  <option value="">Cluster-level analyzer</option>
                  {userIndices.map((i) => (
                    <option key={i.index} value={i.index}>
                      {i.index}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Field (if index selected)</label>
                <input
                  value={analyzeField}
                  onChange={(e) => setAnalyzeField(e.target.value)}
                  placeholder="e.g. message"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Analyzer (fallback)</label>
                <select
                  value={analyzerName}
                  onChange={(e) => setAnalyzerName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                >
                  <option value="standard">standard</option>
                  <option value="english">english</option>
                  <option value="simple">simple</option>
                  <option value="whitespace">whitespace</option>
                  <option value="keyword">keyword</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Sample Text to Tokenize</label>
              <textarea
                rows={2}
                aria-label="Sample Text"
                value={analyzeInput}
                onChange={(e) => setAnalyzeInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={analyzing || !esClient}
              className="rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-2 font-semibold"
            >
              {analyzing ? 'Analyzing...' : 'Inspect Tokens (_analyze)'}
            </button>
          </form>

          {tokens.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold">
                Produced {tokens.length} token{tokens.length === 1 ? '' : 's'}
              </div>
              <div className="flex flex-wrap gap-2" data-testid="analyzer-tokens">
                {tokens.map((t, idx) => (
                  <div
                    key={`${t.token}-${t.position}-${idx}`}
                    className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-xs"
                  >
                    <div className="font-mono font-bold text-cyan-700 dark:text-cyan-300">
                      {t.token}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      pos {t.position} · [{t.start_offset}:{t.end_offset}] · {t.type}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: QUERY PROFILER */}
      {tab === 'profiler' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleRunProfile}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <select
                aria-label="Profile Target Index"
                value={profileIndex}
                onChange={(e) => setProfileIndex(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono"
              >
                <option value="">All Indices</option>
                {userIndices.map((i) => (
                  <option key={i.index} value={i.index}>
                    {i.index}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={profiling || !esClient}
                className="rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-1.5 font-semibold"
              >
                {profiling ? 'Profiling...' : 'Run Query Profiler'}
              </button>
            </div>
            <textarea
              rows={10}
              aria-label="Profile Query JSON"
              value={profileQuery}
              onChange={(e) => setProfileQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono"
            />
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-sm">Lucene Execution Breakdown</span>
              {profileTookMs !== null && (
                <span className="text-slate-500">Total Search Took: {profileTookMs} ms</span>
              )}
            </div>
            {profilePhases.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Run a query with the profiler to inspect per-shard Lucene execution timings.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto" data-testid="profile-results">
                {profilePhases.map((p, idx) => (
                  <div
                    key={`${p.shardId}-${p.type}-${idx}`}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                        {p.type}
                      </span>
                      <span className="font-mono font-bold">{p.timeMs} ms</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-cyan-500 rounded-full"
                        style={{ width: `${Math.max(4, p.percentOfMax)}%` }}
                      />
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 truncate">
                      [{p.shardId}] {p.description}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
