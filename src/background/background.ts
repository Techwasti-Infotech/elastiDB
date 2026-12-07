// ElastiDB MV3 Background Service Worker
// Handles extension action click/tab opening and optional CORS-free proxy fetch for extension contexts.

export interface ProxyFetchPayload {
  type: 'ELASTIDB_PROXY_FETCH';
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface ProxyFetchResult {
  ok: boolean;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  error?: string;
  durationMs: number;
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener(
    (
      message: ProxyFetchPayload | { type: 'ELASTIDB_OPEN_APP'; route?: string },
      _sender,
      sendResponse
    ) => {
      if (message?.type === 'ELASTIDB_OPEN_APP') {
        const target = chrome.runtime.getURL(
          message.route ? `index.html#${message.route}` : 'index.html'
        );
        chrome.tabs.create({ url: target }, () => {
          sendResponse({ ok: true });
        });
        return true;
      }

      if (message?.type === 'ELASTIDB_PROXY_FETCH') {
        const started = Date.now();
        const controller = new AbortController();
        const timeoutMs = message.timeoutMs ?? 30000;
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        fetch(message.url, {
          method: message.method,
          headers: message.headers,
          body: message.body,
          signal: controller.signal,
        })
          .then(async (res) => {
            clearTimeout(timer);
            const text = await res.text();
            const headersObj: Record<string, string> = {};
            res.headers.forEach((v, k) => {
              headersObj[k] = v;
            });
            const result: ProxyFetchResult = {
              ok: res.ok,
              status: res.status,
              statusText: res.statusText,
              headers: headersObj,
              body: text,
              durationMs: Date.now() - started,
            };
            sendResponse(result);
          })
          .catch((err: unknown) => {
            clearTimeout(timer);
            const result: ProxyFetchResult = {
              ok: false,
              status: 0,
              statusText: 'NetworkError',
              headers: {},
              body: '',
              error: err instanceof Error ? err.message : String(err),
              durationMs: Date.now() - started,
            };
            sendResponse(result);
          });

        return true;
      }

      return false;
    }
  );
}
