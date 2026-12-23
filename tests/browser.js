// Clicks through the whole site in a real browser, with chess.com and Lichess replaced by made-up answers.
// Run with: npm run test:browser   (add SHOTS=folder to keep screenshots)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { Chess, key } from '../js/core.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const load = f => JSON.parse(readFileSync(join(root, 'data', f)));
const pos = { ...load('replies.json').pos, ...load('repertoire.json').pos };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
const server = http.createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
  try { const b = await readFile(join(root, p === '/' ? 'index.html' : p)); r.writeHead(200, { 'content-type': types[extname(p) || '.html'] || 'text/plain' }); r.end(b); } catch { r.writeHead(404); r.end(); }
});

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

let browser, page, base; const errors = [];
const wait = ms => page.waitForTimeout(ms), text = s => page.locator(s).innerText();
const shot = async n => { if (process.env.SHOTS) { await mkdir(process.env.SHOTS, { recursive: true }); await wait(250); await page.screenshot({ path: join(process.env.SHOTS, n + '.png') }); } };
const played = () => page.locator('.words span:not(.caret)').allInnerTexts();
const square = async s => { const b = await page.locator(`[data-sq=${s}]`).boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
const myTurn = async () => { await page.locator('[data-do=hint],[data-do=takeback]').first().waitFor({ timeout: 15000 }); const g = new Chess(); (await played()).forEach(m => g.move(m)); return g; };
const play = async san => { const g = await myTurn(), m = g.move(san || pos[key(g.fen())].m); await square(m.from); await square(m.to); };
const open = async hash => { await page.goto(base + hash, { waitUntil: 'domcontentloaded' }); await page.locator('#panel > *').first().waitFor(); };

test.before(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://localhost:${server.address().port}/`;
  const args = process.getuid?.() === 0 ? ['--no-sandbox'] : [];
  browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, channel: 'chrome' }));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx.route('**/*', async r => {
    const u = r.request().url(), send = j => r.fulfill({ json: j, headers: cors });
    if (u.startsWith(base)) return r.continue();
    if (u.endsWith('/archives')) return send({ archives: [...new Set([now - 800 * DAY, now - DAY].map(month))].map(m => 'https://api.chess.com/pub/player/tester/games/' + m) });
    if (u.endsWith('/games/' + month(now - 800 * DAY))) return send({ games: [chessCom(['1. c4 e5', '1-0', 'Tester', 'Long ago'], 99, now - 800 * DAY)] });
    if (u.endsWith('/games/' + month(now - DAY))) return send({ games: GAMES.map((g, i) => chessCom(g, i, now - DAY + i * 1000)) });
    if (u.includes('/api/games/user/')) return r.fulfill({ body: LICHESS.map(g => JSON.stringify(g) + '\n').join(''), contentType: 'application/x-ndjson', headers: cors });
    if (u.includes('lichess.org/oauth')) { const q = new URL(u).searchParams; return r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(q.get('redirect_uri') + '?code=abc&state=' + q.get('state'))})</script>` }); }
    if (u.includes('/api/token')) return send({ access_token: 'x' });
    if (u.includes('/api/account')) return send({ username: 'LiTester' });
    if (u.includes('explorer.')) return send({ white: 60, draws: 10, black: 30, moves: [{ san: 'd5', white: 30, draws: 5, black: 15 }] });
    return r.abort();
  });
  page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
});
test.after(async () => { await browser?.close(); server.close(); });

test('studies: search finds one London, and its page is an analysis board', async () => {
  await open(''); await shot('studies'); await page.fill('#find', 'london system');
  assert.equal((await text('#found')).split('\n').filter(x => x.startsWith('London')).length, 1);
  await page.locator('#found .item').first().click(); await page.waitForFunction(() => document.querySelector('#eng')?.textContent.startsWith('best'));
  assert.match(await page.getAttribute('#eval', 'aria-label'), /equal|ahead/); await shot('study');
  await page.click('[data-step="-999"]'); await square('e2'); await square('e4'); assert.match(await text('#under'), /e4/);
});
test('flashplay: a whole line, analyze and back, then Stockfish plays on', async () => {
  await open('#study-london-system'); await page.click('[data-do=play]');
  await play(); await play(); const before = await myTurn().then(played); await shot('flashplay');
  await page.click('[data-do=analyze]'); await wait(300); await page.click('[data-do=back]'); await myTurn(); assert.deepEqual(await played(), before);
  while (pos[key((await myTurn()).fen())] && (await played()).length < 19) await play();
  await myTurn(); assert.ok((await played()).length >= 20);
  await page.click('[data-do=next]'); await myTurn(); assert.notEqual(await text('.nav .soft'), 'The full setup');
  assert.equal(await page.locator('#arrows line').count(), 0); // no arrow until you get it wrong
  await play('h4'); assert.match(await text('.say'), /Not h4\. The move is/); assert.equal(await page.locator('#arrows line').count(), 1);
});
test('flashplay as Black, and with the colours swapped', async () => {
  await open('#study-sicilian-defense'); await page.click('[data-do=play]'); await myTurn(); assert.deepEqual(await played(), ['e4']);
  await play('c5'); await myTurn(); assert.equal((await played()).length, 3);
  await page.click('[data-do=lines]'); await page.click('[data-side=w]'); await page.click('[data-do=play]'); await myTurn(); assert.deepEqual(await played(), []);
});
test('smaller lines can be added and are remembered', async () => {
  await open('#study-london-system'); await page.click('#small summary'); await page.check('#allsmall'); await page.reload();
  assert.match(await text('#small summary'), /\((\d+) of \1 added\)/);
});
test('games: import, openings, and removing', async () => {
  await open('#games'); await page.fill('#u1', 'Tester'); await page.click('#run'); await page.locator('[data-game]').first().waitFor();
  assert.equal(await page.locator('[data-game]').count(), 4); // not the aborted one, the one without moves, or the one from years ago
  assert.match(await text('#games'), /Foe3 \(1500\)\s+black, draw/); assert.match(await text('#games'), /Foe2 \(1500\)\s+black, lost/); assert.match(await text('#games'), /Foe \(1510\)\s+white, won/);
  await shot('games');
  assert.match(await text('#openings'), /London System\s+2 games, 50% won/); await page.click('[data-colour=b]'); assert.doesNotMatch(await text('#openings'), /London System\s/); assert.match(await text('#openings'), /Sicilian Defense\s+1 game, 0% won/);
  await page.click('[data-colour=""]'); await page.click('[data-by=win]'); assert.match(await page.locator('#openings li').first().innerText(), /London/);
  await page.click('#again summary'); assert.ok(await page.locator('#paste').isVisible()); await shot('games-import');
  await page.fill('#u1', ''); await page.fill('#u2', 'LiTester'); await page.click('#run'); await page.waitForFunction(() => document.querySelectorAll('[data-game]').length === 7);
  assert.match(await text('#games'), /Stockfish level 3\s+white, lost/); assert.match(await text('#games'), /LiFoe \(1600\)\s+black, draw/);
  await page.click('[data-do=forget]'); assert.match(await text('#panel'), /removes all 7 games/); await shot('games-remove'); await page.click('[data-do=keep]'); assert.equal(await page.locator('[data-game]').count(), 7);
  await page.click('[data-do=forget]'); await page.click('[data-do=forget]'); assert.equal(await page.locator('[data-game]').count(), 0);
  await page.fill('#u1', 'Tester'); await page.fill('#u2', ''); await page.click('#run'); await page.locator('[data-game]').first().waitFor();
});
test('games: review, with arrows and kinds of moves', async () => {
  await open('#games'); await page.locator('[data-game]', { hasText: 'Foe2' }).click(); await page.locator('#graph').waitFor({ timeout: 60000 });
  await page.click('[data-do=mistake]'); assert.match(await text('.say'), /inaccuracy|mistake|miss|blunder/); assert.equal(await page.locator('#arrows .k').count(), 2); assert.equal(await page.locator('#arrows .best').count(), 1); await shot('review');
  await page.click('[data-ply="1"]'); assert.ok(await page.locator('#arrows .k').count() >= 1);
  assert.ok(!await page.getByText('inaccuracy', { exact: true }).isVisible()); await page.click('#kinds summary'); await page.click('[data-step="1"]'); assert.ok(await page.getByText('inaccuracy', { exact: true }).isVisible()); await shot('review-kinds');
  await page.click('[data-do=explore]'); await page.click('[data-do=back]'); await page.locator('#graph').waitFor();
  await page.click('nav a[href="#games"]'); await page.click('#openings summary'); await page.locator('[data-theirs]').first().click(); await page.locator('#eng').waitFor(); await page.click('[data-do=back]'); await page.locator('#games').waitFor();
});
test('Lichess login, statistics and settings', async () => {
  await open('#games'); await page.click('#again summary'); await page.click('[data-do=login]'); await page.locator('[data-do=logout]').waitFor({ state: 'attached' });
  await open('#study-london-system'); await page.click('#more summary'); await page.locator('.ex').first().waitFor();
  await open('#settings'); await page.click('[data-theme-set=light]'); await page.reload(); await page.locator('#rt').waitFor(); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light'); await shot('settings-light');
  await page.click('[data-theme-set=dark]');
});
test('nothing sticks out on a phone, and no script errors', async () => {
  await page.setViewportSize({ width: 390, height: 780 });
  for (const h of ['studies', 'study-london-system', 'play-london-system', 'games', 'settings']) { await open('#' + h); await wait(300); await shot('phone-' + h); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, h); }
  assert.deepEqual(errors, []);
});
