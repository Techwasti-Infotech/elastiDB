import React, { useEffect, useState } from 'react';
import {
  Bot,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CatIndex } from '../types';
import { JsonViewer } from '../components/JsonViewer';

interface DocHit {
  _index: string;
  _id: string;
  _score: number | null;
  _source: Record<string, unknown>;
}

interface FilterRow {
  field: string;
  operator: 'match' | 'term' | 'wildcard' | 'exists';
  value: string;
}

export const DocumentsPage: React.FC = () => {
  const {
    esClient,
    activeCluster,
    selectedIndexForDocs,
    setSelectedIndexForDocs,
    askCopilotWithPrompt,
  } = useApp();

  const [indices, setIndices] = useState<CatIndex[]>([]);
  const [mode, setMode] = useState<'visual' | 'dsl'>('visual');
  const [filters, setFilters] = useState<FilterRow[]>([]);
  const [size, setSize] = useState(25);
  const [dslText, setDslText] = useState(
    JSON.stringify({ size: 25, query: { match_all: {} } }, null, 2)
  );

  const [hits, setHits] = useState<DocHit[]>([]);
  const [totalHits, setTotalHits] = useState<number>(0);
  const [tookMs, setTookMs] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedDoc, setSelectedDoc] = useState<DocHit | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editDocId, setEditDocId] = useState('');
  const [editDocJson, setEditDocJson] = useState('{\n  \n}');

  useEffect(() => {
    if (!esClient) return;
    esClient
      .listIndices()
      .then((list) => {
        setIndices(list);
        if (!selectedIndexForDocs && list.length > 0) {
          const nonHidden = list.find((i) => !i.index.startsWith('.')) || list[0];
          setSelectedIndexForDocs(nonHidden.index);
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCluster?.id]);

  const buildVisualDsl = (): Record<string, unknown> => {
    const activeFilters = filters.filter((f) => f.field.trim());
    if (activeFilters.length === 0) {
      return { size, query: { match_all: {} } };
    }
    const must = activeFilters.map((f) => {
      if (f.operator === 'exists') return { exists: { field: f.field.trim() } };
      if (f.operator === 'term') return { term: { [f.field.trim()]: f.value } };
      if (f.operator === 'wildcard') return { wildcard: { [f.field.trim()]: f.value } };
      return { match: { [f.field.trim()]: f.value } };
    });
    return { size, query: { bool: { must } } };
  };

  const runSearch = async () => {
    if (!esClient) return;
    setLoading(true);
    setError(null);
    try {
      const queryObj = mode === 'visual' ? buildVisualDsl() : JSON.parse(dslText);
      const res = await esClient.searchDocuments(selectedIndexForDocs, queryObj);
      setHits(res.hits?.hits || []);
      const total =
        typeof res.hits?.total === 'number' ? res.hits.total : res.hits?.total?.value ?? 0;
      setTotalHits(total);
      setTookMs(res.took ?? 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (esClient && selectedIndexForDocs) {
      void runSearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIndexForDocs]);

  const handleSaveDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esClient || !selectedIndexForDocs) return;
    setError(null);
    try {
      const source = JSON.parse(editDocJson) as Record<string, unknown>;
      await esClient.indexDocument(selectedIndexForDocs, editDocId || undefined, source);
      setEditorOpen(false);
      await runSearch();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteDocument = async (hit: DocHit) => {
    if (!esClient) return;
    if (!window.confirm(`Delete document "${hit._id}" from "${hit._index}"?`)) return;
    try {
      await esClient.deleteDocument(hit._index, hit._id);
      await runSearch();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(hits, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedIndexForDocs || 'documents'}-export.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns = Array.from(
    new Set(hits.flatMap((h) => Object.keys(h._source || {})))
  ).slice(0, 6);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Documents Explorer
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Query with visual filters or JSON DSL, inspect documents, or export hits
          </p>
        </div>
        <div className="flex items-center gap-2">
          {selectedIndexForDocs && (
            <button
              type="button"
              onClick={() =>
                askCopilotWithPrompt(
                  `Inspect the mapping of "${selectedIndexForDocs}" and suggest useful search or aggregation queries.`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-600 dark:text-cyan-300"
            >
              <Bot className="w-3.5 h-3.5" />
              Ask AI Query Helper
            </button>
          )}
          {!activeCluster?.readOnlyCluster && selectedIndexForDocs && (
            <button
              type="button"
              onClick={() => {
                setEditDocId('');
                setEditDocJson('{\n  "message": "hello"\n}');
                setEditorOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white px-3 py-1.5 text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Document
            </button>
          )}
        </div>
      </div>

      {/* Query Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Target Index"
            value={selectedIndexForDocs}
            onChange={(e) => setSelectedIndexForDocs(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono"
          >
            <option value="">All Indices</option>
            {indices.map((i) => (
              <option key={i.index} value={i.index}>
                {i.index} ({i['docs.count']} docs)
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setMode('visual')}
              className={`px-3 py-1.5 font-medium ${
                mode === 'visual'
                  ? 'bg-cyan-600 text-white'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              Visual Builder
            </button>
            <button
              type="button"
              onClick={() => {
                setDslText(JSON.stringify(buildVisualDsl(), null, 2));
                setMode('dsl');
              }}
              className={`px-3 py-1.5 font-medium ${
                mode === 'dsl'
                  ? 'bg-cyan-600 text-white'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              JSON DSL
            </button>
          </div>

          <input
            type="number"
            min={1}
            max={500}
            value={size}
            onChange={(e) => setSize(Number(e.target.value) || 25)}
            className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            title="Page size"
          />

          <button
            type="button"
            onClick={() => void runSearch()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-1.5 text-xs font-semibold"
          >
            <Search className="w-3.5 h-3.5" />
            {loading ? 'Searching...' : 'Search'}
          </button>

          {hits.length > 0 && (
            <button
              type="button"
              onClick={handleExportJson}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          )}
        </div>

        {mode === 'visual' ? (
          <div className="space-y-2">
            {filters.map((f, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  value={f.field}
                  onChange={(e) =>
                    setFilters((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, field: e.target.value } : r))
                    )
                  }
                  placeholder="Field name (e.g. status)"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                />
                <select
                  value={f.operator}
                  onChange={(e) =>
                    setFilters((prev) =>
                      prev.map((r, i) =>
                        i === idx
                          ? { ...r, operator: e.target.value as FilterRow['operator'] }
                          : r
                      )
                    )
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                >
                  <option value="match">match</option>
                  <option value="term">term</option>
                  <option value="wildcard">wildcard</option>
                  <option value="exists">exists</option>
                </select>
                {f.operator !== 'exists' && (
                  <input
                    value={f.value}
                    onChange={(e) =>
                      setFilters((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r))
                      )
                    }
                    placeholder="Value"
                    className="flex-1 min-w-[140px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                  />
                )}
                <button
                  type="button"
                  onClick={() => setFilters((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1.5 text-slate-400 hover:text-rose-500"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setFilters((prev) => [...prev, { field: '', operator: 'match', value: '' }])
              }
              className="text-xs text-cyan-600 dark:text-cyan-400 hover:underline font-medium"
            >
              + Add Filter Condition
            </button>
          </div>
        ) : (
          <textarea
            rows={6}
            value={dslText}
            onChange={(e) => setDslText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono outline-none focus:border-cyan-500"
          />
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Results Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 flex justify-between">
          <span>
            Showing <strong>{hits.length}</strong> of <strong>{totalHits}</strong> hits
          </span>
          <span>Took {tookMs} ms</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 font-medium">_id</th>
                {columns.map((col) => (
                  <th key={col} className="px-3 py-2 font-medium font-mono">
                    {col}
                  </th>
                ))}
                <th className="px-3 py-2 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {hits.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 2} className="px-4 py-8 text-center text-slate-500">
                    No documents returned.
                  </td>
                </tr>
              ) : (
                hits.map((h) => (
                  <tr
                    key={`${h._index}-${h._id}`}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    onClick={() => setSelectedDoc(h)}
                  >
                    <td className="px-3 py-2 font-mono text-cyan-600 dark:text-cyan-400">
                      {h._id}
                    </td>
                    {columns.map((col) => {
                      const val = h._source?.[col];
                      const text =
                        val === undefined
                          ? ''
                          : typeof val === 'object'
                          ? JSON.stringify(val)
                          : String(val);
                      return (
                        <td key={col} className="px-3 py-2 max-w-[200px] truncate">
                          {text}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        {!activeCluster?.readOnlyCluster && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditDocId(h._id);
                                setEditDocJson(JSON.stringify(h._source, null, 2));
                                setEditorOpen(true);
                              }}
                              title="Edit Document"
                              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteDocument(h)}
                              title="Delete Document"
                              className="p-1 rounded hover:bg-rose-500/10 text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Document Inspector */}
      {selectedDoc && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-semibold">
              {selectedDoc._index} / _doc / {selectedDoc._id}
            </span>
            <button
              type="button"
              onClick={() => setSelectedDoc(null)}
              className="text-xs text-slate-500"
            >
              Close
            </button>
          </div>
          <JsonViewer data={selectedDoc} maxHeight="320px" />
        </div>
      )}

      {/* Add / Edit Document Modal */}
      {editorOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveDocument}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {editDocId ? `Edit Document (${editDocId})` : `Add Document to ${selectedIndexForDocs}`}
              </h2>
              <button type="button" onClick={() => setEditorOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Document ID (optional)</label>
                <input
                  value={editDocId}
                  onChange={(e) => setEditDocId(e.target.value)}
                  placeholder="Auto-generated if left blank"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">JSON Source</label>
                <textarea
                  required
                  rows={9}
                  value={editDocJson}
                  onChange={(e) => setEditDocJson(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
              >
                Save Document
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
