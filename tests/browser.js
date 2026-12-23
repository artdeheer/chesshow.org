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

const pgn = (moves, result, w, b) => `[Event "Live"]\n[White "${w}"]\n[Black "${b}"]\n[Result "${result}"]\n\n${moves} ${result}\n`;
const GAMES = [['1. d4 {[%clk 0:09:59]} 1... d5 2. Bf4 Nf6 3. e3 Nh5 4. Bg3 Nxg3', '0-1', 'Tester', 'Foe'], ['1. d4 d5 2. Bf4 h5 3. e3', '1-0', 'Tester', 'Foe'],
  ['1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke7', '1-0', 'Foe2', 'Tester']];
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
    if (u.endsWith('/archives')) return send({ archives: ['https://api.chess.com/pub/player/tester/games/2026/12'] });
    if (u.includes('games/2026')) return send({ games: GAMES.map((g, i) => ({ rules: 'chess', pgn: pgn(...g), url: 'https://chess.com/' + i, end_time: 1.79e9 + i, white: { username: g[2], rating: 1500 }, black: { username: g[3], rating: 1500 } })) });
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
test('games: import, review, and practise a mistake', async () => {
  await open('#games'); await page.fill('#u1', 'Tester'); await page.click('#run'); await page.locator('[data-game]').first().waitFor(); assert.equal(await page.locator('[data-game]').count(), 3); await shot('games');
  await page.locator('[data-game]').first().click(); await page.locator('#graph').waitFor({ timeout: 60000 }); await page.click('[data-do=mistake]'); assert.match(await text('.say'), /inaccuracy|mistake|blunder/); await shot('review');
  await page.click('[data-do=explore]'); await page.click('[data-do=back]'); await page.locator('#graph').waitFor();
  await page.click('nav a[href="#games"]'); await page.locator('[data-yours]').first().click(); await myTurn(); assert.equal((await played()).at(-1), 'Nh5');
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
