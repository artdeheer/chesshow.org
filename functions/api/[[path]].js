// Accounts: logging in with Lichess or Google, and saving what someone reached. A Cloudflare Pages Function with a D1 database as DB.
//   GET  /api/login/lichess        to Lichess and back to /api/login/lichess/back (also google); ?link=1 adds it to the account you're in
//   GET  /api/me                   { user, version, providers }; user is null without a login
//   POST /api/me { name }          DELETE /api/me   (deletes everything)        POST /api/logout
//   GET  /api/data                 { version, data }                            PUT /api/data { version, data }; 409 if someone saved in between
//   GET  /api/export               everything we have about you, as a file
// Google needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the settings of the Pages project; without them it isn't offered.
const DAY = 864e5, STAY = 90 * DAY, MAX = 900000, COOKIE = '__Host-session', FLOW = '__Host-login';
const KEYS = ['progress', 'settings', 'puzzles', 'puzzleRating', 'rush', 'missed', 'minigames', 'own', 'ownGone', 'likes']; // the same as in js/sync.js
const HEAD = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };

const answer = (data, status = 200, more = {}) => new Response(JSON.stringify(data), { status, headers: { ...HEAD, 'content-type': 'application/json', ...more } });
const to = (url, ...cookies) => { const h = new Headers({ ...HEAD, location: url }); cookies.forEach(c => h.append('set-cookie', c)); return new Response(null, { status: 302, headers: h }); };
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const sha = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const hash = async text => b64(await sha(text));
const cookie = (name, value, seconds, more = '; HttpOnly; SameSite=Lax') => `${name}=${value}; Path=/; Secure; Max-Age=${seconds}${more}`;
const cookies = request => Object.fromEntries((request.headers.get('cookie') || '').split(/;\s*/).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const cleanName = n => typeof n === 'string' ? n.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24) : '';

/* ---------- who logs in ---------- */
// ask: the address to send someone to. who: from the code they come back with to { subject, name, hand }; hand is something for their own browser.
const post = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { accept: 'application/json' }, body: new URLSearchParams(body), signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('token'); return r.json(); };
const PROVIDERS = {
  lichess: {
    ready: () => true,
    ask: (f, env) => 'https://lichess.org/oauth?' + new URLSearchParams({ response_type: 'code', client_id: 'chesshow.org', redirect_uri: f.redirect, code_challenge_method: 'S256', code_challenge: f.challenge, state: f.state }), // no scopes: we can only see what's public
    async who(code, f) {
      const { access_token: token } = await post('https://lichess.org/api/token', { grant_type: 'authorization_code', code, code_verifier: f.verifier, redirect_uri: f.redirect, client_id: 'chesshow.org' });
      const r = await fetch('https://lichess.org/api/account', { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error('account'); const a = await r.json(); if (typeof a.id !== 'string' || !a.id) throw new Error('account');
      const most = [a.perfs?.blitz, a.perfs?.rapid].filter(p => p?.games).sort((x, y) => y.games - x.games)[0];
      return { subject: a.id, name: cleanName(a.username), hand: { token, name: a.username, rating: most?.rating } }; // the browser uses the token for the opening statistics; we don't keep it
    },
  },
  google: {
    ready: env => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    ask: (f, env) => 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ response_type: 'code', client_id: env.GOOGLE_CLIENT_ID, redirect_uri: f.redirect, scope: 'openid', code_challenge_method: 'S256', code_challenge: f.challenge, state: f.state, nonce: f.nonce, prompt: 'select_account' }), // only a number: no email, name or picture
    async who(code, f, env) {
      const { id_token } = await post('https://oauth2.googleapis.com/token', { grant_type: 'authorization_code', code, code_verifier: f.verifier, redirect_uri: f.redirect, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET });
      const c = JSON.parse(atob(id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); // straight from Google over https, so its signature adds nothing
      if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) || c.aud !== env.GOOGLE_CLIENT_ID || c.nonce !== f.nonce || !(c.exp * 1000 > Date.now()) || typeof c.sub !== 'string' || !c.sub) throw new Error('id');
      return { subject: c.sub, name: '' };
    },
  },
};

