// Clicks through the whole site in a real browser, with chess.com and Lichess replaced by made-up answers.
// Run with: npm run test:browser   (add SHOTS=folder to keep screenshots)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { Chess, key } from '../js/core.js';
import { assets, database, root, serve } from './server.js';

const load = f => JSON.parse(readFileSync(join(root, 'data', f)));
const pos = { ...load('replies.json').pos, ...load('repertoire.json').pos };
const counts = { 'caro-kann-defense': 7, 'ruy-lopez': 3 }, likers = []; let likesOff = false; // a stand-in for functions/api/likes.js, which core.test.js tests
const env = { DB: database(), ASSETS: assets, GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsecret' }, json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
let down = false; // the accounts can't be reached
const server = serve(env, (q, url, text) => {
  if (down && url.pathname !== '/api/likes') return new Response('', { status: 200 }); if (url.pathname !== '/api/likes') return null; if (likesOff) return new Response(null, { status: 204 }); if (q.method === 'GET') return json({ counts });
  const d = JSON.parse(text); likers.push(d); counts[d.id] = (counts[d.id] || 0) + (d.on ? 1 : -1); return json({ count: counts[d.id] });
});
// What Lichess and Google answer to our server.
let nonce = ''; const real = globalThis.fetch, jwt = c => 'h.' + Buffer.from(JSON.stringify(c)).toString('base64url') + '.s';
globalThis.fetch = async (u, o) => u === 'https://lichess.org/api/token' ? json({ access_token: 'x' }) : u === 'https://lichess.org/api/account' ? json({ id: 'litester', username: 'LiTester' }) : u === 'https://oauth2.googleapis.com/token' ? json({ id_token: jwt({ iss: 'accounts.google.com', aud: 'gid', sub: '42', nonce, exp: Date.now() / 1000 + 99 }) }) : real(u, o);

// The same fields and layout as the real answers, with invented names.
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', DAY = 864e5, now = Date.now();
const month = t => new Date(t).toISOString().slice(0, 7).replace('-', '/');
const pgn = (moves, result, w, b) => `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.01"]\n[Round "-"]\n[White "${w}"]\n[Black "${b}"]\n[Result "${result}"]\n[ECO "D00"]\n[TimeControl "600"]\n[Link "https://www.chess.com/game/live/1"]\n\n${moves ? moves + ' ' : ''}${result}\n`;
// Every move gets a clock, and Black's moves get their own number: 1. d4 {[%clk 0:09:59.9]} 1... d5 {[%clk 0:09:58]}
const clocked = moves => moves.replace(/\d+\. /g, '').split(' ').map((m, i) => `${(i >> 1) + 1}${i % 2 ? '...' : '.'} ${m} {[%clk 0:0${9 - (i >> 3)}:5${i % 8}.${i % 9 + 1}]}`).join(' ');
const ends = { '1-0': ['win', 'resigned'], '0-1': ['checkmated', 'win'], '1/2-1/2': ['repetition', 'repetition'], '*': ['aborted', 'aborted'] };
const chessCom = ([moves, result, w, b], i, t) => ({ url: 'https://www.chess.com/game/live/' + (1000 + i), pgn: pgn(moves && clocked(moves), result, w, b), time_control: '600', end_time: Math.floor(t / 1000), rated: true, tcn: 'lB', uuid: 'u' + i, initial_setup: START, fen: START, time_class: 'rapid', rules: 'chess',
  white: { rating: 1500, result: ends[result][0], '@id': 'https://api.chess.com/pub/player/' + w.toLowerCase(), username: w, uuid: 'w' + i }, black: { rating: 1510, result: ends[result][1], '@id': 'https://api.chess.com/pub/player/' + b.toLowerCase(), username: b, uuid: 'b' + i }, eco: 'https://www.chess.com/openings/Queens-Pawn-Opening' });
const li = (id, status, white, black, moves, extra = {}) => ({ id, rated: true, variant: 'standard', speed: 'rapid', perf: 'rapid', createdAt: now - 2 * DAY, lastMoveAt: now - 2 * DAY + 6e5, status, source: 'pool', players: { white, black }, moves, clock: { initial: 600, increment: 0, totalTime: 600 }, ...extra });
const player = name => ({ user: { name, id: name.toLowerCase() }, rating: 1600, ratingDiff: 4 });
const LICHESS = [li('aaaaaaa1', 'mate', player('LiTester'), player('LiFoe'), 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#', { winner: 'white' }), li('aaaaaaa2', 'draw', player('LiFoe'), player('LiTester'), 'd4 d5 Bf4 Nf6'),
  li('aaaaaaa3', 'resign', player('LiTester'), { aiLevel: 3 }, 'e4 c5 Nf3', { winner: 'black' }), li('aaaaaaa4', 'aborted', player('LiTester'), player('LiFoe'), 'e4'), li('aaaaaaa5', 'mate', player('LiTester'), player('LiFoe'), 'e4 e5', { winner: 'white', variant: 'fromPosition' })];
const GAMES = [['1. d4 d5 2. Bf4 Nf6 3. e3 Nh5 4. Bg3 Nxg3', '0-1', 'Tester', 'Foe'], ['1. d4 d5 2. Bf4 h5 3. e3', '1-0', 'Tester', 'Foe'],
  ['1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke7', '1-0', 'Foe2', 'Tester'],
  ['1. e4 c5 2. Nf3', '1/2-1/2', 'Foe3', 'Tester'], ['1. e4 e5', '*', 'Tester', 'Foe4'], ['', '0-1', 'Tester', 'Foe5']];
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

// Answers for the puzzle page, one per request. Without any, Lichess can't be reached.
const puzzles = []; let puzzlesAsked = 0, level;
const liPuzzle = (id, rating, pgn, solution) => ({ game: { id: 'g' + id, perf: { key: 'rapid', name: 'Rapid' }, rated: true, players: [], pgn, clock: '10+0' }, puzzle: { id, rating, plays: 10, solution, themes: ['opening'], initialPly: pgn.split(' ').length - 1 } });

let device, browser, ctx, page, base, asked = 0; const errors = [];
const wait = ms => page.waitForTimeout(ms), text = s => page.locator(s).innerText();
const shot = async n => { if (process.env.SHOTS) { await mkdir(process.env.SHOTS, { recursive: true }); await wait(250); await page.screenshot({ path: join(process.env.SHOTS, n + '.png') }); } };
const played = () => page.locator('.words span:not(.caret)').allInnerTexts();
const square = async s => { const b = await page.locator(`[data-sq=${s}]`).boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
const myTurn = async () => { await page.locator('[data-do=hint]:not([aria-disabled])').waitFor({ timeout: 15000 }); const g = new Chess(); (await played()).forEach(m => g.move(m)); return g; };
const play = async san => { const g = await myTurn(), m = g.move(san || pos[key(g.fen())].m); await square(m.from); await square(m.to); };
const open = async hash => { await page.goto(base + hash, { waitUntil: 'domcontentloaded' }); await page.locator(':is(#panel, #under) > :not([hidden])').first().waitFor(); };

test.before(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://localhost:${server.address().port}/`;
  const args = process.getuid?.() === 0 ? ['--no-sandbox'] : [];
  browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, channel: 'chrome' }));
  const fakes = ctx => ctx.route('**/*', async r => {
    const u = r.request().url(), send = j => r.fulfill({ json: j, headers: cors });
    if (u.startsWith(base)) return r.continue();
    if (u.endsWith('/archives')) return send({ archives: [...new Set([now - 800 * DAY, now - DAY].map(month))].map(m => 'https://api.chess.com/pub/player/tester/games/' + m) });
    if (u.endsWith('/games/' + month(now - 800 * DAY))) return send({ games: [chessCom(['1. c4 e5', '1-0', 'Tester', 'Long ago'], 99, now - 800 * DAY)] });
    if (u.endsWith('/games/' + month(now - DAY))) return send({ games: GAMES.map((g, i) => chessCom(g, i, now - DAY + i * 1000)) });
    if (u.includes('/api/games/user/')) return r.fulfill({ body: LICHESS.map(g => JSON.stringify(g) + '\n').join(''), contentType: 'application/x-ndjson', headers: cors });
    if (u.includes('lichess.org/oauth')) { const q = new URL(u).searchParams; return r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(q.get('redirect_uri') + '?code=abc&state=' + q.get('state'))})</script>` }); }
    if (u.endsWith('/pub/player/tester/stats')) return send({ chess_blitz: { last: { rating: 1512, date: 1, rd: 40 }, best: { rating: 1600 } }, chess_rapid: { last: { rating: 1580 } }, tactics: {} });
    if (u.endsWith('/api/user/litester')) return send({ id: 'litester', username: 'LiTester', perfs: { blitz: { games: 40, rating: 1777, rd: 50 }, bullet: { games: 0, rating: 1500, prov: true }, puzzle: { games: 9, rating: 1888 } } });
    if (u.endsWith('/api/user/litester/rating-history')) { const p = n => { const d = new Date(now - n * DAY); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; }; return send([{ name: 'Blitz', points: Array.from({ length: 80 }, (_, i) => [...p(800 - i * 10), 1500 + i * 3 + i % 7 * 9]) }, { name: 'Puzzles', points: [] }]); }
    if (u.includes('/api/token')) return send({ access_token: 'x' });
    if (u.includes('/api/account')) return send({ username: 'LiTester' });
    if (u.includes('/api/puzzle/batch/mix')) { puzzlesAsked++; level = new URL(u).searchParams.get('difficulty'); const p = puzzles.shift(); return p ? p === 429 ? r.fulfill({ status: 429, headers: cors }) : send({ puzzles: p }) : r.abort(); }
    if (u.includes('explorer.')) { asked++; return send({ white: 6000, draws: 1000, black: 3000, moves: new Chess(new URL(u).searchParams.get('fen')).moves().slice(0, 10).map((san, i) => ({ san, white: 300 * (i + 1), draws: 50, black: 150 })) }); }
    if (u.includes('accounts.google.com')) { const q = new URL(u).searchParams; nonce = q.get('nonce'); return r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(q.get('redirect_uri') + '?code=abc&state=' + q.get('state'))})</script>` }); }
    return r.abort();
  });
  device = async (o = { viewport: { width: 1280, height: 820 } }) => { const c = await browser.newContext(o); await fakes(c); return c; }; ctx = await device();
  page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && m.location().url.startsWith(base)) errors.push(m.text()); });
});
test.after(async () => { await browser?.close(); server.close(); });

