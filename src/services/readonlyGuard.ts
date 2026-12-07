import type { McpToolSchema } from '../types';

export interface ReadOnlyCheckResult {
  allowed: boolean;
  classification: 'read' | 'write';
  reason: string;
  normalizedMethod: string;
  normalizedPath: string;
}

// Explicit allowlist of safe read-only POST endpoints in Elasticsearch / OpenSearch.
// Any POST outside this exact list is treated as a mutating/write operation and blocked.
const SAFE_READONLY_POST_PATH_PATTERNS: RegExp[] = [
  /^\/?(?:[^/]+\/)?_search(?:\/template)?$/,
  /^\/?(?:[^/]+\/)?_msearch(?:\/template)?$/,
  /^\/?(?:[^/]+\/)?_count$/,
  /^\/?(?:[^/]+\/)?_validate\/query$/,
  /^\/?(?:[^/]+\/)?_explain(?:\/[^/]+)?$/,
  /^\/?(?:[^/]+\/)?_analyze$/,
  /^\/?(?:[^/]+\/)?_field_caps$/,
  /^\/?(?:[^/]+\/)?_render\/search\/template$/,
  /^\/?(?:[^/]+\/)?_terms_enum$/,
  /^\/?(?:[^/]+\/)?_search_shards$/,
  /^\/?_sql$/,
  /^\/?(?:[^/]+\/)?_eql\/search$/,
  /^\/?(?:[^/]+\/)?_knn_search$/,
  /^\/?_mget$/,
  /^\/?[^/]+\/_mget$/,
];

// Explicit write/mutating path segments that must NEVER be executed via GET/POST from chat,
// even if someone attempts path tricks or non-standard parameters.
const FORBIDDEN_WRITE_PATH_SEGMENTS: RegExp[] = [
  /_bulk/i,
  /_update/i,
  /_delete_by_query/i,
  /_update_by_query/i,
  /_reindex/i,
  /_reroute/i,
  /_flush/i,
  /_forcemerge/i,
  /_refresh/i,
  /_close/i,
  /_open/i,
  /_freeze/i,
  /_unfreeze/i,
  /_shrink/i,
  /_split/i,
  /_clone/i,
  /_rollover/i,
  /_snapshot/i,
  /_restore/i,
  /_aliases/i,
  /_cache\/clear/i,
  /_tasks\/.*\/_cancel/i,
  /_cancel/i,
  /_ingest\/pipeline/i,
  /_scripts/i,
  /_security/i,
  /_ilm/i,
  /_slm/i,
  /_transform/i,
  /_watcher/i,
  /_create/i,
  /_doc/i,
];

const WRITE_TOOL_NAME_KEYWORDS = [
  'create',
  'put',
  'post',
  'update',
  'upsert',
  'delete',
  'remove',
  'drop',
  'insert',
  'index_doc',
  'index_document',
  'bulk',
  'reindex',
  'reroute',
  'close',
  'open',
  'freeze',
  'unfreeze',
  'forcemerge',
  'shrink',
  'split',
  'rollover',
  'snapshot',
  'restore',
  'cancel',
  'kill',
  'flush',
  'clear',
  'mutate',
  'patch',
  'alter',
  'write',
  'exec',
  'execute',
  'modify',
  'set_',
  'add_',
];

const READ_TOOL_ALLOW_PREFIXES = [
  'get_',
  'list_',
  'read_',
  'search',
  'query',
  'find_',
  'inspect_',
  'describe_',
  'explain_',
  'count',
  'cat_',
  'health',
  'stats',
  'mapping',
  'settings',
];

function sanitizePath(rawPath: string): { pathOnly: string; fullNormalized: string } {
  const trimmed = (rawPath || '').trim();
  const withoutOrigin = trimmed.replace(/^https?:\/\/[^/]+/i, '');
  const [pathPart] = withoutOrigin.split('?');
  // Collapse duplicate slashes and resolve simple dot segments
  const parts = pathPart.split('/').filter((seg) => seg !== '' && seg !== '.');
  const resolved: string[] = [];
  for (const seg of parts) {
    if (seg === '..') {
      resolved.pop();
    } else {
      resolved.push(seg);
    }
  }
  const normalized = '/' + resolved.join('/');
  return {
    pathOnly: normalized,
    fullNormalized: withoutOrigin.startsWith('/') ? withoutOrigin : '/' + withoutOrigin,
  };
}

/**
 * Strictly validates whether an Elasticsearch HTTP request is read-only and safe
 * to execute autonomously from the AI Copilot / Chat window.
 */
