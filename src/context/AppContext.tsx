import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AppPage,
  ChatMessage,
  ClusterConfig,
  ClusterHealth,
  ClusterInfo,
  LlmProviderConfig,
  McpServerConfig,
  RestHistoryEntry,
  RestTab,
  SavedQuery,
} from '../types';
import { EsClient } from '../services/esClient';
import { runCopilotTurn } from '../services/llmClient';
import { getLocalItem, getSessionItem, setLocalItem, setSessionItem } from '../services/storage';

const STORAGE_KEYS = {
  CLUSTERS: 'elastidb.clusters.v1',
  SESSION_CREDS: 'elastidb.session_creds.v1',
  ACTIVE_CLUSTER_ID: 'elastidb.active_cluster_id.v1',
  SAVED_QUERIES: 'elastidb.saved_queries.v1',
  REST_HISTORY: 'elastidb.rest_history.v1',
  LLM_PROVIDERS: 'elastidb.llm_providers.v1',
  ACTIVE_LLM_ID: 'elastidb.active_llm_id.v1',
  MCP_SERVERS: 'elastidb.mcp_servers.v1',
  THEME: 'elastidb.theme.v1',
};

const DEFAULT_SAVED_QUERIES: SavedQuery[] = [
  {
    id: 'q-health',
    name: 'Cluster Health',
    method: 'GET',
    path: '/_cluster/health?pretty',
    body: '',
    tags: ['cluster', 'health'],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'q-cat-indices',
    name: 'List Indices (Verbose)',
    method: 'GET',
    path: '/_cat/indices?v&s=store.size:desc',
    body: '',
    tags: ['indices'],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'q-match-all',
    name: 'Match All (Top 25)',
    method: 'POST',
    path: '/_search',
    body: JSON.stringify({ size: 25, query: { match_all: {} } }, null, 2),
    tags: ['search'],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const DEFAULT_REST_TAB: RestTab = {
  id: 'tab-1',
  title: 'Cluster Health',
  method: 'GET',
  path: '/_cluster/health',
  body: '',
};

interface SessionCredentialMap {
  [clusterId: string]: {
    password?: string;
    apiKey?: string;
    bearerToken?: string;
  };
}

interface AppContextValue {
  ready: boolean;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  activePage: AppPage;
  setActivePage: (page: AppPage) => void;
  selectedIndexForDocs: string;
  setSelectedIndexForDocs: (idx: string) => void;

  // Clusters
  clusters: ClusterConfig[];
  activeCluster: ClusterConfig | null;
  activeClusterId: string | null;
  setActiveClusterId: (id: string | null) => void;
  saveCluster: (cluster: ClusterConfig) => Promise<void>;
  deleteCluster: (id: string) => Promise<void>;
  esClient: EsClient | null;
  clusterHealth: ClusterHealth | null;
  clusterInfo: ClusterInfo | null;
  connectionError: string | null;
  connectionHint: string | null;
  refreshClusterStatus: () => Promise<void>;

  // REST Console & Query Library
  restTabs: RestTab[];
  activeRestTabId: string;
  setActiveRestTabId: (id: string) => void;
  updateRestTab: (id: string, patch: Partial<RestTab>) => void;
  addRestTab: (initial?: Partial<RestTab>) => void;
  closeRestTab: (id: string) => void;
  openInRestConsole: (method: RestTab['method'], path: string, body?: string, title?: string) => void;
  savedQueries: SavedQuery[];
  saveQuery: (query: Omit<SavedQuery, 'id' | 'createdAt'>) => Promise<void>;
  deleteSavedQuery: (id: string) => Promise<void>;
  restHistory: RestHistoryEntry[];
  addRestHistory: (entry: Omit<RestHistoryEntry, 'id' | 'timestamp'>) => Promise<void>;

  // LLM & MCP
  llmProviders: LlmProviderConfig[];
  activeLlmProvider: LlmProviderConfig | null;
  activeLlmProviderId: string | null;
  setActiveLlmProviderId: (id: string | null) => Promise<void>;
  saveLlmProvider: (provider: LlmProviderConfig) => Promise<void>;
  deleteLlmProvider: (id: string) => Promise<void>;
  mcpServers: McpServerConfig[];
  saveMcpServer: (server: McpServerConfig) => Promise<void>;
  deleteMcpServer: (id: string) => Promise<void>;

  // Copilot Chat
  copilotOpen: boolean;
  setCopilotOpen: (open: boolean) => void;
  chatMessages: ChatMessage[];
  chatLoading: boolean;
  sendChatMessage: (text: string) => Promise<void>;
  clearChat: () => void;
  askCopilotWithPrompt: (prompt: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activePage, setActivePage] = useState<AppPage>('dashboard');
  const [selectedIndexForDocs, setSelectedIndexForDocs] = useState<string>('');

  const [clusters, setClusters] = useState<ClusterConfig[]>([]);
  const [activeClusterId, setActiveClusterIdState] = useState<string | null>(null);
  const [clusterHealth, setClusterHealth] = useState<ClusterHealth | null>(null);
  const [clusterInfo, setClusterInfo] = useState<ClusterInfo | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connectionHint, setConnectionHint] = useState<string | null>(null);

  const [restTabs, setRestTabs] = useState<RestTab[]>([DEFAULT_REST_TAB]);
  const [activeRestTabId, setActiveRestTabId] = useState<string>(DEFAULT_REST_TAB.id);
  const [savedQueries, setSavedQueries] = useState<SavedQuery[]>(DEFAULT_SAVED_QUERIES);
  const [restHistory, setRestHistory] = useState<RestHistoryEntry[]>([]);

  const [llmProviders, setLlmProviders] = useState<LlmProviderConfig[]>([]);
  const [activeLlmProviderId, setActiveLlmProviderIdState] = useState<string | null>(null);
  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>([]);

  const [copilotOpen, setCopilotOpen] = useState<boolean>(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState<boolean>(false);

  // Hydrate persisted state
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [
        storedClusters,
        sessionCreds,
        storedActiveClusterId,
        storedSavedQueries,
        storedHistory,
        storedProviders,
        storedActiveLlmId,
        storedMcpServers,
        storedTheme,
      ] = await Promise.all([
        getLocalItem<ClusterConfig[]>(STORAGE_KEYS.CLUSTERS, []),
        getSessionItem<SessionCredentialMap>(STORAGE_KEYS.SESSION_CREDS, {}),
        getLocalItem<string | null>(STORAGE_KEYS.ACTIVE_CLUSTER_ID, null),
        getLocalItem<SavedQuery[]>(STORAGE_KEYS.SAVED_QUERIES, DEFAULT_SAVED_QUERIES),
        getLocalItem<RestHistoryEntry[]>(STORAGE_KEYS.REST_HISTORY, []),
        getLocalItem<LlmProviderConfig[]>(STORAGE_KEYS.LLM_PROVIDERS, []),
        getLocalItem<string | null>(STORAGE_KEYS.ACTIVE_LLM_ID, null),
        getLocalItem<McpServerConfig[]>(STORAGE_KEYS.MCP_SERVERS, []),
        getLocalItem<'dark' | 'light'>(STORAGE_KEYS.THEME, 'dark'),
      ]);

      if (!mounted) return;

      // Merge session-only credentials back in memory
      const hydratedClusters = storedClusters.map((c) => {
        if (!c.sessionOnlyCredentials) return c;
        const sc = sessionCreds[c.id];
        return sc
          ? {
              ...c,
              password: sc.password ?? c.password,
              apiKey: sc.apiKey ?? c.apiKey,
              bearerToken: sc.bearerToken ?? c.bearerToken,
            }
          : c;
      });

      setClusters(hydratedClusters);
      const validClusterId =
        storedActiveClusterId && hydratedClusters.some((c) => c.id === storedActiveClusterId)
          ? storedActiveClusterId
          : hydratedClusters[0]?.id ?? null;
      setActiveClusterIdState(validClusterId);

      setSavedQueries(storedSavedQueries.length > 0 ? storedSavedQueries : DEFAULT_SAVED_QUERIES);
      setRestHistory(storedHistory);
      setLlmProviders(storedProviders);
      const validLlmId =
        storedActiveLlmId && storedProviders.some((p) => p.id === storedActiveLlmId)
          ? storedActiveLlmId
          : storedProviders.find((p) => p.enabled)?.id ?? storedProviders[0]?.id ?? null;
      setActiveLlmProviderIdState(validLlmId);
      setMcpServers(storedMcpServers);
      setTheme(storedTheme);
      document.documentElement.classList.toggle('dark', storedTheme === 'dark');

      // Check hash route from popup launcher
      const hash = window.location.hash.replace(/^#\/?/, '');
      const validPages: AppPage[] = [
        'dashboard',
        'monitoring',
        'nodes',
        'indices',
        'documents',
        'console',
        'architect',
        'templates',
        'snapshots',
        'tasks',
        'settings',
      ];
      if (validPages.includes(hash as AppPage)) {
        setActivePage(hash as AppPage);
      } else if (hash === 'copilot') {
        setCopilotOpen(true);
      }

      setReady(true);
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', next === 'dark');
      void setLocalItem(STORAGE_KEYS.THEME, next);
      return next;
    });
  }, []);

  const activeCluster = useMemo(
    () => clusters.find((c) => c.id === activeClusterId) ?? null,
    [clusters, activeClusterId]
  );

  const esClient = useMemo(
    () => (activeCluster ? new EsClient(activeCluster) : null),
    [activeCluster]
  );

  const refreshClusterStatus = useCallback(async () => {
    if (!esClient) {
      setClusterHealth(null);
      setClusterInfo(null);
      setConnectionError(null);
      setConnectionHint(null);
      return;
    }
    try {
      const { info, health } = await esClient.testConnection();
      setClusterInfo(info);
      setClusterHealth(health);
      setConnectionError(null);
      setConnectionHint(null);
    } catch (err: unknown) {
      const e = err as { message?: string; hint?: string };
      setClusterHealth(null);
      setClusterInfo(null);
      setConnectionError(e?.message || 'Unable to connect to cluster');
      setConnectionHint(e?.hint || null);
    }
  }, [esClient]);

  useEffect(() => {
    if (ready) {
      void refreshClusterStatus();
    }
  }, [ready, activeClusterId, refreshClusterStatus]);

  const setActiveClusterId = useCallback((id: string | null) => {
    setActiveClusterIdState(id);
    void setLocalItem(STORAGE_KEYS.ACTIVE_CLUSTER_ID, id);
  }, []);

  const persistClusters = useCallback(async (next: ClusterConfig[]) => {
    const sessionCreds: SessionCredentialMap = {};
    const localSafe = next.map((c) => {
      if (c.sessionOnlyCredentials) {
        sessionCreds[c.id] = {
          password: c.password,
          apiKey: c.apiKey,
          bearerToken: c.bearerToken,
        };
        return { ...c, password: '', apiKey: '', bearerToken: '' };
      }
      return c;
    });
    await Promise.all([
      setLocalItem(STORAGE_KEYS.CLUSTERS, localSafe),
      setSessionItem(STORAGE_KEYS.SESSION_CREDS, sessionCreds),
    ]);
  }, []);

  const saveCluster = useCallback(
    async (cluster: ClusterConfig) => {
      setClusters((prev) => {
        const exists = prev.some((c) => c.id === cluster.id);
        const next = exists ? prev.map((c) => (c.id === cluster.id ? cluster : c)) : [...prev, cluster];
        void persistClusters(next);
        return next;
      });
      if (!activeClusterId) {
        setActiveClusterIdState(cluster.id);
        void setLocalItem(STORAGE_KEYS.ACTIVE_CLUSTER_ID, cluster.id);
      }
    },
    [activeClusterId, persistClusters]
  );

  const deleteCluster = useCallback(
    async (id: string) => {
      setClusters((prev) => {
        const next = prev.filter((c) => c.id !== id);
        void persistClusters(next);
        if (activeClusterId === id) {
          const fallbackId = next[0]?.id ?? null;
          setActiveClusterIdState(fallbackId);
          void setLocalItem(STORAGE_KEYS.ACTIVE_CLUSTER_ID, fallbackId);
        }
        return next;
      });
    },
    [activeClusterId, persistClusters]
  );

  // REST Console
  const updateRestTab = useCallback((id: string, patch: Partial<RestTab>) => {
    setRestTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const addRestTab = useCallback((initial?: Partial<RestTab>) => {
    const id = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const tab: RestTab = {
      id,
      title: initial?.title || 'New Request',
      method: initial?.method || 'GET',
      path: initial?.path || '/_search',
      body: initial?.body ?? '',
    };
    setRestTabs((prev) => [...prev, tab]);
    setActiveRestTabId(id);
  }, []);

  const closeRestTab = useCallback(
    (id: string) => {
      setRestTabs((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((t) => t.id !== id);
        if (activeRestTabId === id) {
          setActiveRestTabId(next[next.length - 1].id);
        }
        return next;
      });
    },
    [activeRestTabId]
  );

  const openInRestConsole = useCallback(
    (method: RestTab['method'], path: string, body = '', title?: string) => {
      const id = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newTab: RestTab = {
        id,
        title: title || `${method} ${path.slice(0, 24)}`,
        method,
        path,
        body,
      };
      setRestTabs((prev) => [...prev, newTab]);
      setActiveRestTabId(id);
      setActivePage('console');
    },
    []
  );

  const saveQuery = useCallback(async (query: Omit<SavedQuery, 'id' | 'createdAt'>) => {
    const item: SavedQuery = {
      ...query,
      id: `sq-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setSavedQueries((prev) => {
      const next = [item, ...prev];
      void setLocalItem(STORAGE_KEYS.SAVED_QUERIES, next);
      return next;
    });
  }, []);

  const deleteSavedQuery = useCallback(async (id: string) => {
    setSavedQueries((prev) => {
      const next = prev.filter((q) => q.id !== id);
      void setLocalItem(STORAGE_KEYS.SAVED_QUERIES, next);
      return next;
    });
  }, []);

  const addRestHistory = useCallback(
    async (entry: Omit<RestHistoryEntry, 'id' | 'timestamp'>) => {
      const item: RestHistoryEntry = {
        ...entry,
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
      };
      setRestHistory((prev) => {
        const next = [item, ...prev].slice(0, 100);
        void setLocalItem(STORAGE_KEYS.REST_HISTORY, next);
        return next;
      });
    },
    []
  );

  // LLM Providers
  const activeLlmProvider = useMemo(
    () =>
      llmProviders.find((p) => p.id === activeLlmProviderId && p.enabled) ??
      llmProviders.find((p) => p.enabled) ??
      null,
    [llmProviders, activeLlmProviderId]
  );

  const setActiveLlmProviderId = useCallback(async (id: string | null) => {
    setActiveLlmProviderIdState(id);
    await setLocalItem(STORAGE_KEYS.ACTIVE_LLM_ID, id);
  }, []);

  const saveLlmProvider = useCallback(
    async (provider: LlmProviderConfig) => {
      setLlmProviders((prev) => {
        const exists = prev.some((p) => p.id === provider.id);
        const next = exists ? prev.map((p) => (p.id === provider.id ? provider : p)) : [...prev, provider];
        void setLocalItem(STORAGE_KEYS.LLM_PROVIDERS, next);
        return next;
      });
      if (!activeLlmProviderId && provider.enabled) {
        setActiveLlmProviderIdState(provider.id);
        await setLocalItem(STORAGE_KEYS.ACTIVE_LLM_ID, provider.id);
      }
    },
    [activeLlmProviderId]
  );

  const deleteLlmProvider = useCallback(
    async (id: string) => {
      setLlmProviders((prev) => {
        const next = prev.filter((p) => p.id !== id);
        void setLocalItem(STORAGE_KEYS.LLM_PROVIDERS, next);
        if (activeLlmProviderId === id) {
          const fallback = next.find((p) => p.enabled)?.id ?? next[0]?.id ?? null;
          setActiveLlmProviderIdState(fallback);
          void setLocalItem(STORAGE_KEYS.ACTIVE_LLM_ID, fallback);
        }
        return next;
      });
    },
    [activeLlmProviderId]
  );

  // MCP Servers
  const saveMcpServer = useCallback(async (server: McpServerConfig) => {
    setMcpServers((prev) => {
      const exists = prev.some((s) => s.id === server.id);
      const next = exists ? prev.map((s) => (s.id === server.id ? server : s)) : [...prev, server];
      void setLocalItem(STORAGE_KEYS.MCP_SERVERS, next);
      return next;
    });
  }, []);

  const deleteMcpServer = useCallback(async (id: string) => {
    setMcpServers((prev) => {
      const next = prev.filter((s) => s.id !== id);
      void setLocalItem(STORAGE_KEYS.MCP_SERVERS, next);
      return next;
    });
  }, []);

  // Copilot Chat
  const sendChatMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || chatLoading) return;

      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };

      const prevHistory = chatMessages;
      setChatMessages((prev) => [...prev, userMsg]);

      if (!activeLlmProvider) {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `msg-${Date.now()}-a`,
            role: 'assistant',
            content:
              'No active LLM provider is configured yet. Please go to Settings -> LLM Providers to configure OpenAI/GPT, Google Gemini, Anthropic Claude, or a custom OpenAI-compatible endpoint.',
            timestamp: new Date().toISOString(),
            error: 'Missing LLM provider configuration',
          },
        ]);
        return;
      }

      setChatLoading(true);
      try {
        const result = await runCopilotTurn({
          provider: activeLlmProvider,
          cluster: activeCluster,
          mcpServers,
          history: prevHistory,
          userMessage: trimmed,
        });
        const assistantMsg: ChatMessage = {
          id: `msg-${Date.now()}-a`,
          role: 'assistant',
          content: result.content || 'Done.',
          timestamp: new Date().toISOString(),
          toolTraces: result.toolTraces,
          writeSuggestions: result.writeSuggestions,
          readSuggestions: result.readSuggestions,
        };
        setChatMessages((prev) => [...prev, assistantMsg]);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setChatMessages((prev) => [
          ...prev,
          {
            id: `msg-${Date.now()}-err`,
            role: 'assistant',
            content: `Failed to complete request: ${msg}`,
            timestamp: new Date().toISOString(),
            error: msg,
          },
        ]);
      } finally {
        setChatLoading(false);
      }
    },
    [chatLoading, chatMessages, activeLlmProvider, activeCluster, mcpServers]
  );

  const clearChat = useCallback(() => {
    setChatMessages([]);
  }, []);

  const askCopilotWithPrompt = useCallback(
    (prompt: string) => {
      setCopilotOpen(true);
      void sendChatMessage(prompt);
    },
    [sendChatMessage]
  );

  const value: AppContextValue = {
    ready,
    theme,
    toggleTheme,
    activePage,
    setActivePage,
    selectedIndexForDocs,
    setSelectedIndexForDocs,
    clusters,
    activeCluster,
    activeClusterId,
    setActiveClusterId,
    saveCluster,
    deleteCluster,
    esClient,
    clusterHealth,
    clusterInfo,
    connectionError,
    connectionHint,
    refreshClusterStatus,
    restTabs,
    activeRestTabId,
    setActiveRestTabId,
    updateRestTab,
    addRestTab,
    closeRestTab,
    openInRestConsole,
    savedQueries,
    saveQuery,
    deleteSavedQuery,
    restHistory,
    addRestHistory,
    llmProviders,
    activeLlmProvider,
    activeLlmProviderId,
    setActiveLlmProviderId,
    saveLlmProvider,
    deleteLlmProvider,
    mcpServers,
    saveMcpServer,
    deleteMcpServer,
    copilotOpen,
    setCopilotOpen,
    chatMessages,
    chatLoading,
    sendChatMessage,
    clearChat,
    askCopilotWithPrompt,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
