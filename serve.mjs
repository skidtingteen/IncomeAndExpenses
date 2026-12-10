/* Local preview server. Serves docs/ under a subpath so it behaves like
   GitHub Pages at https://user.github.io/<repo>/  ->  http://localhost:8080/app/ */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'docs');
const BASE = '/app';
const PORT = 8080;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (!url.startsWith(BASE)) { res.writeHead(302, { Location: BASE + '/' }); return res.end(); }
  let rel = url.slice(BASE.length) || '/';
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';

  const file = path.join(ROOT, rel);
  if (path.relative(ROOT, file).startsWith('..') || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    return res.end('404');
  }
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => {
  console.log(`Serving docs/ at http://localhost:${PORT}${BASE}/`);
});
