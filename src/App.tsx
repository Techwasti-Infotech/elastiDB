import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Camera,
  Compass,
  Database,
  FileText,
  Layers,
  LineChart,
  ListTodo,
  Moon,
  Search,
  Server,
  Settings,
  Sun,
  Terminal,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import type { AppPage } from './types';
import { CopilotDrawer } from './components/CopilotDrawer';
import { CommandPalette } from './components/CommandPalette';
import { DashboardPage } from './pages/DashboardPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { NodesShardsPage } from './pages/NodesShardsPage';
import { IndicesPage } from './pages/IndicesPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { RestConsolePage } from './pages/RestConsolePage';
import { TemplatesAliasesPage } from './pages/TemplatesAliasesPage';
import { ArchitectStudioPage } from './pages/ArchitectStudioPage';
import { SnapshotsPage } from './pages/SnapshotsPage';
import { TasksPage } from './pages/TasksPage';
import { SettingsPage } from './pages/SettingsPage';

const NAV_ITEMS: Array<{ id: AppPage; label: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard', icon: <Activity className="w-4 h-4" /> },
  { id: 'monitoring', label: 'Monitoring', icon: <LineChart className="w-4 h-4" /> },
  { id: 'nodes', label: 'Nodes & Shards', icon: <Server className="w-4 h-4" /> },
  { id: 'indices', label: 'Indices', icon: <Database className="w-4 h-4" /> },
  { id: 'documents', label: 'Documents', icon: <FileText className="w-4 h-4" /> },
  { id: 'console', label: 'REST Console', icon: <Terminal className="w-4 h-4" /> },
  { id: 'architect', label: 'Architect Lab', icon: <Compass className="w-4 h-4" /> },
  { id: 'templates', label: 'Templates & Aliases', icon: <Layers className="w-4 h-4" /> },
  { id: 'snapshots', label: 'Snapshots', icon: <Camera className="w-4 h-4" /> },
  { id: 'tasks', label: 'Tasks', icon: <ListTodo className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
];

const Shell: React.FC = () => {
  const {
    ready,
    theme,
    toggleTheme,
    activePage,
    setActivePage,
    clusters,
    activeCluster,
    activeClusterId,
    setActiveClusterId,
    clusterHealth,
    copilotOpen,
    setCopilotOpen,
  } = useApp();

  const [cmdOpen, setCmdOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!ready) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-950 text-slate-300 text-sm">
        Loading ElastiDB Studio...
      </div>
    );
  }

  const envBadgeColor =
    activeCluster?.environment === 'production'
      ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
      : activeCluster?.environment === 'staging'
      ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
      : 'bg-cyan-500/15 text-cyan-500 border-cyan-500/30';

  const healthDot =
    clusterHealth?.status === 'green'
      ? 'bg-emerald-500'
      : clusterHealth?.status === 'yellow'
      ? 'bg-amber-500'
      : clusterHealth?.status === 'red'
      ? 'bg-rose-500'
      : 'bg-slate-400';

  return (
    <div className="h-screen flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Top Bar */}
      <header className="h-13 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-cyan-600 flex items-center justify-center text-white font-bold text-xs shadow-sm">
              E
            </div>
            <span className="font-bold text-sm tracking-tight">ElastiDB</span>
          </div>

          <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

          {/* Cluster Switcher */}
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${healthDot}`} />
            <select
              aria-label="Active Cluster"
              value={activeClusterId || ''}
              onChange={(e) => setActiveClusterId(e.target.value || null)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs font-medium outline-none max-w-[200px]"
            >
              {clusters.length === 0 ? (
                <option value="">No Cluster Connected</option>
              ) : (
                clusters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
            {activeCluster && (
              <span
                className={`hidden md:inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${envBadgeColor}`}
              >
                {activeCluster.environment}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Quick Jump</span>
            <kbd className="rounded bg-slate-200 dark:bg-slate-800 px-1 text-[10px]">Ctrl+K</kbd>
          </button>

          <button
            type="button"
            onClick={() => setCopilotOpen(!copilotOpen)}
            data-testid="toggle-copilot-btn"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              copilotOpen
                ? 'border-cyan-500 bg-cyan-600 text-white'
                : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            AI Copilot
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Sidebar */}
        <nav className="w-52 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex flex-col gap-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`nav-${item.id}`}
              onClick={() => setActivePage(item.id)}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                activePage === item.id
                  ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto p-6 min-w-0">
          {activePage === 'dashboard' && <DashboardPage />}
          {activePage === 'monitoring' && <MonitoringPage />}
          {activePage === 'nodes' && <NodesShardsPage />}
          {activePage === 'indices' && <IndicesPage />}
          {activePage === 'documents' && <DocumentsPage />}
          {activePage === 'console' && <RestConsolePage />}
          {activePage === 'architect' && <ArchitectStudioPage />}
          {activePage === 'templates' && <TemplatesAliasesPage />}
          {activePage === 'snapshots' && <SnapshotsPage />}
          {activePage === 'tasks' && <TasksPage />}
          {activePage === 'settings' && <SettingsPage />}
        </main>

        {/* AI Copilot Drawer */}
        <CopilotDrawer />
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <Shell />
  </AppProvider>
);

export default App;
