import React, { useEffect, useMemo, useState } from 'react';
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
  Search,
  Server,
  Settings,
  Terminal,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AppPage } from '../types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

const NAV_COMMANDS: Array<{ id: AppPage; label: string; hint: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard', hint: 'Cluster health & metrics', icon: <Activity className="w-4 h-4" /> },
  { id: 'monitoring', label: 'Resource Monitoring', hint: 'Live CPU, JVM heap, disk & QPS graphs', icon: <LineChart className="w-4 h-4" /> },
  { id: 'nodes', label: 'Nodes & Shards', hint: 'Node stats & shard matrix', icon: <Server className="w-4 h-4" /> },
  { id: 'indices', label: 'Indices', hint: 'Manage indices & mappings', icon: <Database className="w-4 h-4" /> },
  { id: 'documents', label: 'Documents Explorer', hint: 'Search, filter & edit docs', icon: <FileText className="w-4 h-4" /> },
  { id: 'console', label: 'REST Console', hint: 'DevTools API & query library', icon: <Terminal className="w-4 h-4" /> },
  { id: 'architect', label: 'Architect & Dev Lab', hint: 'Sizing audit, schema diff, TS codegen, analyzer & profiler', icon: <Compass className="w-4 h-4" /> },
  { id: 'templates', label: 'Templates & Aliases', hint: 'Index templates & aliases', icon: <Layers className="w-4 h-4" /> },
  { id: 'snapshots', label: 'Snapshots', hint: 'Repositories & backups', icon: <Camera className="w-4 h-4" /> },
  { id: 'tasks', label: 'Running Tasks', hint: 'Monitor & cancel cluster tasks', icon: <ListTodo className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings', hint: 'Clusters, LLMs & MCP servers', icon: <Settings className="w-4 h-4" /> },
];

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const { setActivePage, setCopilotOpen } = useApp();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NAV_COMMANDS;
    return NAV_COMMANDS.filter(
      (c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
    );
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-24 bg-black/60 backdrop-blur-xs px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-2.5">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page or open AI Copilot..."
            className="w-full bg-transparent text-sm outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
          <kbd className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-500">
            ESC
          </kbd>
        </div>
        <div className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
          <button
            type="button"
            onClick={() => {
              setCopilotOpen(true);
              onClose();
            }}
            className="w-full flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400"
          >
            <span className="flex items-center gap-2.5 font-medium">
              <Bot className="w-4 h-4" />
              Open Read-Only AI Copilot
            </span>
            <span className="text-xs opacity-75">Chat &amp; Query Suggestions</span>
          </button>
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActivePage(item.id);
                onClose();
              }}
              className="w-full flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200"
            >
              <span className="flex items-center gap-2.5">
                <span className="text-slate-400">{item.icon}</span>
                <span className="font-medium">{item.label}</span>
              </span>
              <span className="text-xs text-slate-400">{item.hint}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
