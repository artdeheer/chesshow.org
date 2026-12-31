// Accounts on the server, with Lichess and Google replaced, and putting two versions of what someone reached together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { api, database } from './server.js';
import { KEYS, mark, merge, onlySettings } from '../js/sync.js';

const SITE = 'https://x.nl', jwt = c => 'h.' + Buffer.from(JSON.stringify(c)).toString('base64url') + '.s';
let people, asked; // people: what the other site answers for a code
globalThis.fetch = async (u, o = {}) => {
  asked.push([String(u), Object.fromEntries(new URLSearchParams(o.body || '')), o.headers]); const ok = x => new Response(JSON.stringify(x)), code = new URLSearchParams(o.body || '').get('code');
  if (u === 'https://lichess.org/api/token') return people[code] ? ok({ access_token: 'tok-' + code }) : new Response('{}', { status: 400 });
  if (u === 'https://lichess.org/api/account') return ok(people[o.headers.authorization.slice(11)]);
  if (u === 'https://oauth2.googleapis.com/token') return ok({ id_token: jwt(people[code]) });
  throw new Error('no network: ' + u);
};
const setup = (more = {}) => { people = {}; asked = []; return { DB: database(), GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsecret', ...more }; };
class Visitor { // a browser: keeps cookies
  constructor(env) { this.env = env; this.jar = {}; }
  async go(path, { method = 'GET', body, origin = method === 'GET' ? null : SITE } = {}) {
    const r = await api(new Request(SITE + path, { method, headers: { cookie: Object.entries(this.jar).map(([k, v]) => k + '=' + v).join('; '), ...(origin ? { origin } : {}) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), this.env);
    for (const c of r.headers.getSetCookie()) { const [, k, v] = c.match(/^([^=]+)=([^;]*)/); this.last = { ...this.last, [k]: c }; /Max-Age=0/.test(c) ? delete this.jar[k] : this.jar[k] = v; }
    return r;
  }
  async json(...a) { const r = await this.go(...a); return [r.status, await r.json()]; }
  async login(p, person, { link = false, change = q => q } = {}) {
    const r = await this.go(`/api/login/${p}?back=puzzles${link ? '&link=1' : ''}`), u = new URL(r.headers.get('location')), code = 'c' + Math.random().toString(36).slice(2);
    people[code] = p === 'google' ? { iss: 'https://accounts.google.com', aud: 'gid', exp: Date.now() / 1000 + 100, nonce: u.searchParams.get('nonce'), sub: person, ...(change.claims || {}) } : { id: person.toLowerCase(), username: person, perfs: { blitz: { games: 5, rating: 1700 } } };
    this.asked = u; const q = change({ code, state: u.searchParams.get('state') }); return (await this.go(`/api/login/${p}/back?` + new URLSearchParams(q))).headers.get('location');
  }
}
const all = (env, t) => env.DB.db.prepare('SELECT * FROM ' + t).all();

test('logging in with Lichess: an account, and the same one the next time', async () => {
  const env = setup(), a = new Visitor(env); assert.deepEqual(await a.json('/api/me'), [200, { user: null, providers: ['lichess', 'google'] }]);
  assert.equal(await a.login('lichess', 'Magnus'), '/?login=ok#puzzles'); assert.equal(a.asked.searchParams.get('client_id'), 'chesshow.org'); assert.equal(a.asked.searchParams.get('redirect_uri'), SITE + '/api/login/lichess/back'); assert.equal(a.asked.searchParams.get('scope'), null);
  assert.equal(a.asked.searchParams.get('code_challenge'), Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(asked[0][1].code_verifier))).toString('base64url'));
  assert.match(a.last['__Host-session'], /; Path=\/; Secure; Max-Age=7776000; HttpOnly; SameSite=Lax$/); assert.ok(!a.jar['__Host-login']); assert.equal(JSON.parse(decodeURIComponent(a.jar.lichess)).rating, 1700); assert.match(a.last.lichess, /Max-Age=60; SameSite=Strict/);
  const [, m] = await a.json('/api/me'); assert.equal(m.user.name, 'Magnus'); assert.deepEqual(m.user.logins, [{ provider: 'lichess', name: 'Magnus' }]); assert.equal(m.version, 0);
  const b = new Visitor(env); await b.login('lichess', 'MAGNUS'); assert.equal((await b.json('/api/me'))[1].user.id, m.user.id); assert.equal(all(env, 'users').length, 1); assert.equal(all(env, 'sessions').length, 2);
  const text = JSON.stringify(['users', 'identities', 'sessions', 'saves'].map(t => all(env, t))); assert.ok(!text.includes(a.jar['__Host-session'])); assert.ok(!text.includes('tok-')); // no token of ours or theirs in the database
});
test('logging in with Google: only a number, checked, and not offered without the settings', async () => {
  const env = setup(), a = new Visitor(env); assert.equal(await a.login('google', '12345'), '/?login=ok#puzzles'); assert.equal(a.asked.searchParams.get('scope'), 'openid'); assert.equal(asked[0][1].client_secret, 'gsecret'); assert.ok(!a.asked.href.includes('gsecret')); assert.equal((await a.json('/api/me'))[1].user.name, ''); assert.ok(!JSON.stringify(all(env, 'identities')).includes('12345'));
  for (const claims of [{ aud: 'other' }, { iss: 'https://evil.nl' }, { nonce: 'x' }, { exp: 1 }, { sub: '' }]) { const v = new Visitor(env); assert.equal(await v.login('google', '1', { change: Object.assign(q => q, { claims }) }), '/?login=failed#account'); assert.equal((await v.json('/api/me'))[1].user, null); }
  assert.equal(all(env, 'users').length, 1); const off = new Visitor(setup({ GOOGLE_CLIENT_SECRET: undefined })); assert.deepEqual((await off.json('/api/me'))[1].providers, ['lichess']); assert.equal((await off.go('/api/login/google')).status, 404);
});
test('logging in: a wrong state, somebody else\'s answer, cancelling and odd addresses', async () => {
  const env = setup(), a = new Visitor(env); assert.equal(await a.login('lichess', 'A', { change: q => ({ ...q, state: 'x' }) }), '/?login=expired#account'); assert.equal(await a.login('lichess', 'A', { change: q => ({ state: q.state, error: 'access_denied' }) }), '/?login=cancelled#account'); assert.equal(await a.login('lichess', 'A', { change: q => ({ ...q, code: 'unknown' }) }), '/?login=failed#account');
  assert.equal((await a.go('/api/login/lichess/back?code=x&state=y')).headers.get('location'), '/?login=expired#account'); await a.go('/api/login/lichess'); const s = JSON.parse(Buffer.from(a.jar['__Host-login'], 'base64url')).state; assert.equal((await a.go('/api/login/google/back?code=x&state=' + s)).headers.get('location'), '/?login=expired#account'); // started with the other one
  for (const back of ['//evil.nl', 'https://evil.nl', 'a%0d%0aset-cookie:x', '"><script>']) { await a.go('/api/login/lichess?back=' + encodeURIComponent(back)); assert.equal(JSON.parse(Buffer.from(a.jar['__Host-login'], 'base64url')).back, 'account'); }
  for (const p of ['/api/login/facebook', '/api/login/constructor', '/api/login', '/api/login/lichess/back/x', '/api/x', '/api/']) assert.equal((await a.go(p)).status, 404); assert.equal(all(env, 'users').length, 0);
});
test('a second login for the same account', async () => {
  const env = setup(), a = new Visitor(env), b = new Visitor(env); await a.login('lichess', 'A'); assert.equal(await a.login('google', '7', { link: true }), '/?login=ok#puzzles'); assert.equal((await a.json('/api/me'))[1].user.logins.length, 2); assert.equal(all(env, 'users').length, 1);
  await b.login('google', '7'); assert.equal((await b.json('/api/me'))[1].user.id, (await a.json('/api/me'))[1].user.id); // both lead to the same account
  const c = new Visitor(env); await c.login('google', '8'); assert.equal(await c.login('lichess', 'A', { link: true }), '/?login=taken#account'); assert.equal(await a.login('google', '9', { link: true }), '/?login=second#account'); assert.equal(await new Visitor(env).login('google', '10', { link: true }), '/?login=expired#account'); assert.equal(all(env, 'users').length, 2);
});
test('saving: versions, sizes, and only your own', async () => {
  const env = setup(), a = new Visitor(env), b = new Visitor(env); await a.login('lichess', 'A'); await b.login('lichess', 'B');
  assert.deepEqual(await a.json('/api/data'), [200, { version: 0, data: {} }]); assert.deepEqual(await a.json('/api/data', { method: 'PUT', body: { version: 0, data: { rush: { best: 3 } } } }), [200, { version: 1 }]);
  assert.deepEqual(await a.json('/api/data', { method: 'PUT', body: { version: 0, data: {} } }), [409, { error: 'version', version: 1, data: { rush: { best: 3 } } }]); assert.deepEqual((await b.json('/api/data'))[1], { version: 0, data: {} });
  for (const body of ['', '[]', '{', { version: 1 }, { version: '1', data: {} }, { version: 1, data: [] }, { version: 1, data: { lichess: { token: 'x' } } }, { version: 1, data: { games: [] } }]) assert.equal((await a.go('/api/data', { method: 'PUT', body })).status, 400);
  assert.equal((await a.go('/api/data', { method: 'PUT', body: { version: 1, data: { own: 'x'.repeat(900000) } } })).status, 413); assert.equal((await a.go('/api/data', { method: 'PATCH', body: {} })).status, 405);
  const both = await Promise.all([1, 2].map(n => a.json('/api/data', { method: 'PUT', body: { version: 1, data: { rush: { best: n } } } }))); assert.deepEqual(both.map(x => x[0]).sort(), [200, 409]);
  const e = await a.go('/api/export'); assert.match(e.headers.get('content-disposition'), /attachment/); const x = await e.json(); assert.equal(x.name, 'A'); assert.ok(x.data.rush);
});
test('without a login, from another site, after logging out and with an old session nothing is possible', async () => {
  const env = setup(), a = new Visitor(env), none = new Visitor(env); await a.login('lichess', 'A');
  for (const [p, method] of [['/api/data', 'GET'], ['/api/data', 'PUT'], ['/api/export', 'GET'], ['/api/me', 'POST'], ['/api/me', 'DELETE']]) assert.equal((await none.go(p, { method, body: method === 'GET' ? undefined : { version: 0, data: {}, name: 'xx' } })).status, 401);
  for (const origin of ['https://evil.nl', 'null', null]) for (const [p, method] of [['/api/data', 'PUT'], ['/api/me', 'POST'], ['/api/me', 'DELETE'], ['/api/logout', 'POST']]) assert.equal((await a.go(p, { method, origin, body: { version: 0, data: {}, name: 'evil' } })).status, 403);
  const old = { ...a.jar }; assert.equal((await a.go('/api/logout', { method: 'POST' })).status, 200); assert.ok(!a.jar['__Host-session']); a.jar = old; assert.equal((await a.json('/api/me'))[1].user, null); // the cookie of before is worth nothing now
  await a.login('lichess', 'A'); env.DB.db.exec('UPDATE sessions SET expires = 5'); assert.equal((await a.json('/api/me'))[1].user, null); assert.equal((await api(new Request(SITE + '/api/me'), {})).status, 503);
  await a.login('lichess', 'A'); const soon = Date.now() + 864e5; env.DB.db.exec('UPDATE sessions SET expires = ' + soon); a.last = {}; assert.ok((await a.json('/api/me'))[1].user); assert.match(a.last['__Host-session'], /Max-Age=7776000/); assert.ok(all(env, 'sessions')[0].expires > soon); // who keeps coming stays logged in
});
test('a name, and deleting the account really deletes everything', async () => {
  const env = setup(), a = new Visitor(env), b = new Visitor(env); await a.login('lichess', 'A'); await a.login('google', '1', { link: true }); await b.login('lichess', 'B'); await a.json('/api/data', { method: 'PUT', body: { version: 0, data: { rush: { best: 3 } } } });
  assert.deepEqual(await a.json('/api/me', { method: 'POST', body: { name: '  Art \u202e de\n Heer  ' } }), [200, { name: 'Art de Heer' }]); for (const name of ['', 'x', 5, null, '\u200b\u200b\u200b']) assert.equal((await a.go('/api/me', { method: 'POST', body: { name } })).status, 400); assert.equal((await a.json('/api/me', { method: 'POST', body: { name: 'x'.repeat(99) } }))[1].name.length, 24);
  assert.equal((await a.go('/api/me', { method: 'DELETE' })).status, 200); for (const t of ['users', 'sessions', 'saves', 'identities']) assert.equal(all(env, t).length, 1, t); assert.equal((await b.json('/api/me'))[1].user.name, 'B'); await a.login('lichess', 'A'); assert.deepEqual((await a.json('/api/data'))[1], { version: 0, data: {} }); // a new, empty one
});

test('two versions together: the furthest of everything, and lists joined', () => {
  const a = { progress: { cards: { x: { n: 3, box: 2 }, y: { n: 1 } }, done: { l: 50 }, replies: { s: { l: [5, 4] } } }, settings: { user: '', fav: ['a', 'b'], sel: { a: 1 } }, puzzles: ['p1'], puzzleRating: { rating: 1500, solved: 3, best: 9 }, rush: { best: 4, runs: 2 }, minigames: { blind: 7, crazy: { total: 2, done: ['q'] } }, likes: ['a'] };
  const b = { progress: { cards: { x: { n: 9, box: 4 }, z: { n: 1 } }, done: { l: 20, m: 1 }, replies: { s: { l: [2, 2], k: [1, 1] } } }, settings: { user: 'Art', fav: ['b', 'c'], sel: { a: 2, b: 3 }, months: 6 }, puzzles: ['p2'], puzzleRating: { rating: 1600, solved: 8, best: 5 }, rush: { best: 2, runs: 5 }, minigames: { blind: 3, crazy: { total: 5, done: ['r'] } }, likes: ['a', 'b'] };
  const m = merge(a, b); assert.deepEqual(m.progress, { cards: { x: { n: 9, box: 4 }, y: { n: 1 }, z: { n: 1 } }, done: { l: 20, m: 1 }, replies: { s: { l: [5, 4], k: [1, 1] } } }); assert.deepEqual(m.settings, { user: 'Art', fav: ['a', 'b', 'c'], sel: { a: 1, b: 3 }, months: 6, side: {} });
  assert.deepEqual(m.puzzles, ['p1', 'p2']); assert.deepEqual(m.puzzleRating, { rating: 1600, solved: 8, best: 9 }); assert.deepEqual(m.rush, { best: 4, runs: 5 }); assert.deepEqual(m.minigames, { blind: 7, crazy: { total: 5, done: ['r'] } }); assert.deepEqual(m.likes, ['a', 'b']);
  assert.equal(mark(merge(m, b)), mark(m)); assert.equal(mark(merge(m, m)), mark(m)); assert.deepEqual(merge({}, b).progress, b.progress); assert.deepEqual(merge({}, {}), {}); // again changes nothing
});
test('two versions together: own studies, the newest one, and deleted ones stay away', () => {
  const s = (id, at, t) => ({ id, at, t }), m = merge({ own: [s('own-a', 5, 'new'), s('own-b', 1), s('own-c', 9)], ownGone: { 'own-d': 7 } }, { own: [s('own-a', 3, 'old'), s('own-d', 4), s('own-e', 1)], ownGone: { 'own-b': 4, 'own-c': 4 } });
  assert.deepEqual(m.own.map(d => d.id), ['own-a', 'own-c', 'own-e']); assert.equal(m.own[0].t, 'new'); assert.deepEqual(m.ownGone, { 'own-d': 7, 'own-b': 4, 'own-c': 4 });
});
test('two versions together: anything odd doesn\'t break it', () => {
  const odd = [5, 'x', [], {}, [null], { cards: 5, done: [], replies: { a: 3 } }, true]; for (const x of odd) for (const y of odd) { const d = v => Object.fromEntries(KEYS.map(k => [k, v])); assert.doesNotThrow(() => merge(d(x), d(y))); }
  assert.equal(mark({ a: 1, b: { c: 2, d: 3 } }), mark({ b: { d: 3, c: 2 }, a: 1 })); assert.notEqual(mark({ a: 1 }), mark({ a: 2 })); assert.deepEqual(onlySettings({ theme: 'light', board: 5, months: 3, quiet: true }), { months: 3 });
});
test('www goes to the address without it, because Google and Lichess only know that one', async () => {
  const r = await api(new Request('https://www.x.nl/api/login/google?back=stats'), setup()); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://x.nl/api/login/google?back=stats');
});
test('puzzle ratings of two devices become one graph', () => {
  const a = { puzzleRating: { solved: 9, rating: 1600, days: [[1, 1500], [3, 1600]] } }, b = { puzzleRating: { solved: 4, rating: 1550, days: [[2, 1520], [3, 1550]] } }, want = [[1, 1500], [2, 1520], [3, 1600]];
  assert.deepEqual(merge(a, b).puzzleRating.days, want); assert.deepEqual(merge(b, a).puzzleRating.days, want);
});