test('studies: the London on a card, and its page is an analysis board', async () => {
  await open(''); await shot('studies'); assert.equal(await page.locator('.card').count(), 2); assert.match(await text('.card >> nth=0'), /^london system\s+0%$/i); assert.equal(await page.locator('.mini svg').count(), 32);
  await page.click('[data-open]'); await page.waitForFunction(() => document.querySelector('#eng')?.textContent.startsWith('best'));
  assert.match(await page.getAttribute('#eval', 'aria-label'), /equal|ahead/); assert.ok(await page.locator('.ln').count() > 20); await shot('study');
  await page.click('[data-step="-999"]'); await square('e2'); await square('e4'); assert.match(await text('#under'), /e4/);
});
const stage = () => page.locator('#board').boundingBox(), line = () => page.locator('#card p').first().innerText();
test('flashcards: a whole line, the switch to the analysis and back, then Stockfish plays on', async () => {
  await open('#study-london-system'); const at = await stage(); await page.click('.modes [data-do=play]'); await myTurn(); assert.deepEqual(await stage(), at); // the board stays where it is
  assert.ok(await page.locator('.modes [data-do=play]').evaluate(e => e === document.activeElement));
  await play(); await play(); const before = await myTurn().then(played); await shot('flashcards');
  await page.click('.modes [data-do=analyze]'); await page.locator('#eng').waitFor(); assert.deepEqual(await stage(), at); assert.match(await text('.moves [aria-current]'), new RegExp(before.at(-1))); await page.click('.modes [data-do=play]'); await myTurn(); assert.deepEqual(await played(), before);
  while (pos[key((await myTurn()).fen())] && (await played()).length < 19) await play();
  await myTurn(); assert.ok((await played()).length >= 20); assert.doesNotMatch(await text('#panel'), /%/);
  const deal = async () => { await page.click('[data-do=next]'); await myTurn(); assert.equal(await line(), 'The full setup'); return (await played()).length; };
  let last = 0; for (let i = 0; i < 6; i++) { const n = await deal(); assert.notEqual(n, last); last = n; } // the only selected line, each time from another position
  assert.equal(await page.locator('#arrows line').count(), 0); // no arrow until you get it wrong
  await play('h4'); assert.match(await text('.say'), /Not h4\. The move is/); assert.equal(await page.locator('#arrows line').count(), 1);
});
test('playing fast: picking up a piece, or moving it, before the other side has moved', async () => {
  const mid = async s => { const x = await page.locator(`[data-sq=${s}]`).boundingBox(); return [x.x + x.width / 2, x.y + x.height / 2]; }, at = (s, p) => page.locator(`.pc[data-s=${s}][data-p=${p}]`).waitFor({ timeout: 3000 });
  await open('#play-london-system'); await page.click('[data-line=setup]'); await myTurn(); const [d2, d4, c1, f4, e2, e3, c2, c3] = await Promise.all(['d2', 'd4', 'c1', 'f4', 'e2', 'e3', 'c2', 'c3'].map(mid));
  // all moves at once, without waiting for a single reply
  await page.mouse.click(...d2); await page.mouse.click(...d4); await page.mouse.click(...c1); await page.mouse.click(...f4); assert.equal(await page.locator('.sq.pre').count(), 2); await at('d5', 'bp'); await at('f4', 'wb'); await at('f6', 'bn'); assert.equal(await page.locator('.sq.pre').count(), 0); await myTurn(); assert.deepEqual(await played(), ['d4', 'd5', 'Bf4', 'Nf6']);
  // a piece in your hand stays there while the other side moves
  await page.mouse.click(...e2); await page.mouse.click(...e3); await page.mouse.move(...c2); await page.mouse.down(); await page.mouse.move(c2[0] + 5, c2[1] - 30, { steps: 3 }); assert.equal(await page.locator('.pc.drag').count(), 1); await at('c5', 'bp'); assert.equal(await page.locator('.pc.drag').count(), 1); await page.mouse.move(...c3, { steps: 3 }); await page.mouse.up(); await at('c3', 'wp'); await myTurn(); assert.deepEqual((await played()).slice(-2), ['c3', 'Nc6']);
  // something that isn't possible after the reply just doesn't happen
  await page.click('[data-do=next]'); await page.click('[data-line=setup]'); await myTurn(); await page.mouse.click(...d2); await page.mouse.click(...d4); await page.mouse.click(...c1); await page.mouse.click(...await mid('h8')); await at('d5', 'bp'); await wait(300); assert.deepEqual(await played(), ['d4', 'd5']); assert.equal(await page.locator('.err.say').count(), 0);
});
test('the board: dots where a piece can go, and drawing with the right mouse button', async () => {
  await open('#study-london-system'); await page.click('[data-step="-999"]'); await square('g1'); assert.equal(await page.locator('.sq.goal').count(), 2);
  const dot = await page.locator('[data-sq=f3]').evaluate(e => { const s = getComputedStyle(e), d = getComputedStyle(e, '::after'); return [parseFloat(d.width) / parseFloat(s.width), parseFloat(d.left) / parseFloat(s.width), s.position]; });
  assert.ok(Math.abs(dot[0] - .36) < .02 && Math.abs(dot[1] - .32) < .02, dot.join()); assert.equal(dot[2], 'absolute'); await shot('dots');
  const mid = async s => { const b = await page.locator(`[data-sq=${s}]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }, drawn = x => page.locator('#drawn' + (x === 'g' ? '>g' : ' ' + x)).count();
  const drag = async (a, b, keys = []) => { for (const k of keys) await page.keyboard.down(k); await page.mouse.move(...await mid(a)); await page.mouse.down({ button: 'right' }); await page.mouse.move(...await mid(b), { steps: 4 }); await page.mouse.up({ button: 'right' }); for (const k of keys) await page.keyboard.up(k); };
  await page.evaluate(() => { window.menus = 0; document.addEventListener('contextmenu', e => { if (!e.defaultPrevented) window.menus++; }); });
  await drag('b1', 'c3'); await drag('e4', 'e4'); await drag('d1', 'd5', ['Shift']); assert.equal(await drawn('line'), 2); assert.equal(await drawn('circle'), 1); assert.equal(await drawn('.red line'), 1); await shot('drawing'); assert.equal(await page.evaluate(() => window.menus), 0);
  await drag('b1', 'c3'); assert.equal(await drawn('line'), 1); await square('h5'); assert.equal(await drawn('g'), 0); // the same again removes one, a click removes all
  await drag('b1', 'c3'); await page.click('[data-step="1"]'); assert.equal(await drawn('g'), 0); // and so does the next move
  await open('#minigame-crazy'); await page.waitForFunction(() => /mate in/i.test(document.querySelector('.say')?.textContent)); await drag('a1', 'c3'); await drag('h8', 'h8'); assert.equal(await drawn('g'), 2);
});
const favs = l => page.evaluate(l => { const c = JSON.parse(localStorage.settings || '{}'); l ? c.fav = l : delete c.fav; localStorage.settings = JSON.stringify(c); }, l);
test('studies: favourites, and the window with all openings', async () => {
  const mine = () => page.locator('#panel [data-open]').evaluateAll(l => l.map(e => e.dataset.open)), win = page.locator('#openings-window'), inWin = id => win.locator(`[data-fav="${id}"]`);
  await open('#studies'); assert.deepEqual(await mine(), ['london-system']); await page.click('[data-do=add]'); assert.ok(await win.isVisible()); assert.ok(await win.locator('.card').count() > 140); assert.ok(await win.locator('[data-create]').isVisible()); await shot('openings');
  assert.equal(await inWin('london-system').getAttribute('aria-pressed'), 'true'); await inWin('ruy-lopez').click(); assert.equal(await inWin('ruy-lopez').getAttribute('aria-pressed'), 'true'); assert.ok(await win.isVisible());
  await page.fill('#find', 'najdorf'); assert.equal(await win.locator('.card').count(), 1); await inWin('sicilian-defense').click(); await page.fill('#find', 'zzz'); assert.match(await win.innerText(), /Nothing found/); await page.click('#openings-window [data-close]'); assert.ok(!await win.isVisible());
  assert.deepEqual(await mine(), ['london-system', 'ruy-lopez', 'sicilian-defense']); await shot('favourites'); await page.reload(); await page.locator('[data-open]').first().waitFor(); assert.deepEqual(await mine(), ['london-system', 'ruy-lopez', 'sicilian-defense']);
  await page.click('[data-open=ruy-lopez]'); const star = page.locator('#panel .star'); await star.waitFor(); assert.equal(await star.getAttribute('aria-pressed'), 'true'); await star.click(); assert.equal(await star.getAttribute('aria-pressed'), 'false');
  await page.click('.modes [data-do=play]'); await myTurn(); await star.click(); await star.click(); await star.click(); await star.click(); await page.click('nav a[href="#studies"]'); await page.locator('[data-do=add]').waitFor(); assert.deepEqual(await mine(), ['london-system', 'sicilian-defense']);
  await favs([5, 'gone', 'london-system']); await page.reload(); await page.locator('[data-open]').first().waitFor(); assert.deepEqual(await mine(), ['london-system']); await favs(null); await page.reload();
});
const off = n => page.locator(`[data-do=${n}]`).getAttribute('data-state').then(s => s === 'off'), turned = () => page.locator('[data-sq=a1]').evaluate(e => e.style.left !== '0%'), place = () => page.locator('.toolbar').boundingBox();
test('the toolbar: names, flipping, taking back, and always in the same place', async () => {
  await open('#study-philidor-defense'); await page.click('.modes [data-do=play]'); await myTurn(); const at = await place(), names = () => page.locator('.toolbar .press').evaluateAll(l => l.map(b => b.getAttribute('aria-label')));
  assert.deepEqual(await names(), ['hint', 'take back', 'flip board']); assert.ok(await off('takeback')); assert.equal(await text('.toolbar .go'), 'next');
  assert.ok(await turned()); await page.click('[data-do=flip]'); assert.ok(!await turned()); // Black sits below, until you flip the board
  await page.click('[data-do=analyze]'); await page.locator('#eng').waitFor(); assert.ok(!await turned()); await page.click('.modes [data-do=play]'); await myTurn(); assert.ok(!await turned());
  await page.focus('[data-do=hint]'); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab'); const tip = n => page.locator(`[data-do=${n}]`).evaluate(e => getComputedStyle(e, '::after').display);
  assert.equal(await tip('hint'), 'block'); assert.equal(await tip('takeback'), 'none'); await page.keyboard.press('Enter'); assert.equal(await page.locator('#arrows line').count(), 1); assert.equal(await page.evaluate(() => document.activeElement.dataset.do), 'hint'); await shot('flashcards-hint');
  for (const san of ['e5', 'd6', 'exd4', 'Nf6']) await play(san); assert.ok(await off('takeback')); const line = await myTurn().then(played); assert.equal(line.length, 9); // the line is over, now against Stockfish
  await play('a6'); assert.deepEqual(await place(), at); await myTurn(); assert.ok(!await off('takeback')); await shot('flashcards-takeback'); await page.click('[data-do=takeback]'); await myTurn(); assert.deepEqual(await played(), line); assert.ok(await off('takeback'));
  assert.deepEqual(await place(), at); await open('#play-london-system'); assert.ok(!await turned());
});
test('flashcards as Black, and with the colours swapped', async () => {
  await open('#study-sicilian-defense'); await page.click('[data-do=play]'); await myTurn(); assert.deepEqual(await played(), ['e4']);
  await play('c5'); await myTurn(); assert.equal((await played()).length, 3);
  await page.click('#options summary'); await page.click('[data-side=w]'); await myTurn(); assert.ok(!await turned()); assert.deepEqual(await played(), []);
});
const saved = () => page.evaluate(() => JSON.parse(localStorage.settings || '{}').sel), old = s => page.evaluate(s => { const c = JSON.parse(localStorage.settings || '{}'); c.sel = s; localStorage.settings = JSON.stringify(c); }, s);
const played1 = () => page.locator('#view [data-line][aria-pressed=true]').evaluateAll(l => l.map(e => e.dataset.line));
test('studies: likes, sorting on them and only your own', async () => {
  const win = page.locator('#openings-window'), order = () => win.locator('.card[data-fav]').evaluateAll(l => l.slice(0, 3).map(e => e.dataset.fav)), heart = id => win.locator(`[data-like="${id}"]`);
  await open('#studies'); await page.click('[data-do=add]'); await heart('caro-kann-defense').locator('small').waitFor(); assert.equal(await heart('caro-kann-defense').innerText(), '7'); assert.equal((await order())[0], 'london-system');
  await heart('sicilian-defense').click(); assert.equal(await heart('sicilian-defense').getAttribute('aria-pressed'), 'true'); await page.waitForFunction(() => document.querySelector('#openings-window [data-like="sicilian-defense"]').innerText === '1'); assert.equal(likers.length, 1); assert.match(likers[0].who, /^[0-9a-f]{32}$/); assert.equal(await win.locator('[data-fav=sicilian-defense]').getAttribute('aria-pressed'), 'false'); // a like isn't a favourite
  await page.click('[data-sort=liked]'); assert.deepEqual(await order(), ['caro-kann-defense', 'ruy-lopez', 'sicilian-defense']); await shot('likes'); await page.click('[data-sort=mine]'); assert.deepEqual(await order(), ['sicilian-defense']); await heart('sicilian-defense').click(); await page.click('[data-sort=mine]'); await page.click('[data-sort=mine]'); assert.match(await win.innerText(), /haven't liked/); await page.click('[data-close]');
  const sent = likers.length; await open('#play-london-system'); await page.reload(); await page.click('.like'); await page.waitForFunction(() => document.querySelector('.like small')?.textContent === '1'); assert.equal(likers.length, sent + 1); await page.click('.like'); // also where the numbers weren't asked yet
  await open('#study-london-system'); await page.click('.like'); assert.equal(await page.locator('.like').getAttribute('aria-pressed'), 'true'); await page.click('.like'); likesOff = true; await page.reload(); await page.click('.like'); assert.equal(await page.locator('.like').getAttribute('aria-pressed'), 'true'); assert.equal(await page.locator('.like small').count(), 0); await page.click('.like'); likesOff = false; // without the server only the numbers are gone
});
test('the logo flows in on the first page, and only there', async () => {
  const hello = () => page.evaluate(() => document.body.classList.contains('hello')), still = () => page.waitForFunction(() => !document.body.classList.contains('hello')), box = () => page.locator('#logo .knight').boundingBox();
  await open('#stats'); await page.reload(); await page.locator('.tile').first().waitFor(); assert.ok(!await hello()); const at = await box();
  await open('#studies'); assert.ok(!await hello()); await page.reload(); await page.locator('[data-open]').first().waitFor(); assert.ok(await hello()); await still(); assert.deepEqual(await box(), at); const d = await page.locator('#logo .knight').getAttribute('d'); assert.ok(d.startsWith('M222 104C')); // the logo itself again
  await page.click('#logo'); assert.ok(await hello()); await still(); assert.deepEqual(await box(), at);
});
test('making your own study', async () => {
  const own = () => page.evaluate(() => JSON.parse(localStorage.own || '[]')), go = async (...l) => { for (const u of l) { await square(u.slice(0, 2)); await square(u.slice(2)); } }, moves = () => text('.moves').then(t => t.replace(/\d+\.|\s+/g, ' ').trim().replace(/ +/g, ' ')), rows = () => page.locator('.own').count();
  await open('#studies'); await page.click('[data-do=add]'); await page.click('[data-create]'); await page.locator('#ownName').waitFor(); assert.ok(await page.locator('[data-do=study]').isDisabled()); await shot('make-empty');
  await page.fill('#ownName', 'My <b>Caro</b>'); await page.fill('#ownAbout', 'against 1.e4'); await page.click('[data-side=b]'); assert.ok(await turned()); await page.click('[data-hue="3"]'); await go('e2e4', 'c7c6', 'd2d4', 'd7d5', 'e4e5', 'c8f5'); assert.equal(await rows(), 1); assert.equal(await moves(), 'e4 c6 d4 d5 e5 Bf5');
  assert.match(await text('.own'), /Caro-Kann Defense: Advance Variation/); // it finds a name itself
  await page.click('.moves [data-ply="4"]'); await go('b1c3', 'd5e4'); assert.equal(await rows(), 2); assert.equal(await moves(), 'e4 c6 d4 d5 Nc3 dxe4'); await page.fill('#ownNote', 'Take first.'); await page.fill('[data-field=t]', 'Classical'); await page.fill('[data-field=part]', 'Main lines'); assert.match(await text('.own.here .nm'), /Classical/);
  const mid = async s => { const b = await page.locator(`[data-sq=${s}]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }; await page.mouse.move(...await mid('c3')); await page.mouse.down({ button: 'right' }); await page.mouse.move(...await mid('e4'), { steps: 3 }); await page.mouse.up({ button: 'right' }); await square('a5'); assert.equal(await page.locator('#drawn>g').count(), 1); // a click keeps it here
  await page.click('[data-do=cover]'); await page.locator('#tips button').first().waitFor(); await shot('make'); await page.locator('#tips button').first().click(); assert.equal((await moves()).split(' ').length, 7); await page.click('[data-do=undo]'); assert.equal((await moves()).split(' ').length, 6);
  await page.click('[data-step="-1"]'); await page.click('[data-do=cut]'); assert.equal(await moves(), 'e4 c6 d4 d5'); await page.click('[data-do=undo]'); assert.equal(await moves(), 'e4 c6 d4 d5 Nc3 dxe4');
  await page.click('[data-do=paste]'); await page.fill('#ownPgn', 'nothing'); await page.click('[data-do=addPgn]'); assert.match(await text('#msg'), /No moves/); await page.fill('#ownPgn', '1. e4 c6 2. c4 {the attack} d5 (2... e5 3. Nf3) *'); await page.click('[data-do=addPgn]'); assert.equal(await rows(), 4); await page.click('[data-do=up]'); await page.click('[data-do=remove]'); assert.equal(await rows(), 3);
  const [d] = await own(); assert.equal(d.t, 'My <b>Caro</b>'); assert.equal(d.side, 'b'); assert.equal(d.colour, 3); assert.equal(d.lines.length, 3); assert.equal(d.cover.length, 6); assert.deepEqual(Object.values(d.draw), [[{ from: 'c3', to: 'e4', pen: 'green' }]]); assert.deepEqual(Object.values(d.notes).sort(), ['Take first.', 'the attack']);
  await page.reload(); await page.locator('.own').first().waitFor(); await page.click('[data-do=study]'); await page.locator('.modes').waitFor(); assert.match(await text('.title h2'), /My <b>Caro<\/b>/i); assert.equal(await page.locator('.like').count(), 0); assert.ok(await page.locator('.ln').count() >= 1); await page.click('.moves button >> nth=0'); await page.click('[data-step="-999"]'); assert.ok(await turned()); await shot('own-study');
  await page.click('.modes [data-do=play]'); await page.locator('[data-line]', { hasText: 'Classical' }).click(); assert.match(await text('#view'), /Main lines/); await play('c6'); await play('d5'); await play('dxe4'); assert.match(await text('.say'), /Take first|Your move|Stockfish|/); assert.equal(await page.locator('#drawn>g').count(), 1);
  await page.click('nav a[href="#studies"]'); assert.match(await page.locator('[data-open^=own-]').innerText(), /my <b>caro<\/b>/i); await shot('own-card'); // it's on the first page
  await open('#study-london-system'); await page.click('.edit'); await page.locator('#ownName').waitFor(); assert.equal(await page.inputValue('#ownName'), 'My London System'); assert.equal(await rows(), 27); await shot('make-copy'); await page.click('[data-do=erase]'); await page.click('[data-do=erase]'); await page.locator('[data-open=london-system]').waitFor(); assert.equal((await own()).length, 1);
  await page.click('[data-do=add]'); await page.locator('#openings-window .edit').click(); await page.locator('#ownName').waitFor(); await page.click('[data-do=erase]'); await page.click('[data-do=erase]'); await page.locator('[data-do=add]').waitFor(); assert.deepEqual(await own(), []); assert.equal(await page.locator('[data-open]').count(), 1); await favs(null); await page.reload();
});
test('flashcards: choosing the line you play', async () => {
  await old({}); await open('#play-london-system'); await page.reload(); await myTurn(); assert.deepEqual(await played1(), ['setup']); assert.equal(await page.locator('#view h3').count(), 5); assert.equal(await page.locator('#view input:visible').count(), 0); await shot('flashcards-lines');
  await page.locator('[data-line=dutch]').scrollIntoViewIfNeeded(); const y = await page.locator('#view').evaluate(e => e.scrollTop); assert.ok(y > 50); await page.click('[data-line=dutch]'); await myTurn(); assert.equal(await line(), 'Dutch Defence'); assert.deepEqual(await played(), []); assert.deepEqual(await played1(), ['dutch']); assert.equal(await page.locator('#view').evaluate(e => e.scrollTop), y);
  const h = await page.locator('#view').boundingBox(); await play(); await play(); assert.equal((await page.locator('#view').boundingBox()).y, h.y); // the list doesn't jump while you play
  await page.click('[data-line="*"]'); assert.deepEqual(await played1(), ['*']); const seen = new Set(); for (let i = 0; i < 8; i++) { await myTurn(); seen.add(await line()); await page.click('[data-do=next]'); } assert.ok(seen.size > 1);
  await page.click('[data-small] summary'); await page.click('[data-line=r-d4-c6]'); await myTurn(); assert.equal(await line(), '1...c6'); await page.click('#options summary'); await page.check('[data-opt=any]'); await shot('flashcards-options'); await page.reload(); await myTurn(); assert.deepEqual(await saved(), { 'london-system': { lines: ['r-d4-c6'], any: true, weak: false } });
  await page.click('#options summary'); await page.uncheck('[data-opt=any]'); await page.click('[data-line=setup]'); await myTurn(); assert.deepEqual(await saved(), {}); // the first line, so nothing saved
});
test('studies: what older versions saved still works', async () => {
  const progress = await page.evaluate(() => localStorage.progress); assert.ok(progress.length > 50);
  await old({ 'london-system': { off: ['setup'], on: [], any: true, weak: false }, 'sicilian-defense': 5 });
  await open('#play-london-system'); await page.reload(); await page.locator('[data-line]').first().waitFor(); const n = await played1(); assert.ok(n.length > 20 && !n.includes('setup'));
  await old([1]); await page.reload(); await page.locator('[data-line]').first().waitFor(); assert.deepEqual(await played1(), ['setup']);
  const file = sel => ({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ progress: JSON.parse(progress), puzzleRating: { rating: 1234, n: 3 }, settings: { sel, side: null } })) });
  await open('#settings'); await page.setInputFiles('#file', file(null)); await page.locator('#msg', { hasText: 'loaded' }).waitFor(); assert.equal(await page.evaluate(() => localStorage.puzzleRating), '{"rating":1234,"n":3}'); await page.evaluate(() => localStorage.removeItem('puzzleRating'));
  await open('#settings'); await page.setInputFiles('#file', file({ 'london-system': { off: [], on: ['r-d4-c6'] } })); await page.locator('#msg', { hasText: 'loaded' }).waitFor(); await open('#play-london-system'); await page.locator('[data-line]').first().waitFor(); assert.ok((await played1()).includes('r-d4-c6')); await page.evaluate(() => localStorage.removeItem('puzzleRating'));
  assert.deepEqual(await page.evaluate(() => Object.keys(JSON.parse(localStorage.progress).done)), Object.keys(JSON.parse(progress).done)); await old({}); await page.reload();
});
const mv = san => page.locator(`.mv[data-san="${san}"]`), arrowCount = () => page.locator('#arrows>g').count(), toMoves = async () => { await page.locator('.modes').waitFor(); await page.click('[data-view=moves]'); }, picked = () => page.locator('.ln[aria-pressed=true]');
test('study: the moves of the lines, without statistics', async () => {
  await old({}); await open('#studies'); await page.reload(); await open('#study-london-system'); await toMoves(); await mv('d5').waitFor(); assert.equal(asked, 0);
  assert.ok(await page.locator('.mv').count() > 4); assert.equal(await arrowCount(), 5); assert.doesNotMatch(await text('#view'), /%/); assert.match(await mv('d5').innerText(), /The full setup/);
  await page.locator('[data-do=peopleLogin]').waitFor(); assert.match(await text('#under'), /Takes the centre/); await shot('study-no-login');
  await mv('Nf6').hover(); assert.equal(await page.locator('#arrows .on').getAttribute('data-arrow'), 'Nf6'); await mv('d5').focus(); assert.equal(await page.locator('#arrows .on').getAttribute('data-arrow'), 'd5');
  await mv('d5').focus(); await page.keyboard.press('Enter'); await mv('Bf4').waitFor(); assert.equal(await page.locator('.mv').count(), 1); // White has one move in the lines
});
test('study: the lines from here, each with its own colour', async () => {
  await page.click('[data-view=lines]'); await page.click('[data-step="-999"]'); await page.click('[data-step="1"]'); await page.locator('.ln').nth(5).waitFor(); const ln = id => page.locator(`[data-pick="${id}"]`), dot = id => ln(id).locator('i').evaluate(e => getComputedStyle(e).backgroundColor), arrow = n => page.locator(`#arrows>g.c${n} line`).evaluate(e => getComputedStyle(e).stroke);
  assert.ok(await page.locator('.ln').count() > 27); assert.equal(await picked().count(), 1); assert.equal(await arrowCount(), 1); // only the first one, until you press others
  await ln('h-file').click(); await ln('bf5-blunder').click(); await ln('dutch').click(); assert.equal(await picked().count(), 4); assert.equal(await arrowCount(), 4); assert.equal(await page.locator('#arrows>g[data-arrow=d5]').count(), 3); await page.mouse.move(5, 5); await shot('study-colours');
  const colours = await picked().locator('i').evaluateAll(l => l.map(e => getComputedStyle(e).backgroundColor)); assert.equal(new Set(colours).size, 4); assert.equal(await dot('h-file'), await arrow(1));
  await page.click('[data-step="1"]'); await page.click('[data-step="1"]'); await ln('early-bf5').waitFor(); assert.equal(await arrowCount(), 3); assert.equal(await dot('h-file'), await arrow(1)); assert.equal(await ln('dutch').count(), 0); // the same colour further on, and only what is still possible
  await page.click('[data-step="-999"]'); await page.click('[data-step="1"]'); await ln('dutch').click(); assert.equal(await picked().count(), 3); for (const id of ['h-file', 'bf5-blunder', 'setup']) await ln(id).click(); assert.equal(await arrowCount(), 0); await ln('setup').click(); assert.equal(await arrowCount(), 1);
  await toMoves(); await mv('d5').click(); await mv('Bf4').waitFor();
});
test('study: a move that is no arrow, off the lines, back again, and a transposition', async () => {
  await square('h2'); await square('h4'); await page.locator('.mv em').first().waitFor(); assert.match(await text('.where'), /not in this study/); assert.ok(await page.locator('.mv').count() <= 3); assert.equal(await page.locator('#arrows .eng').count(), await page.locator('.mv').count());
  assert.match(await text('.moves'), /h4/); await page.waitForFunction(() => document.querySelector('#eng')?.textContent.startsWith('best')); await shot('study-off');
  await page.click('[data-do=branches]'); assert.match(await text('.node[aria-current]'), /h4\s+not in this study/); await shot('branches-off'); await page.click('[data-close]'); assert.ok(!await page.locator('#branches').isVisible());
  await page.click('[data-step="-1"]'); await mv('Bf4').click(); await mv('Nf6').waitFor(); assert.doesNotMatch(await text('.where'), /not in/); assert.equal(await page.locator('.mv em').count(), 0);
  // 1.d4 d5 2.Nf3 Nf6 3.Bf4 e6 4.e3 is in the lines by another way
  await page.click('[data-step="-1"]'); for (const [a, b] of ['g1f3', 'g8f6', 'c1f4', 'e7e6', 'e2e3', 'c7c5', 'c2c3', 'b8c6', 'b1d2'].map(u => [u.slice(0, 2), u.slice(2)])) { await square(a); await square(b); }
  assert.doesNotMatch(await text('.where'), /not in/); assert.match(await text('.where'), /The full setup/); await mv('Bd6').waitFor(); assert.match(await mv('Bd6').innerText(), /The full setup/);
  await mv('Bd6').click(); await mv('Bg3').click(); assert.match(await text('.moves'), /Bg3/);
});
test('study: the window with the branches', async () => {
  await open('#study-london-system'); await page.click('[data-do=branches]'); const box = page.locator('#branches'); assert.ok(await box.isVisible()); assert.ok(await page.locator('.node').count() > 40); assert.ok(await page.locator('.node.done').count() > 0); await shot('branches'); // flashcards were practised before
  assert.equal(new URL(page.url()).hash, '#study-london-system'); await page.mouse.click(5, 400); assert.ok(!await box.isVisible()); // a click beside it
  await page.click('[data-do=branches]'); await page.keyboard.press('Escape'); assert.ok(!await box.isVisible());
  await page.click('[data-do=branches]'); await page.locator('.node', { hasText: 'Dutch Defence' }).click(); assert.ok(!await box.isVisible()); assert.match(await text('.moves [aria-current]'), /f5/); await page.click('[data-step="1"]'); assert.match(await text('.moves [aria-current]'), /Bf4/); // the rest of the line is there
  await page.click('[data-do=branches]'); assert.match(await page.locator('.node[aria-current]').innerText(), /1\.\.\.f5/); await page.keyboard.press('Escape');
});
test('study: percentages from data/stats.json, without a login', async () => {
  const k = key(new Chess('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1').fen()), json = j => r => r.fulfill({ json: j });
  await page.route('**/data/extra.json*', json({ stats: 'x' })); await page.route('**/data/stats.json*', json({ groups: ['1000,1200', '1400,1600'], pos: { [k]: ['10,d5,10', '1000,Nf6,600,d5,300,b5,95,h6,2'] } }));
  await open('#studies'); await page.reload(); await open('#study-london-system'); await toMoves(); await mv('b5').waitFor(); assert.match(await mv('Nf6').innerText(), /60%/); assert.match(await mv('b5').innerText(), /Polish Defense\s+10%/); assert.equal(await page.locator('.mv').first().getAttribute('data-san'), 'Nf6');
  assert.equal(await mv('h6').count(), 0); assert.match(await text('#view'), /1,000 Lichess games, rated 1400 to 1800/); assert.equal(await page.locator('[data-do=peopleLogin]').count(), 0); assert.equal(asked, 0); await shot('study-file');
  await page.click('[data-view=lines]'); assert.match(await page.locator('.ln').first().innerText(), /Queen raid on b2\s+1\.\.\.Nf6\s+60%/); const often = await page.locator('.ln .often').evaluateAll(l => l.map(e => parseInt(e.textContent) || 0)); assert.deepEqual(often, [...often].sort((a, b) => b - a)); await shot('study-lines'); await toMoves(); // the most played on top
  await mv('d5').click(); await page.locator('[data-do=peopleLogin]').waitFor(); assert.doesNotMatch(await text('#view'), /%/); // not in the file
  await page.unroute('**/data/extra.json*'); await page.unroute('**/data/stats.json*'); await open('#studies'); await page.reload();
});
test('games: import, search, filter and removing', async () => {
  await open('#games'); assert.equal(await page.locator('nav a').count(), 7); await shot('games-empty'); await page.fill('#u1', 'Tester'); await page.click('#run'); await page.locator('[data-game]').first().waitFor();
  const row = name => page.locator('[data-game]', { hasText: name }), result = l => l.locator('.res').getAttribute('aria-label');
  assert.equal(await page.locator('[data-game]').count(), 4); // not the aborted one, the one without moves, or the one from years ago
  assert.equal(await result(row('Foe3')), 'draw'); assert.equal(await result(row('Foe2')), 'lost'); assert.match(await row('Foe2').innerText(), /Foe2\s+\(1500\)\s+you\s+\(1510\)/); assert.doesNotMatch(await text('#games'), /\b(won|lost)\b/);
  await shot('games');
  await page.click('[data-do=findGame]'); await page.fill('#fg', 'foe3'); assert.equal(await page.locator('[data-game]').count(), 1); await page.fill('#fg', 'italian'); assert.match(await text('#gl'), /Foe2/); await page.click('[data-do=findGame]'); assert.equal(await page.locator('[data-game]').count(), 4);
  assert.match(await text('#openings'), /London System\s+2 games\s+50%/); await page.click('[data-do=filter]'); await shot('games-filter'); await page.click('[data-colour=b]'); assert.doesNotMatch(await text('#ol'), /London System/); assert.match(await text('#ol'), /Sicilian Defense\s+1 game\s+0%/);
  await page.click('[data-colour=""]'); await page.click('[data-by=win]'); assert.match(await page.locator('#ol li').first().innerText(), /London/); await page.locator('#openings h3').click(); assert.equal(await page.locator('.pop').count(), 0);
  await page.click('[data-do=findOpening]'); await page.fill('#fo', 'sicil'); assert.equal(await page.locator('#ol li').count(), 1); await page.click('[data-do=findOpening]');
  const unfold = () => page.click('.head [data-do=import]'); await unfold(); await shot('import'); await page.fill('#u1', ''); await page.fill('#u2', 'LiTester'); await page.click('#run'); await page.waitForFunction(() => document.querySelectorAll('[data-game]').length === 7);
  assert.equal(await result(row('Stockfish level 3')), 'lost');
  await unfold(); await page.click('#importMore>summary'); await page.click('[data-do=forget]'); assert.match(await text('#panel'), /removes all 7 games/); await page.click('[data-do=keep]'); await page.click('[data-do=forget]'); await page.click('[data-do=forget]');
  await page.fill('#u1', 'Tester'); await page.fill('#u2', ''); await page.click('#run'); await page.locator('[data-game]').first().waitFor(); assert.equal(await page.locator('[data-game]').count(), 4);
});
test('games: review, with key moments, arrows and kinds of moves', async () => {
  await open('#games'); await page.locator('[data-game]', { hasText: 'Foe2' }).click(); await page.locator('[data-do=moment]').waitFor({ timeout: 60000 });
  await page.click('[data-do=moment]'); assert.match(await text('.say'), /brilliant|great|mistake|miss|blunder/); assert.ok(await page.locator('#badge').isVisible()); await shot('review');
  assert.match(await text('#above'), /Foe2\s+\(1500\)/); assert.match(await text('#under'), /you\s+\(1510\)/);
  const kind = page.locator('.kind:not(:disabled)').first(), name = await kind.getAttribute('data-kind'); await kind.click(); // a row of the table goes to the first move of that kind
  assert.ok(await page.locator(`#badge.${name}`).isVisible()); assert.match(await text('[data-do=nextKind]'), /next/); assert.equal(await page.locator('#under .steps button').count(), 5); assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)); await shot('review-kind'); await page.click('[data-do=nextKind]'); assert.ok(await page.locator(`#badge.${name}`).isVisible());
  await page.click('[data-do=moment]'); assert.equal(await page.locator('[data-do=nextKind]').count(), 0);
  // the best move shows by itself only after a bad move; otherwise there's a button for it
  for (let p = 1, asked = false; p <= 13; p++) {
    await page.click(`[data-ply="${p}"]`); const bad = /inaccuracy|mistake|miss|blunder/.test(await text('.say')), button = page.locator('[data-do=best]'), best = page.locator('#arrows>g');
    assert.equal(await best.count(), bad ? 2 : 1, 'move ' + p); if (bad) assert.equal(await button.count(), 0);
    else if (!asked && await button.count()) { asked = true; await button.click(); assert.equal(await best.count(), 2); assert.match(await text('.say'), /Best was/); }
  }
  assert.equal(await page.getByText('inaccuracy', { exact: true }).count(), 0); await page.click('[data-do=kinds]'); await page.click('[data-step="1"]'); assert.ok(await page.getByText('inaccuracy', { exact: true }).isVisible());
  await square('a2'); await square('a3'); await page.locator('#eng').waitFor(); const turned = () => page.locator('#eval').evaluate(e => e.classList.contains('flip'));
  assert.ok(await turned()); await shot('from-game'); await page.click('[data-do=back]'); await page.locator('#graph').waitFor(); assert.ok(await turned()); // the board stays the way it was
});
test('the board can be dragged to another size, which is remembered', async () => {
  await open('#study-london-system'); const width = () => page.evaluate(() => document.querySelector('#play').offsetWidth), before = await width();
  const g = await page.locator('#grip').boundingBox(); await page.mouse.move(g.x + 11, g.y + 11); await page.mouse.down(); await page.mouse.move(g.x - 69, g.y - 69, { steps: 4 }); await page.mouse.up();
  const small = await width(); assert.ok(small < before - 60, `${before} ${small}`); await page.reload(); await page.locator('#eng').waitFor(); assert.equal(await width(), small);
  await page.locator('#grip').dblclick(); assert.equal(await width(), before);
});
const mode = async m => { await page.click('.menu summary'); await page.click(`.menu [data-go="#${m}"]`); await page.waitForFunction(m => location.hash === '#' + m && !document.querySelector('.menu[open]') && document.querySelector(`.menu [data-go="#${m}"][aria-current]`), m); };
test('puzzles: from Lichess, a wrong move, a hint, another mate, and the built-in ones', async () => {
  const on = (s, p) => page.locator(`.pc[data-s=${s}][data-p=${p}]`).waitFor(), move = async u => { await square(u.slice(0, 2)); await square(u.slice(2, 4)); }, arrows = () => page.locator('#arrows line').count(), ready = () => page.locator('[data-do=hint]:not([aria-disabled])').waitFor();
  const run = () => page.locator('#above .score').evaluateAll(l => l.map(e => e.getAttribute('aria-label')));
  const rated = () => page.locator('.rating p').last().innerText().then(t => t.replace(/\s+/g, ' ')), has = n => page.locator(`#under [data-do=${n}]`).count();
  puzzles.push([liPuzzle('far', 2300, 'e4 e5', ['g1f3']), liPuzzle('mate', 1600, 'e4 e5 Qh5 Nc6 Bc4 Nf6', ['h5f7']), liPuzzle('legal', 1520, 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6', ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5'])]);
  await page.evaluate(() => { const s = JSON.parse(localStorage.settings); s.ratingBy = 'own'; s.ownRating = 1500; localStorage.settings = JSON.stringify(s); }); await open('#games'); await page.reload(); await page.click('nav a[href="#puzzles"]'); await on('g4', 'bb'); assert.equal(level, 'normal'); assert.match(await text('#above'), /white to move/); assert.doesNotMatch(await text('#above'), /1520/); assert.equal(await rated(), 'rating 1500'); assert.deepEqual(await run(), ['longest streak 0']); assert.equal(await page.locator('.won .icon').evaluate(e => getComputedStyle(e).color), await page.evaluate(() => { const e = document.createElement('i'); e.style.color = 'var(--accent)'; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; })); await shot('puzzles'); // no flame at zero, and a trophy in the colour of the site
  assert.equal(await has('next') + await has('analyze'), 0); await page.keyboard.press('Enter'); await page.keyboard.press('a'); await on('g4', 'bb'); // only when it's solved
  const at = await stage(); assert.ok(!await turned()); await page.click('[data-do=flip]'); assert.ok(await turned()); await page.click('[data-do=flip]');
  await page.click('[data-do=hint]'); assert.equal(await text('.say'), 'move the knight'); assert.equal(await arrows(), 0); assert.equal(await page.locator('.sq.tip').getAttribute('data-sq'), 'f3'); await shot('puzzles-hint'); // first the piece
  await page.keyboard.press('h'); assert.equal(await text('.say'), 'play Nxe5'); assert.equal(await arrows(), 1); assert.ok(await off('hint')); await move('f3e5'); await on('d1', 'bb'); assert.equal(await arrows(), 0); assert.equal(await page.locator('.tip').count(), 0); // then the move
  await move('h2h3'); assert.match(await text('.say'), /not h3/); assert.deepEqual(await stage(), at); await on('h2', 'wp');
  await page.keyboard.press('ArrowLeft'); await on('d1', 'wq'); await page.keyboard.press('ArrowRight'); await on('d1', 'bb');
  assert.match((await text('.moves')).replace(/\s+/g, ' '), /^5\. Nxe5 Bxd1$/); await page.click('[data-step="-1"]'); await on('d1', 'wq'); await page.click('[data-step="-1"]'); await on('f3', 'wn'); assert.equal(await page.locator('[data-step="-1"]').getAttribute('data-state'), 'off'); await page.click('.moves [data-ply="10"]'); await on('d1', 'bb'); await ready();
  await move('c4f7'); await on('e7', 'bk'); await move('c3d5'); assert.ok(await page.locator('#board.wave').count()); await wait(200); await shot('puzzles-wave'); assert.match(await text('#above'), /solved\s+this puzzle: 1520/); assert.match(await rated(), /^rating \u221219 1481$/); assert.deepEqual(await stage(), at); assert.ok(await page.locator('#badge').isVisible()); assert.equal(await has('hint'), 0); await wait(1500); await shot('puzzles-solved');
  assert.equal(await page.locator('.wave').count(), 0); await page.click('.moves [data-ply="9"]'); await on('e5', 'wn'); await on('d1', 'wq'); await shot('puzzles-back'); await page.click('.moves [data-ply="13"]'); await on('d5', 'wn'); await page.click('[data-do=analyze]'); await page.locator('#eng').waitFor(); assert.match(await text('#panel'), /checkmate/); assert.doesNotMatch(await text('#panel'), /London/i); assert.equal(await page.locator('.modes').count(), 0); await shot('puzzles-analyze'); await page.click('[data-do=back]'); assert.equal(await text('.say'), 'solved');
  await page.keyboard.press('Enter'); await on('h5', 'wq'); assert.ok(!await turned()); // a new puzzle: the right side again
  await move('h5f7'); assert.equal(await text('.say'), 'solved'); assert.match(await rated(), /\+27 1508/); assert.deepEqual(await run(), ['streak 1', 'longest streak 1']); assert.equal(await page.locator('.score.grew').count(), 1); await wait(250); await shot('puzzles-flame'); await page.reload(); await ready(); assert.equal(await rated(), 'rating 1508');
  await page.waitForFunction(() => document.querySelector('#above').textContent.includes('to move')); const n = puzzlesAsked; // Lichess can't be reached: a built-in one, without a rating
  const board = await page.locator('.pc').evaluateAll(l => l.map(e => e.dataset.s + e.dataset.p).sort().join());
  const p = load('puzzles.json').find(p => new Chess(p.fen).board().flat().filter(Boolean).map(x => x.square + x.color + x.type).sort().join() === board); assert.ok(p);
  for (const [i, u] of p.moves.entries()) if (i % 2 === 0) { await move(u); await wait(700); } assert.equal(await rated(), 'rating 1508');
  assert.equal(await text('.say'), 'solved'); assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.puzzles)), [p.id]); assert.deepEqual(await run(), ['streak 2', 'longest streak 2']); await shot('puzzles-streak');
  puzzles.push(429); await page.click('[data-do=next]'); await ready(); assert.equal(puzzlesAsked, n + 1); await page.keyboard.press('h'); assert.deepEqual(await run(), ['longest streak 2']); // after "too many requests" Lichess is left alone for a minute
  await page.evaluate(() => { const s = JSON.parse(localStorage.settings); delete s.ratingBy; delete s.ownRating; localStorage.settings = JSON.stringify(s); }); await page.reload();
});
test('puzzles: time mode, and looking at the puzzles again', async () => {
  const mate = (id, r) => liPuzzle(id, r, 'e4 e5 Qh5 Nc6 Bc4 Nf6', ['h5f7']), fork = (id, r) => liPuzzle(id, r, 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6', ['f3e5', 'g4d1', 'c4f7']), sets = tag => [[0, 1, 2, 3].map(i => mate(tag + 'a' + i, 900 - i)), [0, 1, 2, 3].map(i => fork(tag + 'b' + i, 1500 + i)), [0, 1, 2, 3].map(i => mate(tag + 'c' + i, 2100 + i))];
  const move = async u => { await square(u.slice(0, 2)); await square(u.slice(2, 4)); }, clock = () => text('#clock'), solvedNow = n => page.locator(`#above [aria-label="${n} solved"]`).waitFor(), on = (s, p) => page.locator(`.pc[data-s=${s}][data-p=${p}]`).waitFor(), rec = () => page.evaluate(() => JSON.parse(localStorage.rush));
  await page.evaluate(() => localStorage.removeItem('rush')); await open('#settings'); await page.reload(); puzzles.length = 0; puzzles.push([mate('first', 1500)], ...sets('x')); await open('#puzzles'); await on('h5', 'wq'); await mode('rush'); await page.locator('#clock').waitFor(); const at = await stage();
  assert.equal(await clock(), '1:00'); await wait(1300); assert.equal(await clock(), '1:00'); assert.match(await text('#above'), /move to start the clock/); await shot('rush-ready'); // it waits for you
  await move('h5f7'); await solvedNow(1); await on('h5', 'wq'); await wait(1200); assert.match(await clock(), /^0:5\d$/); assert.deepEqual(await stage(), at); assert.match(await text('#above'), /this puzzle: 898/); // from easy to hard
  await move('a2a3'); await page.locator('#above [aria-label="1 of 3 mistakes"]').waitFor(); await page.getByText('this puzzle: 899').waitFor(); await shot('rush'); // a wrong move: the next puzzle
  await move('h5f7'); await solvedNow(2); await page.getByText('this puzzle: 900').waitFor(); await move('a2a3'); await page.getByText('this puzzle: 1500').waitFor(); await move('f3e5'); await on('d1', 'bb'); await move('c4f7'); await solvedNow(3); await page.getByText('this puzzle: 1501').waitFor(); await move('a2a3'); // the third mistake
  await page.locator('.result').waitFor(); assert.equal(await text('.big'), '3'); assert.match(await text('.result'), /a new record/); assert.ok(!await page.locator('#board').isVisible()); assert.deepEqual(await page.locator('[data-look]').evaluateAll(l => l.map(e => e.getAttribute('aria-label').split(', ')[1])), ['solved', 'wrong', 'solved', 'wrong', 'solved', 'wrong']); assert.deepEqual(await rec(), { best: 3, runs: 1, solved: 3 }); await shot('rush-done');
  await page.click('[data-look="4"]'); await on('f3', 'wn'); assert.match((await text('.moves')).replace(/\s+/g, ' '), /^5\. Nxe5 Bxd1 6\. Bxf7\+$/); await page.click('[data-step="1"]'); await on('e5', 'wn'); await shot('rush-look'); await page.click('[data-do=analyze]'); await page.locator('#eng').waitFor(); await page.click('[data-do=back]'); await page.getByText('puzzle 5, solved').waitFor(); assert.equal(await page.locator('[data-look]').count(), 6);
  puzzles.push(...sets('y')); await page.click('[data-do=again]'); await page.locator('#clock').waitFor(); assert.equal(await clock(), '1:00'); await move('h5f7'); await solvedNow(1); await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 61e3; }); // the minute is over
  await page.locator('.result').waitFor(); assert.match(await text('.result'), /your record is 3/); assert.deepEqual(await rec(), { best: 3, runs: 2, solved: 4 });
  await page.click('[data-do=again]'); await page.locator('#clock').waitFor(); assert.equal(await text('#above .soft'), 'move to start the clock'); await mode('puzzles'); assert.ok(await page.locator('#board').isVisible()); assert.equal((await rec()).runs, 2); await page.reload(); // without Lichess: the built-in ones
});
test('stats: ratings from both sites, and everything else', async () => {
  const tiles = t => page.locator('section section', { has: page.locator('h3', { hasText: t }) }).locator('.tile').evaluateAll(l => Object.fromEntries(l.map(e => [e.querySelector('small').textContent, e.querySelector('b').textContent])));
  await page.evaluate(() => { const s = JSON.parse(localStorage.settings); s.user = 'Tester'; s.liUser = 'LiTester'; localStorage.settings = JSON.stringify(s); }); await open('#stats'); await page.reload(); await page.getByText('1888').waitFor();
  assert.deepEqual(await tiles(/^chess\.com/), { blitz: '1512', rapid: '1580' }); assert.deepEqual(await tiles(/^lichess/), { blitz: '1777', puzzle: '1888' }); assert.equal((await tiles('time mode')).record, '3'); assert.equal((await tiles('puzzles')).rating, '1508'); assert.deepEqual(await tiles(/^games/), { games: '4', won: '1', draw: '1', lost: '2', 'win rate': '25%' }); assert.ok(+(await tiles('studies'))['replies in total'] > 0); await page.locator('.learned summary').first().click(); assert.match(await page.locator('.learned ul li').first().innerText(), /\d+ repl(y|ies)$/); await shot('stats');
  // a rating is a button with a graph behind it, for a period you choose
  const press = (site, kind) => page.click(`[data-rating=${site}][data-kind=${kind}]`), quiet = () => page.waitForFunction(() => document.querySelector('#readNote')?.textContent === ''), d = () => page.locator('#plot path').getAttribute('d'), n = async () => (await d()).split('L').length;
  await press('lichess', 'blitz'); await quiet(); assert.equal(await page.locator('#plot').count(), 1); const few = await n(); assert.match(await text('#read'), /in 90 days/); await shot('rating');
  await page.click('[data-span=all]'); await quiet(); assert.equal(await n(), 81); assert.match(await text('#read'), /^\+277 since/); await shot('rating-all'); await page.click('[data-span="30"]'); assert.ok(await n() < few);
  const b = await page.locator('#plot').boundingBox(); await page.mouse.move(b.x + b.width - 2, b.y + 50); assert.match(await text('#read'), /^1777 \d+ \w+ 20/); assert.ok(await page.locator('#plot .spot').isVisible()); await page.mouse.move(b.x, b.y - 150); assert.match(await text('#read'), /in 30 days/);
  await press('chesscom', 'rapid'); await quiet(); assert.equal(await page.locator('#plot').count(), 1); assert.match(await d(), /L100 /); await page.click('[data-span=all]'); await quiet(); assert.match(await text('#read'), /since/); assert.deepEqual(await page.evaluate(() => Object.keys(JSON.parse(localStorage.history).months).length), 1); await page.setViewportSize({ width: 390, height: 780 }); await shot('phone-rating'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await page.setViewportSize({ width: 1280, height: 820 });
  await press('chesscom', 'rapid'); assert.equal(await page.locator('#plot').count(), 0);
  await press('puzzles', 'rating'); assert.equal(await page.locator('#plot').count(), 1); assert.match(await text('#read'), /^\+8 since/); await shot('rating-puzzles'); await press('puzzles', 'rating'); // from 1500 to 1508 today
  await page.evaluate(() => { const s = JSON.parse(localStorage.settings); s.liUser = ''; localStorage.settings = JSON.stringify(s); }); await page.reload(); await page.getByText('1580').waitFor(); assert.equal(await page.getByText('1888').count(), 0);
});
test('Lichess login, statistics and settings', async () => {
  await page.goto(base + '#import'); await page.locator('#importCard').waitFor(); if (!await page.locator('[data-do=login]').isVisible()) await page.click('#importMore>summary'); await page.click('[data-do=login]'); await page.waitForFunction(() => localStorage.lichess);
  await open('#study-london-system'); await toMoves(); await page.locator('.often', { hasText: '%' }).first().waitFor(); assert.match(await text('#view'), /10,000 Lichess games, rated 1800 to 2200/); assert.equal(await page.locator('[data-do=peopleLogin]').count(), 0); await shot('study-percentages');
  const rows = page.locator('.mv'), shown = await rows.count(); assert.ok(shown > 3); assert.equal(await page.locator('#arrows>g').count(), 5); assert.match(await rows.first().innerText(), /\d+%/);
  const n = asked; for (let i = 0; i < 4; i++) await page.click('[data-step="1"]'); await page.locator('.often', { hasText: '%' }).first().waitFor(); await wait(400); assert.equal(asked, n + 1); // only where you stop
  await square('h7'); await square('h5'); await page.locator('.often', { hasText: '%' }).first().waitFor(); assert.match(await text('.where'), /not in this study/); assert.equal(await page.locator('.mv em').count(), 0); // people's moves, not the engine's
  await open('#games'); await page.locator('[data-game]', { hasText: 'Foe2' }).click(); await page.locator('[data-do=people]').waitFor({ timeout: 60000 }); const m = asked; await wait(400); assert.equal(asked, m); await page.click('[data-do=people]'); /* closed: nothing is asked */
  const first = () => page.locator('.ex b').first(); await first().waitFor(); assert.equal(await page.locator('.ex').count(), 8); assert.match(await text('#people'), /Lichess games around 1800, 10,000 games/);
  await shot('review-people'); await first().click(); await page.locator('[data-do=back]').waitFor();
  await open('#settings'); assert.equal(await text('#rating'), '1510 on chess.com is about 1800 on Lichess.'); await shot('settings-chesscom'); const tip = page.locator('#tip'); assert.ok(!await tip.isVisible()); await page.hover('.info button'); assert.ok(await tip.isVisible()); await shot('settings-info'); await page.click('[data-rating-by=lichess]'); assert.match(await text('#rating'), /first/); // the rating
  await page.click('[data-rating-by=own]'); await page.fill('#own', '1900'); await page.press('#own', 'Tab'); await page.reload(); assert.equal(await page.locator('#own').inputValue(), '1900'); await shot('settings');
  await open('#study-london-system'); await toMoves(); await page.getByText('rated 1800 to 2200').waitFor(); await open('#settings');
  await page.click('[data-theme-set=light]'); await page.reload(); await page.locator('[data-theme-set]').first().waitFor(); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light'); await shot('settings-light');
  await page.click('[data-theme-set=dark]'); await page.click('[data-queen="1"]'); await page.click('[data-sound=off]'); assert.equal(await page.evaluate(() => JSON.parse(localStorage.settings).quiet), true); await page.click('[data-sound=on]');
  const file = page.waitForEvent('download'); await page.click('[data-do=export]'); assert.equal((await file).suggestedFilename(), 'chesshow-backup.json');
  const kept = await page.evaluate(() => localStorage.progress); assert.ok(kept.length > 50); await page.click('[data-do=reset]'); assert.match(await text('[data-do=reset]'), /again/); assert.equal(await page.evaluate(() => localStorage.progress), kept);
  await shot('settings-erase'); await open('#studies'); await open('#settings'); assert.equal(await text('[data-do=reset]'), 'erase'); await page.click('[data-do=reset]'); await page.click('[data-do=reset]'); assert.equal(await page.evaluate(() => localStorage.progress), '{"cards":{},"done":{}}');
});
test('minigames: blind guessing', async () => {
  const low = async s => (await text(s)).toLowerCase(); // the page shows it in capitals
  await open('#studies'); await page.click('nav a[href="#minigames"]'); await shot('minigames'); await page.click('#panel .card');
  const pieces = () => page.locator('.pc').evaluateAll(l => Object.fromEntries(l.map(e => [e.dataset.s, e.dataset.p]))), current = () => page.locator('nav [aria-current]').innerText();
  const begin = page.locator('[data-do=look]'), ask = page.locator('#ask'), asked = () => page.locator('.sq.lm').getAttribute('data-sq');
  assert.equal((await current()).toLowerCase(), 'minigames'); await begin.waitFor(); assert.ok(!await page.locator('#board').isVisible()); await shot('blind-start');
  for (const hidden of ['#eval', '#arrows line']) assert.equal(await page.locator(hidden).filter({ visible: true }).count(), 0);
  const scores = () => page.locator('.streak .score').evaluateAll(l => l.map(e => e.getAttribute('aria-label')));
  // right, with the keyboard only
  await begin.focus(); await page.keyboard.press('Enter'); let layout = await pieces(); assert.equal(Object.keys(layout).length, 1); await shot('blind-look');
  const from = page.locator('.pc').first(), was = await from.getAttribute('style'), b = await from.boundingBox(); await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 120, b.y + 90, { steps: 3 }); assert.equal(await from.getAttribute('style'), was); await page.mouse.up();
  await ask.waitFor({ timeout: 8000 }); assert.deepEqual(await pieces(), {}); await shot('blind-ask');
  assert.ok(await page.locator('#board').isVisible()); const names = await page.locator('.choices button').evaluateAll(l => l.map(e => e.getAttribute('aria-label') || e.textContent)); assert.equal(new Set(names).size, 13); assert.ok(names.includes('white knight') && names.includes('empty'));
  const right = layout[await asked()] || 'none', tabs = await page.locator('.choices button').evaluateAll((l, p) => l.findIndex(e => e.dataset.piece === p) + 1, right);
  for (let i = 0; i < tabs; i++) await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
  assert.match(await low('#told'), /^right, it was/); assert.deepEqual(await scores(), ['pieces on the board 1', 'most pieces 1']); assert.equal(await low('[data-do=look]'), 'next: 2 pieces'); assert.deepEqual(await pieces(), layout); assert.equal(await page.locator('.sq.lm').count(), 1); await shot('blind-right');
  // every board has one piece more
  for (const n of [2, 3, 4]) { await page.keyboard.press('Enter'); layout = await pieces(); assert.equal(Object.keys(layout).length, n); await ask.waitFor({ timeout: 8000 }); await page.click(`[data-piece=${layout[await asked()] || 'none'}]`); assert.deepEqual(await scores(), ['pieces on the board ' + n, 'most pieces ' + n]); } await shot('blind-four');
  // wrong, in the light theme
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await page.keyboard.press('Enter'); layout = await pieces(); await ask.waitFor({ timeout: 8000 }); await shot('blind-ask-light');
  await page.click(`[data-piece=${layout[await asked()] === 'wq' ? 'bq' : 'wq'}]`); assert.match(await low('#told'), /^wrong, it was/); assert.deepEqual(await scores(), ['pieces on the board 5', 'most pieces 4']); assert.match(await low('#panel'), /you got to 4 pieces, your new record/); await shot('blind-wrong-light');
  // leaving halfway stops the round
  assert.equal(await low('[data-do=look]'), 'start again'); await begin.click(); assert.equal(Object.keys(await pieces()).length, 1); await page.click('#top button'); await page.locator('#panel .card').first().waitFor(); assert.equal(await page.locator('.card .score').getAttribute('aria-label'), 'most pieces 4'); await page.goBack(); await begin.waitFor(); await wait(5300); assert.equal(await low('[data-do=look]'), 'start'); assert.ok(!await page.locator('#board').isVisible());
  await page.reload(); await begin.waitFor(); assert.equal(await page.evaluate(() => localStorage.minigames), '{"pieces":4}');
});
test('sounds: every one can be heard, none is too loud, and none when they are off', async () => {
  await open('#settings'); const loud = await page.evaluate(async () => { const { SOUNDS } = await import('./js/sound.js'), out = {}; for (const [k, f] of Object.entries(SOUNDS)) { const c = new OfflineAudioContext(1, 88200, 44100); f(c, .02); out[k] = (await c.startRendering()).getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0); } return out; });
  for (const [k, v] of Object.entries(loud)) assert.ok(v > .02 && v < .7, `${k} ${v}`); if (process.env.SHOTS) console.log(loud);
  const made = () => page.evaluate(() => window.made); await page.evaluate(() => { window.made = 0; const real = AudioContext.prototype.createGain; AudioContext.prototype.createGain = function () { window.made++; return real.call(this); }; });
  await open('#study-london-system'); await page.locator('#under').waitFor(); await page.click('[data-step="-999"]'); await wait(100); await page.evaluate(() => { window.made = 0; }); await page.click('[data-step="1"]'); assert.ok(await made() > 0); const n = await made(); await page.click('[data-step="-1"]'); assert.equal(await made(), n); // only forward
  await open('#settings'); await page.click('[data-sound=off]'); const m = await made(); await open('#study-london-system'); await page.click('[data-step="1"]'); assert.equal(await made(), m); await open('#settings'); await page.click('[data-sound=on]');
});
test('a pawn promotes to the piece you choose, or always to a queen', async () => {
  const on = (s, p) => page.locator(`.pc[data-s=${s}][data-p=${p}]`).waitFor(), box = page.locator('#promote'), move = async (a, b) => { await square(a); await square(b); }, set = v => page.evaluate(v => { const s = JSON.parse(localStorage.settings); s.queen = v; localStorage.settings = JSON.stringify(s); }, v);
  const start = async v => { await set(v); await open('#study-london-system'); await page.reload(); await page.locator('#under').waitFor(); await page.click('[data-step="-999"]'); for (const u of 'h2h4 g7g5 h4g5 h7h6 g5h6 a7a6 h6h7 a6a5'.split(' ')) await move(u.slice(0, 2), u.slice(2)); await on('a5', 'bp'); };
  await start(false); await move('h7', 'g8'); assert.ok(await box.isVisible()); assert.equal(await box.locator('button').count(), 4); await shot('promote');
  await square('d4'); assert.ok(!await box.isVisible()); await on('h7', 'wp'); assert.ok(await page.locator('.pc[data-s=h7]').isVisible()); // beside it: not played
  await move('h7', 'g8'); await page.click('[data-promo=n]'); await on('g8', 'wn'); assert.match(await text('.moves'), /hxg8=N/); assert.ok(!await box.isVisible());
  for (const u of 'a5a4 a2a3 b7b5 b2b3 a4b3 a3a4 b3c2 a4b5'.split(' ')) await move(u.slice(0, 2), u.slice(2)); await move('c2', 'b1'); assert.ok(await box.isVisible()); await shot('promote-black'); await page.click('[data-promo=q]'); await on('b1', 'bq');
  await start(true); await move('h7', 'g8'); await on('g8', 'wq'); assert.ok(!await box.isVisible()); await set(false); await open('#studies'); await page.reload();
});
test('minigames: crazy puzzles', async () => {
  const low = async s => (await text(s)).toLowerCase(), all = load('crazy.json'), said = re => page.waitForFunction(r => new RegExp(r, 'i').test(document.querySelector('.say')?.textContent), re.source);
  const move = async u => { await square(u.slice(0, 2)); await square(u.slice(2, 4)); }, arrows = () => page.locator('#arrows line').count(), saved = () => page.evaluate(() => JSON.parse(localStorage.minigames).crazy);
  const pieces = () => page.locator('.pc').evaluateAll(l => l.map(e => e.dataset.s + e.dataset.p).sort().join()), layout = g => g.board().flat().filter(Boolean).map(x => x.square + x.color + x.type).sort().join();
  const solve = async p => { const g = new Chess(p.fen); for (const [i, u] of p.m.entries()) { if (i % 2 === 0) { await move(u); if (u[4]) await page.click(`[data-promo=${u[4]}]`); } else await said(/^right, now/); g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); await wait(200); assert.equal(await pieces(), layout(g)); } await said(/^checkmate/); };
  await page.evaluate(() => localStorage.removeItem('minigames')); await open('#minigames'); await page.reload(); await page.locator('.card', { hasText: 'crazy' }).click(); await said(/mate in/); const p = all[0], g = new Chess(p.fen);
  assert.equal(await low('#above b'), p.t); assert.equal(await pieces(), layout(g)); assert.equal(await arrows(), 0); assert.ok(!await page.locator('#eval').isVisible()); await shot('crazy');
  // a wrong move goes back, a hint shows the arrow
  const wrong = g.moves({ verbose: true }).find(m => !m.promotion && m.from + m.to !== p.m[0].slice(0, 4) && !m.san.endsWith('#')); await move(wrong.from + wrong.to);
  await said(/^not .*, try again/); assert.equal(await page.locator('.say .san').textContent(), wrong.san); assert.equal(await pieces(), layout(g)); assert.equal(await arrows(), 0); await shot('crazy-wrong');
  await page.click('[data-do=hint]'); assert.equal(await arrows(), 0); assert.equal(await page.locator('.tip').count(), 1); await page.click('[data-do=hint]'); assert.equal(await arrows(), 1); await shot('crazy-hint'); await solve(p); assert.match(await low('#top'), /1 solved/); assert.deepEqual(await saved(), { total: 1, done: [p.id] }); await shot('crazy-solved');
  await page.keyboard.press('Enter'); await said(/mate in/); assert.equal(await low('#above b'), all[1].t);
  // a solved one doesn't come back until all are done; here only one with a knight for a pawn is left
  const k = all.find(p => p.m.some(u => u[4] === 'n')); await page.evaluate(done => localStorage.setItem('minigames', JSON.stringify({ crazy: { total: 60, done } })), all.filter(x => x !== k).map(x => x.id));
  await page.reload(); await said(/mate in/); assert.equal(await low('#above b'), k.t); await solve(k); await page.click('[data-do=next]'); await said(/mate in/); assert.deepEqual(await saved(), { total: 61, done: [] });
  await page.click('#top button'); await page.locator('.card').first().waitFor(); assert.match(await low('#panel'), /61 solved/);
});
test('account: logging in, a second device, working offline, logging out and deleting', async () => {
  const main = page, two = await (await device()).newPage(), problems = []; two.on('pageerror', e => problems.push(e.message)); two.on('console', m => { if (m.type() === 'error' && /Content Security/.test(m.text())) problems.push(m.text()); });
  const on = async (p, f) => { page = p; try { return await f(); } finally { page = main; } }, get = (p, k) => p.evaluate(k => JSON.parse(localStorage.getItem(k)), k), kept = p => p.locator('#saved', { hasText: 'everything is saved' }).waitFor(), log = (p, who) => p.locator(`a.login[href^="/api/login/${who}"]`).click(), rows = t => env.DB.db.prepare('SELECT * FROM ' + t).all();
  await page.evaluate(() => { localStorage.setItem('puzzleRating', '{"rating":1700,"n":9,"solved":9,"best":4}'); localStorage.removeItem('lichess'); localStorage.removeItem('rush'); }); await open('#account'); await page.locator('.login').nth(1).waitFor(); await shot('account-out'); await page.reload(); await log(page, 'lichess'); await kept(page); await shot('account');
  assert.equal(new URL(page.url()).search, ''); assert.equal(await page.inputValue('#myName'), 'LiTester'); assert.equal((await get(page, 'lichess')).name, 'LiTester'); assert.ok(!(await page.evaluate(() => document.cookie)).includes('lichess')); assert.equal(rows('users').length, 1); assert.ok(!rows('saves')[0].data.includes('"token"')); // the token stays in the browser
  assert.equal(JSON.parse(rows('saves')[0].data).puzzleRating.rating, 1700); await page.fill('#myName', 'Art'); await page.waitForFunction(() => fetch('/api/me').then(r => r.json()).then(d => d.user.name === 'Art'));
  // the other device did something else before it logged in, with Google that was added to the same account
  await log(page, 'google'); await page.locator('.learned li').nth(1).waitFor(); assert.equal(rows('users').length, 1);
  await on(two, async () => { await open('#studies'); await page.click('[data-do=add]'); await page.click('[data-fav=ruy-lopez]'); await page.click('#openings-window [data-close]'); await page.evaluate(() => localStorage.setItem('rush', '{"best":12,"runs":1,"solved":12}')); await page.reload(); await open('#account'); await log(page, 'google'); await kept(page); await page.click('nav a[href="#stats"]'); await page.getByText('1700').waitFor(); assert.match(await text('#panel'), /12\s+record/); await page.click('nav a[href="#studies"]'); await page.locator('[data-open=ruy-lopez]').waitFor(); });
  await page.reload(); await open('#studies'); await page.locator('[data-open=ruy-lopez]').waitFor(); assert.equal((await get(page, 'rush')).best, 12); assert.equal((await get(page, 'puzzleRating')).rating, 1700); // and back on the first one
  // a change goes along by itself; one that can't be sent waits
  const version = () => rows('saves')[0].version, v = version(); await page.click('[data-open=ruy-lopez]'); await page.locator('#panel .star').click(); for (let i = 0; i < 80 && version() === v; i++) await wait(100); assert.ok(version() > v); assert.ok(!JSON.parse(rows('saves')[0].data).settings.fav.includes('ruy-lopez'));
  down = true; await page.locator('#panel .star').click(); await page.click('nav a[href="#account"]'); await page.locator('#saved', { hasText: 'not saved' }).waitFor({ timeout: 9000 }); await page.click('[data-do=logout]'); await page.locator('#msg', { hasText: 'couldn\'t be saved' }).waitFor(); assert.ok(await get(page, 'puzzleRating')); down = false;
  await on(two, async () => { await page.reload(); await open('#puzzles'); await page.evaluate(() => {}); await open('#studies'); await page.locator('[data-open]').first().waitFor(); }); // meanwhile somewhere else
  await page.click('[data-do=logout]'); await page.locator('a.login').first().waitFor(); assert.equal(await get(page, 'puzzleRating'), null); assert.equal(await get(page, 'lichess'), null); assert.equal(await get(page, 'account'), null); assert.ok(JSON.parse(rows('saves')[0].data).settings.fav.includes('ruy-lopez')); assert.equal(rows('sessions').length, 1);
  await on(two, async () => { await page.reload(); await open('#account'); await kept(page); await page.click('[data-do=erase]'); assert.equal(rows('users').length, 1); await page.click('[data-do=erase]'); await page.locator('#msg', { hasText: 'deleted' }).waitFor(); }); for (const t of ['users', 'identities', 'sessions', 'saves']) assert.equal(rows(t).length, 0, t); assert.equal((await get(two, 'puzzleRating')).rating, 1700);
  await on(two, async () => { for (const p of ['privacy', 'terms']) { await page.goto(base + p); await shot(p); assert.ok((await text('main')).length > 900); } }); assert.deepEqual(problems, []); await two.context().close();
  await page.goto(base + '?login=taken#account'); await page.locator('#msg', { hasText: 'another account' }).waitFor(); assert.equal(new URL(page.url()).search, '');
});
test('while the site loads you see the page in outline', async () => {
  let go; const held = new Promise(r => { go = r; }); await page.route('**/data/openings.json*', async r => { await held; await r.continue().catch(() => {}); });
  for (const [h, view, board] of [['studies', 'studies', false], ['study-london-system', 'study', true], ['puzzles', 'puzzles', true], ['stats', 'stats', false]]) {
    await page.goto('about:blank'); await page.goto(base + '#' + h, { waitUntil: 'commit' }); await page.locator('.ph').first().waitFor(); assert.equal(await page.evaluate(() => document.body.dataset.view), view); assert.equal(await page.locator('#board').isVisible(), board); await shot('loading-' + view);
  }
  go(); await page.locator('.tile').first().waitFor(); assert.equal(await page.locator('.ph, body.loading').count(), 0);
  await page.unroute('**/data/openings.json*');   await open('#study-london-system'); await page.reload(); await page.locator('#eng').waitFor(); assert.equal(await page.locator('.ph').count(), 0);
  const listed = await page.locator('link[rel=modulepreload]').evaluateAll(l => l.map(e => e.getAttribute('href')).filter(h => h.startsWith('js/')).map(h => h.split('?')[0]).sort()); assert.deepEqual(listed, readdirSync(join(root, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f).sort()); // a new file belongs in index.html too
});
test('the headers fit the small scripts in index.html', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8'), headers = readFileSync(join(root, '_headers'), 'utf8'); for (const [, s] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.ok(headers.includes(`'sha256-${createHash('sha256').update(s).digest('base64')}'`), 'run python3 tools/build_headers.py');
});
test('nothing sticks out on a phone, and no script errors', async () => {
  await page.setViewportSize({ width: 390, height: 780 });
  for (const h of ['studies', 'study-london-system', 'play-london-system', 'games', 'import', 'puzzles', 'rush', 'mistakes', 'stats', 'settings', 'account', 'minigames', 'minigame-blind', 'minigame-crazy']) { await open('#' + h); if (h === 'settings') { await page.click('[data-rating-by=chesscom]'); await page.focus('.info button'); } await wait(300); if (h.startsWith('play') || h === 'puzzles' || h === 'minigame-crazy') assert.ok(await page.locator('.toolbar small').first().isVisible()); await shot('phone-' + h); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, h); }
  const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await open('#play-london-system'); await page.click('[data-small] summary'); await page.click('#options summary'); await shot('phone-flashcards-options'); await fits(); await page.click('[data-small] summary'); await open('#studies'); await page.click('[data-do=add]'); await shot('phone-openings'); await fits(); await page.keyboard.press('Escape'); await page.click('[data-do=add]'); await page.click('[data-create]'); await page.locator('#ownName').waitFor(); await square('e2'); await square('e4'); await shot('phone-make'); await fits(); await page.click('[data-do=erase]'); await page.click('[data-do=erase]'); await page.locator('[data-do=add]').waitFor(); await open('#study-london-system');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await shot('phone-study-light'); await page.click('[data-do=branches]'); await shot('phone-branches-light'); await fits(); await page.setViewportSize({ width: 1280, height: 820 }); await shot('branches-light'); await page.keyboard.press('Escape'); await shot('study-light'); await open('#studies');
  await page.setViewportSize({ width: 1280, height: 820 }); await shot('studies-light'); await page.setViewportSize({ width: 390, height: 780 }); await open('#minigame-blind');
  await page.click('[data-do=look]'); await shot('phone-blind-look'); await page.locator('#ask').waitFor({ timeout: 8000 }); await shot('phone-blind-ask'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await page.click('[data-piece=none]'); await shot('phone-blind-done');
  await open('#play-london-system'); await myTurn(); await shot('phone-play-light');
  await page.setViewportSize({ width: 390, height: 1100 }); await open('#games'); await page.locator('[data-game]', { hasText: 'Foe2' }).click(); await page.locator('[data-do=moment]').waitFor({ timeout: 60000 }); await shot('phone-review'); assert.match(await text('#above'), /Foe2/); assert.match(await text('#under'), /you/); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  assert.deepEqual(errors, []);
});

