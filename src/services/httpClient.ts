export interface HttpRequestOptions {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  useExtensionProxy?: boolean;
}

export interface HttpResponse {
  ok: boolean;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  durationMs: number;
  networkError?: string;
}

export async function performHttpRequest(options: HttpRequestOptions): Promise<HttpResponse> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = options.headers || {};
  const timeoutMs = options.timeoutMs ?? 30000;

  // When running inside a Chrome extension page with a background service worker,
  // optionally proxy through background.js if requested and chrome.runtime.sendMessage is active.
  // Note: Chrome extension pages with host_permissions already bypass CORS directly in fetch(),
  // so direct fetch works cleanly and preserves streaming/error semantics; fallback proxy is available if needed.
  if (
    options.useExtensionProxy &&
    typeof chrome !== 'undefined' &&
    chrome.runtime?.id &&
    typeof chrome.runtime.sendMessage === 'function'
  ) {
    try {
      const proxied = await new Promise<HttpResponse>((resolve, reject) => {
        chrome.runtime.sendMessage(
          {
            type: 'ELASTIDB_PROXY_FETCH',
            url: options.url,
            method,
            headers,
            body: options.body,
            timeoutMs,
          },
          (resp) => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
              return;
            }
            if (!resp) {
              reject(new Error('Empty response from background service worker'));
              return;
            }
            resolve({
              ok: Boolean(resp.ok),
              status: Number(resp.status || 0),
              statusText: String(resp.statusText || ''),
              headers: resp.headers || {},
              body: String(resp.body || ''),
              durationMs: Number(resp.durationMs || 0),
              networkError: resp.error,
            });
          }
        );
      });
      return proxied;
    } catch {
      // Fall through to direct fetch
    }
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(options.url, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : options.body,
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = await res.text();
    const resHeaders: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      resHeaders[k] = v;
    });

    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      headers: resHeaders,
      body: text,
      durationMs: Date.now() - started,
    };
  } catch (err: unknown) {
    clearTimeout(timer);
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      status: 0,
      statusText: 'NetworkError',
      headers: {},
      body: '',
      durationMs: Date.now() - started,
      networkError: msg,
    };
  }
}
