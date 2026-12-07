import React, { useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Database,
  Plug,
  Plus,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  ClusterAuthType,
  ClusterConfig,
  ClusterEnvironment,
  LlmProviderConfig,
  LlmProviderType,
  McpServerConfig,
} from '../types';
import { EsClient } from '../services/esClient';
import { testLlmProvider } from '../services/llmClient';
import { mcpClient } from '../services/mcpClient';

const PROVIDER_DEFAULTS: Record<LlmProviderType, { baseUrl: string; model: string; name: string }> = {
  openai: {
    name: 'OpenAI GPT',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  gemini: {
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  },
  anthropic: {
    name: 'Anthropic Claude',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-3-5-sonnet-latest',
  },
  'openai-compatible': {
    name: 'Custom / Ollama / OpenRouter',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.1',
  },
};

export const SettingsPage: React.FC = () => {
  const {
    clusters,
    activeClusterId,
    setActiveClusterId,
    saveCluster,
    deleteCluster,
    llmProviders,
    activeLlmProviderId,
    setActiveLlmProviderId,
    saveLlmProvider,
    deleteLlmProvider,
    mcpServers,
    saveMcpServer,
    deleteMcpServer,
  } = useApp();

  const [tab, setTab] = useState<'clusters' | 'llm' | 'mcp'>('clusters');

  // Cluster form
  const [cName, setCName] = useState('Local Elasticsearch');
  const [cUrl, setCUrl] = useState('http://localhost:9200');
  const [cEnv, setCEnv] = useState<ClusterEnvironment>('local');
  const [cAuth, setCAuth] = useState<ClusterAuthType>('none');
  const [cUser, setCUser] = useState('');
  const [cPass, setCPass] = useState('');
  const [cApiKey, setCApiKey] = useState('');
  const [cBearer, setCBearer] = useState('');
  const [cSessionOnly, setCSessionOnly] = useState(false);
  const [cReadOnly, setCReadOnly] = useState(false);
  const [cTestMsg, setCTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // LLM form
  const [lType, setLType] = useState<LlmProviderType>('openai');
  const [lName, setLName] = useState(PROVIDER_DEFAULTS.openai.name);
  const [lBaseUrl, setLBaseUrl] = useState(PROVIDER_DEFAULTS.openai.baseUrl);
  const [lModel, setLModel] = useState(PROVIDER_DEFAULTS.openai.model);
  const [lApiKey, setLApiKey] = useState('');
  const [lTestMsg, setLTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // MCP form
  const [mName, setMName] = useState('Elasticsearch MCP');
  const [mUrl, setMUrl] = useState('http://localhost:3100/mcp');
  const [mHeadersText, setMHeadersText] = useState('{}');
  const [mTestMsg, setMTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSaveCluster = async (e: React.FormEvent) => {
    e.preventDefault();
    setCTestMsg(null);
    const id = `cluster-${Date.now()}`;
    const cluster: ClusterConfig = {
      id,
      name: cName.trim() || cUrl.trim(),
      url: cUrl.trim(),
      environment: cEnv,
      authType: cAuth,
      username: cUser.trim() || undefined,
      password: cPass || undefined,
      apiKey: cApiKey.trim() || undefined,
      bearerToken: cBearer.trim() || undefined,
      sessionOnlyCredentials: cSessionOnly,
      readOnlyCluster: cReadOnly,
      createdAt: new Date().toISOString(),
    };
    try {
      const client = new EsClient(cluster);
      const { info, health, engine } = await client.testConnection();
      cluster.version = info.version?.number;
      cluster.engine = engine;
      cluster.lastConnectedAt = new Date().toISOString();
      await saveCluster(cluster);
      setActiveClusterId(cluster.id);
      setCTestMsg({
        ok: true,
        text: `Connected to ${info.cluster_name} (${engine} v${info.version?.number}, status: ${health.status})`,
      });
    } catch (err: unknown) {
      await saveCluster(cluster);
      setActiveClusterId(cluster.id);
      setCTestMsg({
        ok: false,
        text: `Saved cluster, but test failed: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  };

  const handleTestClusterOnly = async () => {
    setCTestMsg(null);
    const temp: ClusterConfig = {
      id: 'temp',
      name: cName,
      url: cUrl.trim(),
      environment: cEnv,
      authType: cAuth,
      username: cUser.trim() || undefined,
      password: cPass || undefined,
      apiKey: cApiKey.trim() || undefined,
      bearerToken: cBearer.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    try {
      const { info, health, engine } = await new EsClient(temp).testConnection();
      setCTestMsg({
        ok: true,
        text: `Connection OK: ${info.cluster_name} (${engine} v${info.version?.number}, ${health.status})`,
      });
    } catch (err: unknown) {
      setCTestMsg({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleLlmTypeChange = (nextType: LlmProviderType) => {
    setLType(nextType);
    setLName(PROVIDER_DEFAULTS[nextType].name);
    setLBaseUrl(PROVIDER_DEFAULTS[nextType].baseUrl);
    setLModel(PROVIDER_DEFAULTS[nextType].model);
  };

  const handleSaveLlm = async (e: React.FormEvent) => {
    e.preventDefault();
    const provider: LlmProviderConfig = {
      id: `llm-${Date.now()}`,
      name: lName.trim() || lType,
      type: lType,
      baseUrl: lBaseUrl.trim(),
      apiKey: lApiKey.trim(),
      model: lModel.trim(),
      temperature: 0.1,
      enabled: true,
    };
    await saveLlmProvider(provider);
    await setActiveLlmProviderId(provider.id);
    setLTestMsg({ ok: true, text: `Saved & activated "${provider.name}" (${provider.model}).` });
  };

  const handleTestLlm = async () => {
    setLTestMsg(null);
    try {
      const reply = await testLlmProvider({
        id: 'test',
        name: lName,
        type: lType,
        baseUrl: lBaseUrl.trim(),
        apiKey: lApiKey.trim(),
        model: lModel.trim(),
        enabled: true,
      });
      setLTestMsg({ ok: true, text: `LLM response OK: "${reply.slice(0, 60)}"` });
    } catch (err: unknown) {
      setLTestMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSaveAndDiscoverMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    setMTestMsg(null);
    let parsedHeaders: Record<string, string> = {};
    try {
      parsedHeaders = mHeadersText.trim() ? JSON.parse(mHeadersText) : {};
    } catch {
      setMTestMsg({ ok: false, text: 'Headers must be valid JSON object.' });
      return;
    }

    const server: McpServerConfig = {
      id: `mcp-${Date.now()}`,
      name: mName.trim() || 'MCP Server',
      url: mUrl.trim(),
      headers: parsedHeaders,
      enabled: true,
      tools: [],
    };

    try {
      const tools = await mcpClient.initializeAndListTools(server);
      server.tools = tools;
      server.lastTestedAt = new Date().toISOString();
      await saveMcpServer(server);
      const allowedCount = tools.filter((t) => t.readOnlyAllowed).length;
      setMTestMsg({
        ok: true,
        text: `Connected! Discovered ${tools.length} tools (${allowedCount} read-only allowed, ${
          tools.length - allowedCount
        } write-blocked).`,
      });
    } catch (err: unknown) {
      server.lastError = err instanceof Error ? err.message : String(err);
      await saveMcpServer(server);
      setMTestMsg({
        ok: false,
        text: `Saved server, discovery error: ${server.lastError}`,
      });
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Settings</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure Elasticsearch clusters, LLM providers (GPT, Gemini, Claude, Ollama), and MCP
          servers
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('clusters')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 ${
            tab === 'clusters'
              ? 'border-cyan-500 text-cyan-600 dark:text-cyan-400'
              : 'border-transparent text-slate-500'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          Clusters ({clusters.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('llm')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 ${
            tab === 'llm'
              ? 'border-cyan-500 text-cyan-600 dark:text-cyan-400'
              : 'border-transparent text-slate-500'
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          LLM Providers ({llmProviders.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('mcp')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 ${
            tab === 'mcp'
              ? 'border-cyan-500 text-cyan-600 dark:text-cyan-400'
              : 'border-transparent text-slate-500'
          }`}
        >
          <Plug className="w-3.5 h-3.5" />
          MCP Servers ({mcpServers.length})
        </button>
      </div>

      {/* CLUSTERS TAB */}
      {tab === 'clusters' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveCluster}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
          >
            <h2 className="text-sm font-semibold">Add Elasticsearch / OpenSearch Cluster</h2>
            <div>
              <label className="block font-medium mb-1">Cluster Name</label>
              <input
                required
                aria-label="Cluster Name"
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Cluster URL</label>
              <input
                required
                aria-label="Cluster URL"
                value={cUrl}
                onChange={(e) => setCUrl(e.target.value)}
                placeholder="http://localhost:9200"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Environment</label>
                <select
                  value={cEnv}
                  onChange={(e) => setCEnv(e.target.value as ClusterEnvironment)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                >
                  <option value="local">Local</option>
                  <option value="dev">Development</option>
                  <option value="staging">Staging</option>
                  <option value="production">Production</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Authentication</label>
                <select
                  value={cAuth}
                  onChange={(e) => setCAuth(e.target.value as ClusterAuthType)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                >
                  <option value="none">None</option>
                  <option value="basic">Basic (Username / Password)</option>
                  <option value="apikey">Elastic API Key</option>
                  <option value="bearer">Bearer Token</option>
                </select>
              </div>
            </div>

            {cAuth === 'basic' && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  value={cUser}
                  onChange={(e) => setCUser(e.target.value)}
                  placeholder="Username"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                />
                <input
                  type="password"
                  value={cPass}
                  onChange={(e) => setCPass(e.target.value)}
                  placeholder="Password"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                />
              </div>
            )}
            {cAuth === 'apikey' && (
              <input
                type="password"
                value={cApiKey}
                onChange={(e) => setCApiKey(e.target.value)}
                placeholder="Base64 API Key"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
            )}
            {cAuth === 'bearer' && (
              <input
                type="password"
                value={cBearer}
                onChange={(e) => setCBearer(e.target.value)}
                placeholder="Bearer token"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
            )}

            <div className="space-y-1.5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cSessionOnly}
                  onChange={(e) => setCSessionOnly(e.target.checked)}
                />
                <span>Session-only credentials (never persist password/keys to disk)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cReadOnly}
                  onChange={(e) => setCReadOnly(e.target.checked)}
                />
                <span>Lock cluster UI as Read-Only</span>
              </label>
            </div>

            {cTestMsg && (
              <div
                className={`rounded-lg border px-3 py-2 flex items-center gap-2 ${
                  cTestMsg.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                }`}
              >
                {cTestMsg.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{cTestMsg.text}</span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleTestClusterOnly()}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
              >
                Test Connection
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Save &amp; Connect
              </button>
            </div>
          </form>

          {/* Saved Clusters */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Saved Clusters</h2>
            {clusters.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
                No clusters added yet.
              </div>
            ) : (
              clusters.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-xl border p-4 flex items-center justify-between gap-3 text-xs ${
                    c.id === activeClusterId
                      ? 'border-cyan-500 bg-cyan-500/5'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{c.name}</span>
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase">
                        {c.environment}
                      </span>
                    </div>
                    <div className="font-mono text-slate-500 truncate">{c.url}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {c.id !== activeClusterId && (
                      <button
                        type="button"
                        onClick={() => setActiveClusterId(c.id)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 text-white font-medium"
                      >
                        Activate
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void deleteCluster(c.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* LLM PROVIDERS TAB */}
      {tab === 'llm' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveLlm}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
          >
            <h2 className="text-sm font-semibold">Configure LLM Provider</h2>
            <div>
              <label className="block font-medium mb-1">Provider Type</label>
              <select
                aria-label="Provider Type"
                value={lType}
                onChange={(e) => handleLlmTypeChange(e.target.value as LlmProviderType)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              >
                <option value="openai">OpenAI (GPT-4o / o3)</option>
                <option value="gemini">Google Gemini</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="openai-compatible">OpenAI-Compatible (Ollama / Groq / OpenRouter)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Display Name</label>
              <input
                required
                aria-label="LLM Display Name"
                value={lName}
                onChange={(e) => setLName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Base URL</label>
              <input
                required
                aria-label="LLM Base URL"
                value={lBaseUrl}
                onChange={(e) => setLBaseUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Model ID</label>
              <input
                required
                aria-label="LLM Model ID"
                value={lModel}
                onChange={(e) => setLModel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">API Key</label>
              <input
                type="password"
                aria-label="LLM API Key"
                value={lApiKey}
                onChange={(e) => setLApiKey(e.target.value)}
                placeholder="sk-... / AIza... (optional for local Ollama)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>

            {lTestMsg && (
              <div
                className={`rounded-lg border px-3 py-2 flex items-center gap-2 ${
                  lTestMsg.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                }`}
              >
                <span>{lTestMsg.text}</span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleTestLlm()}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium"
              >
                Test LLM
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Save Provider
              </button>
            </div>
          </form>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Configured LLM Providers</h2>
            {llmProviders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
                No LLM providers configured yet.
              </div>
            ) : (
              llmProviders.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-xl border p-4 flex items-center justify-between gap-3 text-xs ${
                    p.id === activeLlmProviderId
                      ? 'border-cyan-500 bg-cyan-500/5'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm flex items-center gap-2">
                      {p.name}
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono">
                        {p.model}
                      </span>
                    </div>
                    <div className="font-mono text-slate-500 truncate">{p.baseUrl}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {p.id !== activeLlmProviderId && (
                      <button
                        type="button"
                        onClick={() => void setActiveLlmProviderId(p.id)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 text-white font-medium"
                      >
                        Use
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void deleteLlmProvider(p.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MCP SERVERS TAB */}
      {tab === 'mcp' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveAndDiscoverMcp}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
          >
            <h2 className="text-sm font-semibold">Add MCP Server (Streamable HTTP / JSON-RPC)</h2>
            <p className="text-[11px] text-slate-500">
              Discovered MCP tools are automatically vetted by the Read-Only Guard. Write/mutating
              MCP tools are blocked in chat.
            </p>
            <div>
              <label className="block font-medium mb-1">Server Name</label>
              <input
                required
                aria-label="MCP Server Name"
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">MCP Endpoint URL</label>
              <input
                required
                aria-label="MCP Server URL"
                value={mUrl}
                onChange={(e) => setMUrl(e.target.value)}
                placeholder="http://localhost:3100/mcp"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Custom Headers (JSON)</label>
              <textarea
                rows={3}
                value={mHeadersText}
                onChange={(e) => setMHeadersText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
            </div>

            {mTestMsg && (
              <div
                className={`rounded-lg border px-3 py-2 ${
                  mTestMsg.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                }`}
              >
                {mTestMsg.text}
              </div>
            )}

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Connect &amp; Discover Tools
            </button>
          </form>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Connected MCP Servers</h2>
            {mcpServers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
                No MCP servers connected.
              </div>
            ) : (
              mcpServers.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-sm">{s.name}</div>
                      <div className="font-mono text-slate-500">{s.url}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteMcpServer(s.id)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {s.tools.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-medium text-slate-500">
                        Discovered Tools:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {s.tools.map((t) => (
                          <span
                            key={t.name}
                            title={t.blockReason || t.description || t.name}
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-mono border ${
                              t.readOnlyAllowed
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                                : 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-300 line-through'
                            }`}
                          >
                            <ShieldCheck className="w-2.5 h-2.5" />
                            {t.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
