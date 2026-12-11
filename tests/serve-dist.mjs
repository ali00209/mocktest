// Minimal static server for the built site, mounted under the Astro base path.
// Used by Playwright's webServer so tests run against the real build output.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../dist/', import.meta.url));
const BASE = '/mocktest';
const PORT = Number(process.env.PORT || 4399);
const HOST = process.env.HOST || '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

async function resolveFile(urlPath) {
  const rel = normalize(decodeURIComponent(urlPath)).replace(/^([/\\])+/, '');
  const candidates = [rel, join(rel, 'index.html')];
  for (const c of candidates) {
    const full = join(ROOT, c);
    if (!full.startsWith(ROOT)) continue;
    try {
      const s = await stat(full);
      if (s.isFile()) return full;
    } catch { /* try next */ }
  }
  return null;
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}`);
  if (url.pathname !== BASE && !url.pathname.startsWith(`${BASE}/`)) {
    res.writeHead(404).end('Not found');
    return;
  }
  const sub = url.pathname.slice(BASE.length) || '/';
  const file = await resolveFile(sub);
  if (!file) {
    const notFound = await readFile(join(ROOT, '404.html')).catch(() => null);
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }).end(notFound ?? 'Not found');
    return;
  }
  const body = await readFile(file);
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(body);
}).listen(PORT, HOST, () => {
  console.log(`Serving dist at http://${HOST}:${PORT}${BASE}/`);
});