test('games: your accuracy in the list after a review, and a review you leave goes on', async () => {
  await page.setViewportSize({ width: 1280, height: 820 }); await page.evaluate(() => localStorage.removeItem('reviews')); await open('#games'); await page.reload(); await page.locator('[data-game]').first().waitFor(); assert.equal(await page.locator('.accuracy').count(), 0);
  const game = page.locator('[data-game]', { hasText: 'Foe2' }); await game.click(); await page.waitForFunction(() => document.querySelector('#prog')?.value > 1); await page.click('[data-go="#games"]'); await game.waitFor(); assert.equal(await page.locator('.accuracy').count(), 0);
  await game.click(); await page.locator('[data-do=moment]').waitFor({ timeout: 60000 }); const mine = await page.locator('.acc strong').first().textContent(); await page.click('[data-go="#games"]');
  assert.equal((await game.locator('.accuracy').textContent()).replace(/\s+/g, ' '), `${Math.round(+mine)}% accuracy`); await shot('games-accuracy'); await page.reload(); await game.locator('.accuracy').waitFor(); await page.setViewportSize({ width: 390, height: 780 }); await shot('phone-accuracy'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390); await page.setViewportSize({ width: 1280, height: 820 });
});

test('puzzles: from the mistakes in your own games', async () => {
  // 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 and White plays d3 instead of the mate; in the other game Black gives a queen away
  const moves = 'e4 e5 Qh5 Nc6 Bc4 Nf6 d3 Nxh5 a3 a6'.split(' '), evals = moves.map(() => [30, 'a4', 20]); evals.push([30, 'a4', 20]); evals[6] = [9999, 'Qxf7#', 40]; evals[7] = [-700, 'Nxh5', 0];
  const game = (id, more) => ({ id, t: Date.now(), side: 'w', opp: 'Rival', mine: 1500, elo: 1500, score: 0, speed: 'rapid', op: 'Test', moves, ...more });
  await page.evaluate(([g, e]) => { localStorage.setItem('was', JSON.stringify([localStorage.games, localStorage.reviews])); localStorage.games = JSON.stringify([]); localStorage.removeItem('missed'); localStorage.removeItem('reviews'); }, []); await open('#mistakes'); await page.reload(); await page.getByText('import those first').waitFor(); await shot('mistakes-none'); await page.click('.go'); await page.locator('#u1').waitFor();
  await page.evaluate(([g, e]) => { localStorage.games = JSON.stringify(g); localStorage.reviews = JSON.stringify({ m1: e }); }, [[game('m1')], evals]); await open('#puzzles'); await page.reload(); await mode('mistakes'); await page.getByText('what did you miss?').waitFor(); const where = await stage(); await shot('mistakes');
  const move = async (a, b) => { await square(a); await square(b); };
  await move('d2', 'd3'); assert.match(await text('#above'), /not d3, try again\s+that's what you played in the game/); await page.click('[data-do=hint]'); assert.match(await text('#above'), /move the queen/); await move('h5', 'f7'); assert.match(await text('#above'), /solved\s+you played d3 against Rival/); assert.deepEqual(await stage(), where); await shot('mistakes-solved');
  assert.equal(await page.evaluate(() => localStorage.getItem('missed')), null); await page.click('[data-do=analyze]'); await page.locator('#eng').waitFor(); await page.click('[data-do=back]'); await page.getByText('solved', { exact: true }).waitFor(); // with a mistake it comes back
  await page.click('[data-do=next]'); await page.getByText('what did you miss?').waitFor(); await move('h5', 'f7'); assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.missed)), { done: ['m1#6'], n: 1 }); assert.equal(await text('.rating b'), '0');
  // a game that wasn't reviewed is gone through here
  await page.evaluate(g => { localStorage.games = JSON.stringify(g); localStorage.removeItem('reviews'); localStorage.removeItem('missed'); }, [game('m2')]); await page.reload(); await page.getByText('looking for moves you missed').waitFor(); await shot('mistakes-looking'); await page.getByText('what did you miss?').waitFor({ timeout: 30000 }); await move('h5', 'f7'); assert.match(await text('#above'), /solved/); await open('#games'); await page.locator('.accuracy').waitFor();
  for (const m of ['rush', 'puzzles', 'mistakes']) { await open('#puzzles'); if (m !== 'puzzles') await mode(m); }
  await page.click('.menu summary'); await shot('puzzle-menu'); await page.mouse.click(5, 300); assert.ok(!await page.locator('.menu button').first().isVisible()); // a click beside it closes it
  await page.evaluate(() => { const [g, r] = JSON.parse(localStorage.was); localStorage.removeItem('was'); localStorage.removeItem('missed'); if (g) localStorage.games = g; if (r) localStorage.reviews = r; else localStorage.removeItem('reviews'); }); await open('#studies'); await page.reload();
});

