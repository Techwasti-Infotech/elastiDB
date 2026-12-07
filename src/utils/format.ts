import type { ClusterConfig } from '../types';
import { buildAuthHeaders, normalizeBaseUrl } from '../services/esClient';

export function formatBytes(bytes: number | string | undefined): string {
  const num = typeof bytes === 'string' ? Number(bytes) : bytes;
  if (num === undefined || num === null || Number.isNaN(num)) return '0 B';
  if (num === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const i = Math.min(Math.floor(Math.log(Math.abs(num)) / Math.log(1024)), units.length - 1);
  const val = num / Math.pow(1024, i);
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatNumber(val: number | string | undefined): string {
  const num = typeof val === 'string' ? Number(val) : val;
  if (num === undefined || num === null || Number.isNaN(num)) return '0';
  return num.toLocaleString();
}

export function formatDurationMs(ms: number | undefined): string {
  if (ms === undefined || Number.isNaN(ms)) return '0 ms';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(2)} s`;
  return `${(ms / 60000).toFixed(1)} m`;
}

export function formatJsonSafe(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function generateCurlSnippet(
  cluster: ClusterConfig | null,
  method: string,
  path: string,
  body?: string
): string {
  const base = cluster ? normalizeBaseUrl(cluster.url) : 'http://localhost:9200';
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${base}${cleanPath}`;
  const parts = [`curl -X ${method.toUpperCase()} "${url}"`];

  if (cluster) {
    const headers = buildAuthHeaders(cluster);
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === 'accept') continue;
      parts.push(`  -H "${k}: ${v}"`);
    }
  } else {
    parts.push('  -H "Content-Type: application/json"');
  }

  if (body && body.trim() && method.toUpperCase() !== 'GET' && method.toUpperCase() !== 'HEAD') {
    const escaped = body.trim().replace(/'/g, `'\\''`);
    parts.push(`  -d '${escaped}'`);
  }

  return parts.join(' \\\n');
}

export function generateFetchSnippet(
  cluster: ClusterConfig | null,
  method: string,
  path: string,
  body?: string
): string {
  const base = cluster ? normalizeBaseUrl(cluster.url) : 'http://localhost:9200';
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${base}${cleanPath}`;
  const headers = cluster ? buildAuthHeaders(cluster) : { 'Content-Type': 'application/json' };
  const hasBody = Boolean(body && body.trim() && method.toUpperCase() !== 'GET' && method.toUpperCase() !== 'HEAD');

  return `const response = await fetch("${url}", {
  method: "${method.toUpperCase()}",
  headers: ${JSON.stringify(headers, null, 4)},${
    hasBody ? `\n  body: ${JSON.stringify(body!.trim())},` : ''
  }
});
const data = await response.json();
console.log(data);`;
}
