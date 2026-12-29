// The site with its functions and a database in memory, for the tests. Also to try it: node tests/server.js 8080
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as likes from '../functions/api/likes.js';

export const root = fileURLToPath(new URL('..', import.meta.url));
const { onRequest } = await import(new URL('../functions/api/%5B%5Bpath%5D%5D.js', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };

export function database() { // like D1, on the SQLite of Node
  const db = new DatabaseSync(':memory:'); for (const f of readdirSync(join(root, 'migrations')).sort()) db.exec(readFileSync(join(root, 'migrations', f), 'utf8'));
  const prepare = sql => { let a = []; const use = [...new Set((sql.match(/\?\d+/g) || []).map(x => +x.slice(1)))], q = db.prepare(sql), args = () => { const o = {}; for (const n of use) o['?' + n] = a[n - 1]; return use.length ? [o] : []; };
    const s = { bind: (...x) => { a = x; return s; }, all: async () => ({ results: q.all(...args()).map(r => ({ ...r })) }), first: async () => { const r = q.get(...args()); return r ? { ...r } : null; }, run: async () => ({ meta: { changes: Number(q.run(...args()).changes) } }), now: () => q.run(...args()) }; return s; };
  return { db, prepare, batch: async l => { db.exec('BEGIN'); try { l.forEach(s => s.now()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
export const assets = { fetch: async u => new Response(await readFile(join(root, new URL(u).pathname))) };
export function api(request, env) {
  if (new URL(request.url).pathname !== '/api/likes') return onRequest({ request, env });
  return request.method === 'POST' ? likes.onRequestPost({ request, env }) : likes.onRequestGet({ request, env });
}
export function serve(env, seen = () => null) { // seen(request, url) may answer something else
  const headers = Object.fromEntries(readFileSync(join(root, '_headers'), 'utf8').split('\n').slice(1).filter(l => l.includes(':')).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  return http.createServer(async (q, r) => {
    const url = new URL(q.url, 'http://' + q.headers.host), p = normalize(decodeURIComponent(url.pathname));
    if (p.startsWith('/api/')) {
      const parts = []; for await (const c of q) parts.push(c);
      const a = seen(q, url, String(Buffer.concat(parts))) || await api(new Request(url, { method: q.method, headers: q.headers, redirect: 'manual', ...(q.method === 'GET' ? {} : { body: Buffer.concat(parts) }) }), env);
      for (const [k, v] of a.headers) if (k !== 'set-cookie') r.setHeader(k, v); if (a.headers.getSetCookie().length) r.setHeader('set-cookie', a.headers.getSetCookie());
      r.writeHead(a.status); return r.end(Buffer.from(await a.arrayBuffer()));
    }
    for (const f of [p === '/' ? 'index.html' : p, p + '.html']) try { const b = await readFile(join(root, f)); r.writeHead(200, { ...headers, 'content-type': types[extname(f)] || 'text/plain' }); return r.end(b); } catch {}
    r.writeHead(404); r.end();
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) serve({ DB: database(), ASSETS: assets }).listen(+process.argv[2] || 8080, '127.0.0.1');
