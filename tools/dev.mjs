// Local preview: npm run dev (reads .env)  →  http://localhost:4173
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../site', import.meta.url));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml' };
const routes = ['login', 'callback', 'me', 'invites', 'live', 'event', 'admin', 'site', 'members', 'feedback', 'ballot'];
const port = process.env.PORT ?? 4173;

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    if (path.startsWith('/api/')) {
      const name = path.slice(5);
      if (!routes.includes(name)) { res.writeHead(404); return res.end(); }
      return await (await import(`../api/${name}.js`)).default(req, res);
    }
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(root + sep)) { res.writeHead(404); return res.end(); }
    if (path !== '/' && !path.includes('.') || path.startsWith('/embed/')) return await (await import('../api/page.js')).default(req, res); // like the rewrite in vercel.json
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch (e) {
    res.writeHead(e.code === 'ENOENT' ? 404 : 500); res.end();
    if (e.code !== 'ENOENT') console.error(e);
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