export function validateReadOnlyEsRequest(
  method: string,
  path: string,
  body?: string
): ReadOnlyCheckResult {
  const normalizedMethod = (method || 'GET').trim().toUpperCase();
  const { pathOnly } = sanitizePath(path);

  // Never allow mutating HTTP methods
  if (
    normalizedMethod === 'PUT' ||
    normalizedMethod === 'DELETE' ||
    normalizedMethod === 'PATCH'
  ) {
    return {
      allowed: false,
      classification: 'write',
      normalizedMethod,
      normalizedPath: pathOnly,
      reason: `HTTP ${normalizedMethod} is a write/mutating operation and is strictly blocked in the AI chat window. Use the generated query suggestion in the REST Console to review and run it manually.`,
    };
  }

  if (normalizedMethod !== 'GET' && normalizedMethod !== 'HEAD' && normalizedMethod !== 'POST') {
    return {
      allowed: false,
      classification: 'write',
      normalizedMethod,
      normalizedPath: pathOnly,
      reason: `HTTP method "${normalizedMethod}" is not permitted in read-only chat mode.`,
    };
  }

  // Check explicitly forbidden mutating path segments regardless of method
  for (const forbidden of FORBIDDEN_WRITE_PATH_SEGMENTS) {
    if (forbidden.test(pathOnly)) {
      return {
        allowed: false,
        classification: 'write',
        normalizedMethod,
        normalizedPath: pathOnly,
        reason: `Endpoint "${pathOnly}" performs or targets a mutating/administrative action and is blocked in read-only chat mode.`,
      };
    }
  }

  if (normalizedMethod === 'GET' || normalizedMethod === 'HEAD') {
    return {
      allowed: true,
      classification: 'read',
      normalizedMethod,
      normalizedPath: pathOnly,
      reason: `${normalizedMethod} on "${pathOnly}" is a safe read-only query.`,
    };
  }

  // Method is POST: must match explicit read-only POST endpoint allowlist
  const matchesSafePost = SAFE_READONLY_POST_PATH_PATTERNS.some((re) => re.test(pathOnly));
  if (!matchesSafePost) {
    return {
      allowed: false,
      classification: 'write',
      normalizedMethod,
      normalizedPath: pathOnly,
      reason: `POST to "${pathOnly}" is not in the read-only query allowlist (such as _search, _msearch, _count, _explain, _validate/query, _analyze, _field_caps, _sql). Write operations are blocked in chat.`,
    };
  }

  // Extra defense: check _sql body does not contain mutating statements if someone passes DDL/DML
  if (pathOnly === '/_sql' && body) {
    const trimmedSql = body.trim();
    if (/["']query["']\s*:\s*["']\s*(INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|TRUNCATE)\b/i.test(trimmedSql)) {
      return {
        allowed: false,
        classification: 'write',
        normalizedMethod,
        normalizedPath: pathOnly,
        reason: 'SQL write/DDL statements are blocked in read-only chat mode.',
      };
    }
  }

  return {
    allowed: true,
    classification: 'read',
    normalizedMethod,
    normalizedPath: pathOnly,
    reason: `POST to "${pathOnly}" is an allowlisted read-only query endpoint.`,
  };
}

/**
 * Classifies an MCP tool as read-only safe or write/blocked.
 */
export function classifyMcpToolReadOnly(tool: {
  name: string;
  description?: string;
  annotations?: McpToolSchema['annotations'];
}): { readOnlyAllowed: boolean; blockReason?: string } {
  const nameLower = tool.name.toLowerCase();
  const descLower = (tool.description || '').toLowerCase();

  // Explicit destructive annotation -> block
  if (tool.annotations?.destructiveHint === true) {
    return {
      readOnlyAllowed: false,
      blockReason: `MCP tool "${tool.name}" has destructiveHint=true and is blocked in read-only chat mode.`,
    };
  }

  // Name contains clear write/mutation verbs -> block unless strictly read-prefixed & annotated readOnlyHint
  for (const kw of WRITE_TOOL_NAME_KEYWORDS) {
    // Match whole word or underscore-delimited segment
    const pattern = new RegExp(`(^|[_\\-.])${kw.replace(/_$/, '')}([_\\-.]|$)`, 'i');
    if (pattern.test(nameLower) || nameLower.includes(kw)) {
      // Edge case: e.g. "get_index_settings" doesn't match "index_doc"; "execute_readonly" might if "execute" is checked
      if (nameLower.includes('readonly') || nameLower.includes('read_only')) {
        continue;
      }
      return {
        readOnlyAllowed: false,
        blockReason: `MCP tool "${tool.name}" appears to perform a write/mutating operation ("${kw}") and is disabled in read-only chat mode.`,
      };
    }
  }

  if (tool.annotations?.readOnlyHint === true) {
    return { readOnlyAllowed: true };
  }

  if (tool.annotations?.readOnlyHint === false) {
    return {
      readOnlyAllowed: false,
      blockReason: `MCP tool "${tool.name}" declares readOnlyHint=false and is disabled in read-only chat mode.`,
    };
  }

  // If no explicit annotations, allow only if name/description clearly indicates read-only
  const looksLikeRead =
    READ_TOOL_ALLOW_PREFIXES.some((p) => nameLower.startsWith(p) || nameLower.includes(p)) ||
    /\b(read[- ]only|inspect|list|fetch|search|query|describe)\b/i.test(descLower);

  if (!looksLikeRead) {
    return {
      readOnlyAllowed: false,
      blockReason: `MCP tool "${tool.name}" lacks readOnlyHint=true and does not clearly identify as a read-only tool; blocked by default-deny safety policy.`,
    };
  }

  return { readOnlyAllowed: true };
}