async function start({ request, env }, name) {
  const url = new URL(request.url), p = PROVIDERS[name], back = url.searchParams.get('back') || '', verifier = random();
  if (url.hostname.startsWith('www.')) { url.hostname = url.hostname.slice(4); return Response.redirect(url.href, 302); } // the others only know the address without www
  const f = { p: name, state: random(), nonce: random(), verifier, link: url.searchParams.get('link') === '1', back: /^[a-z0-9-]{1,80}$/.test(back) ? back : 'account' };
  return to(p.ask({ ...f, redirect: `${url.origin}/api/login/${name}/back`, challenge: await hash(verifier) }, env), cookie(FLOW, b64(new TextEncoder().encode(JSON.stringify(f))), 600));
}
async function back({ request, env }, name) {
  const url = new URL(request.url), q = url.searchParams, gone = cookie(FLOW, '', 0), fail = why => to(`/?login=${why}#account`, gone);
  let f; try { f = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(cookies(request)[FLOW].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); } catch { return fail('expired'); }
  if (f?.p !== name || !f.state || q.get('state') !== f.state) return fail('expired');
  if (!q.get('code')) return fail('cancelled');
  let w; try { w = await PROVIDERS[name].who(q.get('code'), { ...f, redirect: `${url.origin}/api/login/${name}/back` }, env); } catch { return fail('failed'); }
  const subject = await hash(name + '|' + w.subject), now = Date.now(), db = env.DB, find = () => db.prepare('SELECT user FROM identities WHERE provider = ?1 AND subject = ?2').bind(name, subject).first();
  let user = (await find())?.user; const me = f.link ? await session(request, env) : null;
  if (f.link && !me) return fail('expired');
  if (me && user && user !== me.id) return fail('taken');
  if (me && (await db.prepare('SELECT 1 AS x FROM identities WHERE provider = ?1 AND user = ?2 AND subject <> ?3').bind(name, me.id, subject).first())) return fail('second'); // one of each kind
  if (me && !user) { await db.prepare('INSERT OR IGNORE INTO identities (provider, subject, user, name) VALUES (?1, ?2, ?3, ?4)').bind(name, subject, me.id, w.name).run(); user = (await find())?.user; if (user !== me.id) return fail('taken'); }
  if (!user) {
    const id = random().slice(0, 22); // if two windows do this at the same time, only one of them makes the account
    const mine = 'WHERE EXISTS (SELECT 1 FROM identities WHERE provider = ?1 AND subject = ?2 AND user = ?3)';
    await db.batch([db.prepare('INSERT OR IGNORE INTO identities (provider, subject, user, name) VALUES (?1, ?2, ?3, ?4)').bind(name, subject, id, w.name),
      db.prepare(`INSERT INTO users (id, name, created) SELECT ?3, ?4, ?5 ${mine}`).bind(name, subject, id, w.name, now), db.prepare(`INSERT INTO saves (user) SELECT ?3 ${mine}`).bind(name, subject, id)]); user = (await find()).user;
  } else if (w.name) await db.prepare('UPDATE identities SET name = ?1 WHERE provider = ?2 AND subject = ?3').bind(w.name, name, subject).run();
  const out = [gone];
  if (!me) { const token = random(); await db.batch([db.prepare('DELETE FROM sessions WHERE expires < ?1').bind(now), db.prepare('INSERT INTO sessions (hash, user, expires) VALUES (?1, ?2, ?3)').bind(await hash(token), user, now + STAY)]); out.push(cookie(COOKIE, token, STAY / 1000)); }
  if (w.hand) out.push(cookie('lichess', encodeURIComponent(JSON.stringify(w.hand)), 60, '; SameSite=Strict')); // the page takes it out and removes it
  return to(`/?login=ok#${f.back}`, ...out);
}
async function session(request, env) {
  const token = cookies(request)[COOKIE]; if (!token || token.length > 100) return null; const h = await hash(token), now = Date.now();
  const s = await env.DB.prepare('SELECT s.user AS id, s.expires, u.name FROM sessions s JOIN users u ON u.id = s.user WHERE s.hash = ?1 AND s.expires > ?2').bind(h, now).first(); if (!s) return null;
  return { id: s.id, name: s.name, hash: h, token, old: s.expires < now + STAY - 7 * DAY };
}

/* ---------- the account ---------- */
async function body(request) { if (+request.headers.get('content-length') > MAX) return 'big'; const t = await request.text(); if (t.length > MAX) return 'big'; try { const d = JSON.parse(t); return d && typeof d === 'object' && !Array.isArray(d) ? d : null; } catch { return null; } }
const logins = async (env, id) => (await env.DB.prepare('SELECT provider, name FROM identities WHERE user = ?1 ORDER BY provider').bind(id).all()).results;
const saved = (env, id) => env.DB.prepare('SELECT version, data, changed FROM saves WHERE user = ?1').bind(id).first();

