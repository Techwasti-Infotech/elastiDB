import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { Bot, Database, ExternalLink, Settings, Terminal } from 'lucide-react';
import '../index.css';
import type { ClusterConfig } from '../types';
import { getLocalItem } from '../services/storage';

const PopupApp: React.FC = () => {
  const [clusters, setClusters] = useState<ClusterConfig[]>([]);

  useEffect(() => {
    void getLocalItem<ClusterConfig[]>('elastidb.clusters.v1', []).then(setClusters);
  }, []);

  const openRoute = (route?: string) => {
    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.runtime?.getURL) {
      const url = chrome.runtime.getURL(route ? `index.html#${route}` : 'index.html');
      chrome.tabs.create({ url });
      window.close();
    } else {
      window.open(route ? `index.html#${route}` : 'index.html', '_blank');
    }
  };

  return (
    <div className="p-4 space-y-4 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-cyan-600 flex items-center justify-center font-bold text-xs">
            E
          </div>
          <div>
            <div className="text-sm font-bold">ElastiDB Studio</div>
            <div className="text-[11px] text-slate-400">
              {clusters.length} cluster{clusters.length === 1 ? '' : 's'} configured
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => openRoute('dashboard')}
          className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 px-2.5 py-1.5 text-xs font-semibold text-white"
        >
          Open <ExternalLink className="w-3 h-3" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <button
          type="button"
          onClick={() => openRoute('indices')}
          className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 hover:border-cyan-500/50 p-2.5 text-left"
        >
          <Database className="w-4 h-4 text-cyan-400" />
          <span>Indices</span>
        </button>
        <button
          type="button"
          onClick={() => openRoute('console')}
          className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 hover:border-cyan-500/50 p-2.5 text-left"
        >
          <Terminal className="w-4 h-4 text-emerald-400" />
          <span>REST Console</span>
        </button>
        <button
          type="button"
          onClick={() => openRoute('copilot')}
          className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 hover:border-cyan-500/50 p-2.5 text-left"
        >
          <Bot className="w-4 h-4 text-indigo-400" />
          <span>AI Copilot</span>
        </button>
        <button
          type="button"
          onClick={() => openRoute('settings')}
          className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 hover:border-cyan-500/50 p-2.5 text-left"
        >
          <Settings className="w-4 h-4 text-amber-400" />
          <span>Settings</span>
        </button>
      </div>
    </div>
  );
};

ReactDOM.createRoot(document.getElementById('popup-root')!).render(
  <React.StrictMode>
    <PopupApp />
  </React.StrictMode>
);