test('the menu is at the bottom on a phone and covers nothing', async () => {
  await page.setViewportSize({ width: 390, height: 780 });
  for (const h of ['studies', 'games', 'puzzles', 'mistakes', 'minigames', 'study-london-system', 'play-london-system', 'stats', 'settings']) {
    await open('#' + h); await page.waitForTimeout(150); const m = await page.locator('.links').boundingBox(); assert.equal(Math.round(m.y + m.height), 780); assert.ok(m.width >= 370); assert.ok(await page.evaluate(() => { scrollTo(0, 1e6); const top = document.querySelector('.links').getBoundingClientRect().top; return [...document.querySelectorAll('main button, footer a')].filter(e => e.offsetParent && !e.closest('.moves,ul,dialog')).every(e => e.getBoundingClientRect().bottom <= top + 1); }), h); await page.evaluate(() => scrollTo(0, 0)); await shot('tabs-' + h);
  }
  await open('#studies'); await page.click('.links a[href="#puzzles"]'); await page.locator('.links a[href="#puzzles"][aria-current]').waitFor(); await page.setViewportSize({ width: 1280, height: 820 }); assert.ok(await page.locator('.links .icon').first().isVisible()); assert.ok((await page.locator('.links').boundingBox()).y < 60); await shot('menu');
  for (const w of [600, 780, 860]) { await page.setViewportSize({ width: w, height: 800 }); assert.ok((await page.locator('header').boundingBox()).height < 90, String(w)); } await page.setViewportSize({ width: 1280, height: 820 });
});