export async function onRequest(context) {
  const { request, env } = context, url = new URL(request.url), path = url.pathname.replace(/^\/api\//, '').replace(/\/$/, ''), method = request.method, [a, name, c] = path.split('/');
  const providers = Object.keys(PROVIDERS).filter(p => PROVIDERS[p].ready(env)); if (!env.DB) return answer({ error: 'off' }, 503);
  if (a === 'login' && method === 'GET' && providers.includes(name) && path.split('/').length <= 3) { if (!c) return start(context, name); if (c === 'back') return back(context, name); }
  // Only the site itself may change anything: another site can't send its own origin, and Lax cookies don't come along either.
  if (method !== 'GET' && request.headers.get('origin') !== url.origin) return answer({ error: 'origin' }, 403);
  const me = ['me', 'data', 'export', 'logout'].includes(path) ? await session(request, env) : null;
  if (path === 'me' && method === 'GET') {
    if (!me) return answer({ user: null, providers });
    const more = {}; if (me.old) { await env.DB.prepare('UPDATE sessions SET expires = ?1 WHERE hash = ?2').bind(Date.now() + STAY, me.hash).run(); more['set-cookie'] = cookie(COOKIE, me.token, STAY / 1000); } // who keeps coming stays logged in
    return answer({ user: { id: (await hash('id|' + me.id)).slice(0, 16), name: me.name, logins: await logins(env, me.id) }, version: (await saved(env, me.id))?.version ?? 0, providers }, 200, more);
  }
  if (path === 'logout' && method === 'POST') { if (me) await env.DB.prepare('DELETE FROM sessions WHERE hash = ?1').bind(me.hash).run(); return answer({ ok: true }, 200, { 'set-cookie': cookie(COOKIE, '', 0) }); }
  if (!['me', 'data', 'export'].includes(path)) return answer({ error: 'unknown' }, 404);
  if (!me) return answer({ error: 'login' }, 401);
  if (path === 'me' && method === 'POST') {
    const d = await body(request), n = cleanName(d?.name); if (n.length < 2) return answer({ error: 'name' }, 400);
    await env.DB.prepare('UPDATE users SET name = ?1 WHERE id = ?2').bind(n, me.id).run(); return answer({ name: n });
  }
  if (path === 'me' && method === 'DELETE') {
    await env.DB.batch(['DELETE FROM saves WHERE user = ?1', 'DELETE FROM sessions WHERE user = ?1', 'DELETE FROM identities WHERE user = ?1', 'DELETE FROM users WHERE id = ?1'].map(q => env.DB.prepare(q).bind(me.id)));
    return answer({ ok: true }, 200, { 'set-cookie': cookie(COOKIE, '', 0) });
  }
  if (path === 'data' && method === 'GET') { const s = await saved(env, me.id); return answer({ version: s?.version ?? 0, data: JSON.parse(s?.data || '{}') }); }
  if (path === 'data' && method === 'PUT') {
    const d = await body(request); if (d === 'big') return answer({ error: 'big' }, 413);
    if (!d || !Number.isInteger(d.version) || !d.data || typeof d.data !== 'object' || Array.isArray(d.data) || Object.keys(d.data).some(k => !KEYS.includes(k))) return answer({ error: 'format' }, 400);
    const r = await env.DB.prepare('UPDATE saves SET data = ?1, version = version + 1, changed = ?2 WHERE user = ?3 AND version = ?4').bind(JSON.stringify(d.data), Date.now(), me.id, d.version).run();
    if (r.meta.changes === 1) return answer({ version: d.version + 1 });
    const s = await saved(env, me.id); return answer({ error: 'version', version: s?.version ?? 0, data: JSON.parse(s?.data || '{}') }, 409);
  }
  if (path === 'export' && method === 'GET') {
    const s = await saved(env, me.id), u = await env.DB.prepare('SELECT name, created FROM users WHERE id = ?1').bind(me.id).first();
    return answer({ name: u.name, created: new Date(u.created).toISOString(), logins: await logins(env, me.id), saved: s?.changed ? new Date(s.changed).toISOString() : null, data: JSON.parse(s?.data || '{}') }, 200, { 'content-disposition': 'attachment; filename="chesshow-account.json"' });
  }
  return answer({ error: 'method' }, 405);
}
