// The only thing on the server: how many people like an opening. A Cloudflare Pages Function with a D1 database as DB.
// GET gives { counts: { id: number } }. POST { id, on, who } likes or unlikes, and gives { count }.
const answer = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); // the same as in js/core.js
let known; // the ids of all openings, so that nothing else gets into the database
async function openings(env, url) {
  if (!known) { const r = await env.ASSETS.fetch(new URL('/data/openings.json', url)); if (!r.ok) throw new Error('openings'); known = new Set([...(await r.json()).map(f => slug(f.t)), 'london-system']); }
  return known;
}

export async function onRequestGet({ env }) {
  if (!env.DB) return answer({ error: 'off' }, 503);
  const { results } = await env.DB.prepare('SELECT study, COUNT(*) AS n FROM likes GROUP BY study').all();
  return answer({ counts: Object.fromEntries(results.map(r => [r.study, r.n])) });
}
export async function onRequestPost({ request, env }) {
  if (!env.DB) return answer({ error: 'off' }, 503);
  if (request.headers.get('origin') !== new URL(request.url).origin) return answer({ error: 'origin' }, 403); // only from the site itself
  let d; try { const text = await request.text(); if (text.length > 300) throw 0; d = JSON.parse(text); } catch { return answer({ error: 'format' }, 400); }
  if (!d || typeof d.on !== 'boolean' || typeof d.id !== 'string' || typeof d.who !== 'string' || !/^[\w-]{20,64}$/.test(d.who) || !(await openings(env, request.url)).has(d.id)) return answer({ error: 'format' }, 400);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(d.who + '|' + d.id)), who = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare(d.on ? 'INSERT OR IGNORE INTO likes (study, who) VALUES (?1, ?2)' : 'DELETE FROM likes WHERE study = ?1 AND who = ?2').bind(d.id, who).run();
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM likes WHERE study = ?1').bind(d.id).first();
  return answer({ count: r.n });
}