test('on a phone nothing zooms, and scrolling still works', async () => {
  const phone = await device({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }), p = await phone.newPage(), scale = () => p.evaluate(() => visualViewport.scale), cdp = await phone.newCDPSession(p);
  const pinch = async () => { const at = d => [{ x: 195 - d, y: 400, id: 0 }, { x: 195 + d, y: 400, id: 1 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(20) }); for (let d = 30; d < 160; d += 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(d) }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  for (const h of ['studies', 'study-london-system', 'puzzles', 'settings', 'games']) {
    await p.goto(base + '#' + h); await p.reload(); await p.waitForFunction(() => !document.body.classList.contains('loading'));
    for (const y of [200, 600]) { await p.touchscreen.tap(195, y); await p.touchscreen.tap(195, y); } await p.keyboard.press('Escape'); await pinch(); await p.waitForTimeout(300);
    assert.equal(await scale(), 1, h); assert.ok(await p.evaluate(() => [...document.querySelectorAll('input,select,textarea')].every(e => parseFloat(getComputedStyle(e).fontSize) >= 16)), h);
  }
  await p.goto(base + '#settings'); await p.reload(); await p.waitForFunction(() => !document.body.classList.contains('loading'));
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 195, y }] : [] }); await touch('touchStart', 600); for (let y = 590; y >= 400; y -= 10) { await touch('touchMove', y); await p.waitForTimeout(16); } await touch('touchEnd'); await p.waitForTimeout(300);
  assert.ok(await p.evaluate(() => scrollY) > 100); await phone.close();
});
