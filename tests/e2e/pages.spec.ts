import { test, expect } from '@playwright/test';
import http from 'http';
import fs from 'fs';
import path from 'path';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
};

function createDocsServer() {
  const docsRoot = path.resolve(process.cwd(), 'docs');
  return http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const fullPath = path.resolve(docsRoot, rel);
    if (!fullPath.startsWith(docsRoot) || !fs.existsSync(fullPath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    fs.createReadStream(fullPath).pipe(res);
  });
}

test.describe('GitHub Pages Documentation Site', () => {
  let server: http.Server;
  let port: number;

  test.beforeAll(async () => {
    server = createDocsServer();
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as { port: number }).port;
  });

  test.afterAll(() => {
    server?.close();
  });

  test('all documentation pages load with valid screenshots, theme toggle, and zero errors', async ({
    browser,
  }) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    const pages = [
      'index.html',
      'guide.html',
      'architecture.html',
      'contributing.html',
      'publishing.html',
      'privacy.html',
    ];

    for (const docPage of pages) {
      const resp = await page.goto(`http://127.0.0.1:${port}/${docPage}`);
      expect(resp?.status()).toBe(200);
      await expect(page.locator('h1')).toBeVisible();

      // Verify every embedded screenshot loaded cleanly
      const brokenImages = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('img[src]'));
        return imgs
          .filter((img) => !img.complete || img.naturalWidth === 0)
          .map((img) => img.getAttribute('src'));
      });
      expect(brokenImages).toEqual([]);
    }

    // Verify theme toggle works on index.html
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await page.locator('#theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/light/);

    expect(errors).toEqual([]);
    await page.close();
  });
});
