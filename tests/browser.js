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

// Answers for the puzzle page, one per request. Without any, Lichess can't be reached.
const puzzles = []; let puzzlesAsked = 0;
const liPuzzle = (id, pgn, solution) => ({ game: { id: 'g' + id, perf: { key: 'rapid', name: 'Rapid' }, rated: true, players: [], pgn, clock: '10+0' }, puzzle: { id, rating: 1432, plays: 10, solution, themes: ['opening'], initialPly: pgn.split(' ').length - 1 } });

let browser, page, base, asked = 0; const errors = [];
const wait = ms => page.waitForTimeout(ms), text = s => page.locator(s).innerText();
const shot = async n => { if (process.env.SHOTS) { await mkdir(process.env.SHOTS, { recursive: true }); await wait(250); await page.screenshot({ path: join(process.env.SHOTS, n + '.png') }); } };
const played = () => page.locator('.words span:not(.caret)').allInnerTexts();
const square = async s => { const b = await page.locator(`[data-sq=${s}]`).boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
const myTurn = async () => { await page.locator('[data-do=hint],[data-do=takeback]').first().waitFor({ timeout: 15000 }); const g = new Chess(); (await played()).forEach(m => g.move(m)); return g; };
const play = async san => { const g = await myTurn(), m = g.move(san || pos[key(g.fen())].m); await square(m.from); await square(m.to); };
const open = async hash => { await page.goto(base + hash, { waitUntil: 'domcontentloaded' }); await page.locator('#panel > :not([hidden])').first().waitFor(); };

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
    if (u.includes('/api/puzzle/next')) { puzzlesAsked++; const p = puzzles.shift(); return p ? p === 429 ? r.fulfill({ status: 429, headers: cors }) : send(p) : r.abort(); }
    if (u.includes('explorer.')) { asked++; return send({ white: 6000, draws: 1000, black: 3000, moves: new Chess(new URL(u).searchParams.get('fen')).moves().slice(0, 10).map((san, i) => ({ san, white: 300 * (i + 1), draws: 50, black: 150 })) }); }
    return r.abort();
  });
  page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
});
test.after(async () => { await browser?.close(); server.close(); });

test('studies: search finds one London, and its page is an analysis board', async () => {
  await open(''); await shot('studies'); await page.fill('#find', 'london system');
  assert.equal((await text('#found')).split('\n').filter(x => x.startsWith('London')).length, 1);
  await page.locator('#found [data-fold]').first().click(); await page.click('[data-analyze]'); await page.waitForFunction(() => document.querySelector('#eng')?.textContent.startsWith('best'));
  assert.match(await page.getAttribute('#eval', 'aria-label'), /equal|ahead/); await shot('study');
  await page.click('[data-step="-999"]'); await square('e2'); await square('e4'); assert.match(await text('#under'), /e4/);
});
test('flashplay: a whole line, analyze and back, then Stockfish plays on', async () => {
  await open('#study-london-system'); await page.click('[data-do=play]');
  await play(); await play(); const before = await myTurn().then(played); await shot('flashplay');
  await page.click('[data-do=analyze]'); await wait(300); await page.click('[data-do=back]'); await myTurn(); assert.deepEqual(await played(), before);
  while (pos[key((await myTurn()).fen())] && (await played()).length < 19) await play();
  await myTurn(); assert.ok((await played()).length >= 20);
  const deal = async () => { await page.click('[data-do=next]'); await myTurn(); assert.equal(await text('.nav .soft'), 'The full setup'); return (await played()).length; };
  let last = 0; for (let i = 0; i < 6; i++) { const n = await deal(); assert.notEqual(n, last); last = n; } // the only selected line, each time from another position
  assert.equal(await page.locator('#arrows line').count(), 0); // no arrow until you get it wrong
  await play('h4'); assert.match(await text('.say'), /Not h4\. The move is/); assert.equal(await page.locator('#arrows line').count(), 1);
});
test('flashplay as Black, and with the colours swapped', async () => {
  await open('#study-sicilian-defense'); await page.click('[data-do=play]'); await myTurn(); assert.deepEqual(await played(), ['e4']);
  await play('c5'); await myTurn(); assert.equal((await played()).length, 3);
  await page.click('[data-do=lines]'); await page.click('[data-side=w]'); await page.click('[data-do=play]'); await myTurn(); assert.deepEqual(await played(), []);
});
const row = id => page.locator(`[data-study="${id}"]`), chosen = id => row(id).locator('.chosen').innerText().then(t => t.replace(/\s+/g, ' ').trim()), fold = id => row(id).locator('[data-fold]');
const saved = () => page.evaluate(() => JSON.parse(localStorage.settings || '{}').sel), old = s => page.evaluate(s => { const c = JSON.parse(localStorage.settings || '{}'); c.sel = s; localStorage.settings = JSON.stringify(c); }, s);
test('studies: folding out, and flashplay with the selected line', async () => {
  await old({}); await open('#studies'); await page.reload(); await fold('london-system').waitFor(); assert.ok(await page.locator('.study').count() > 140);
  assert.equal(await chosen('london-system'), 'The full setup'); assert.equal(await page.locator('.lines').count(), 0); assert.equal(await page.locator('.study b', { hasText: 'London System' }).count(), 1);
  const heights = await page.locator('.study>button').evaluateAll(l => Math.min(...l.map(b => b.offsetHeight))); assert.ok(heights >= 44);
  await fold('caro-kann-defense').focus(); await page.keyboard.press('Enter'); assert.equal(await fold('caro-kann-defense').getAttribute('aria-expanded'), 'true'); assert.equal(new URL(page.url()).hash, '#studies');
  assert.ok(await fold('caro-kann-defense').evaluate(e => e === document.activeElement)); // the keyboard stays where it was
  const line = row('caro-kann-defense').locator('[data-only]').nth(2), name = await line.innerText(), first = await chosen('caro-kann-defense'); assert.notEqual(name, first);
  assert.equal(await row('caro-kann-defense').locator('[aria-pressed=true]').count(), 1); await line.click(); assert.equal(await chosen('caro-kann-defense'), name);
  assert.equal(await row('caro-kann-defense').locator('[aria-pressed=true]').innerText(), name); await fold('caro-kann-defense').scrollIntoViewIfNeeded(); await shot('studies-open');
  await fold('caro-kann-defense').click(); assert.equal(await page.locator('.lines').count(), 0); assert.equal(await chosen('caro-kann-defense'), name); assert.equal((await saved())['caro-kann-defense'].lines.length, 1);
  await row('caro-kann-defense').locator('[data-flash]').click(); await myTurn(); assert.equal(await text('.nav .soft'), name); await page.click('[data-do=next]'); await myTurn(); assert.equal(await text('.nav .soft'), name);
  await page.click('[data-do=lines]'); await page.locator('#eng').waitFor(); assert.equal(await page.locator('#panel [data-in]:checked').count(), 1); assert.equal(await text('#panel [data-line][aria-current]'), name); // the page of the study agrees
});
test('studies: further options, several lines, the same on the page of the study', async () => {
  await old({}); await open('#studies'); await page.reload(); await fold('london-system').click(); const l = row('london-system'); await l.locator('[data-options]').click(); await shot('studies-options');
  assert.equal(await l.locator('[data-in]:checked').count(), 1); await l.locator('[data-in=setup]').click(); assert.ok(await l.locator('[data-in=setup]').isChecked()); assert.equal(await chosen('london-system'), 'The full setup'); // the last one stays
  await l.locator('[data-in=h-file]').check(); await l.locator('[data-in=dutch]').check(); await l.locator('[data-opt=any]').check(); assert.equal(await chosen('london-system'), 'The full setup +2');
  await fold('london-system').scrollIntoViewIfNeeded(); await shot('studies-several'); await l.locator('[data-options]').click(); assert.equal(await l.locator('[aria-pressed=true]').count(), 3); await l.locator('[data-options]').click();
  await l.locator('[data-analyze]').click(); await page.locator('#eng').waitFor(); assert.equal(await page.locator('[data-in]:checked').count(), 3); assert.ok(await page.locator('[data-opt=any]').isChecked());
  await page.click('[data-small] summary'); await page.check('[data-all=small]'); await page.check('[data-all=main]'); await page.reload(); assert.match(await text('[data-small] summary'), /\((\d+) of \1 added\)/);
  await page.uncheck('[data-all=main]'); await page.click('[data-small] summary'); await page.uncheck('[data-all=small]'); await page.uncheck('[data-opt=any]'); assert.deepEqual(await saved(), {}); // back to the first line, nothing saved
});
test('studies: what older versions saved still works', async () => {
  const progress = await page.evaluate(() => localStorage.progress); assert.ok(progress.length > 50);
  await old({ 'london-system': { off: ['setup'], on: [], any: true, weak: false }, 'caro-kann-defense': { off: [], on: [], any: false, weak: false }, 'sicilian-defense': 5, 'french-defense': { lines: ['gone'] } });
  await open('#studies'); await page.reload(); await fold('london-system').waitFor(); assert.match(await chosen('london-system'), /^Black develops quietly \+2\d$/);
  for (const s of ['caro-kann-defense', 'sicilian-defense', 'french-defense']) assert.match(await chosen(s), /^[^+]+$/);
  await old([1]); await page.reload(); await fold('london-system').waitFor(); assert.equal(await chosen('london-system'), 'The full setup');
  const file = sel => ({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ progress: JSON.parse(progress), settings: { sel, side: null } })) });
  await open('#settings'); await page.setInputFiles('#file', file(null)); await page.locator('#msg', { hasText: 'imported' }).waitFor(); await open('#studies'); await row('sicilian-defense').locator('[data-flash]').click(); await myTurn();
  await open('#settings'); await page.setInputFiles('#file', file({ 'london-system': { off: [], on: ['r-d4-c6'] } })); await page.locator('#msg', { hasText: 'imported' }).waitFor(); await open('#studies'); assert.match(await chosen('london-system'), /^The full setup \+\d+$/);
  assert.deepEqual(await page.evaluate(() => Object.keys(JSON.parse(localStorage.progress).done)), Object.keys(JSON.parse(progress).done)); await old({}); await page.reload();
});
test('games: import, search, filter and removing', async () => {
  await open('#games'); await page.click('#panel [data-go]'); await page.fill('#u1', 'Tester'); await page.click('#run'); await page.locator('[data-game]').first().waitFor();
  const row = name => page.locator('[data-game]', { hasText: name }), result = l => l.locator('.res').getAttribute('aria-label');
  assert.equal(await page.locator('[data-game]').count(), 4); // not the aborted one, the one without moves, or the one from years ago
  assert.equal(await result(row('Foe3')), 'draw'); assert.equal(await result(row('Foe2')), 'lost'); assert.match(await row('Foe2').innerText(), /Foe2\s+\(1500\)\s+you\s+\(1510\)/); assert.doesNotMatch(await text('#games'), /\b(won|lost)\b/);
  await shot('games');
  await page.click('[data-do=findGame]'); await page.fill('#fg', 'foe3'); assert.equal(await page.locator('[data-game]').count(), 1); await page.fill('#fg', 'italian'); assert.match(await text('#gl'), /Foe2/); await page.click('[data-do=findGame]'); assert.equal(await page.locator('[data-game]').count(), 4);
  assert.match(await text('#openings'), /London System\s+2 games\s+50%/); await page.click('[data-do=filter]'); await shot('games-filter'); await page.click('[data-colour=b]'); assert.doesNotMatch(await text('#ol'), /London System/); assert.match(await text('#ol'), /Sicilian Defense\s+1 game\s+0%/);
  await page.click('[data-colour=""]'); await page.click('[data-by=win]'); assert.match(await page.locator('#ol li').first().innerText(), /London/); await page.locator('#openings h3').click(); assert.equal(await page.locator('.pop').count(), 0);
  await page.click('[data-do=findOpening]'); await page.fill('#fo', 'sicil'); assert.equal(await page.locator('#ol li').count(), 1); await page.click('[data-do=findOpening]');
  await page.click('nav .sub'); await shot('import'); await page.fill('#u1', ''); await page.fill('#u2', 'LiTester'); await page.click('#run'); await page.waitForFunction(() => document.querySelectorAll('[data-game]').length === 7);
  assert.equal(await result(row('Stockfish level 3')), 'lost');
  await page.click('nav .sub'); await page.click('[data-do=forget]'); assert.match(await text('#panel'), /removes all 7 games/); await page.click('[data-do=keep]'); await page.click('[data-do=forget]'); await page.click('[data-do=forget]');
  await page.fill('#u1', 'Tester'); await page.fill('#u2', ''); await page.click('#run'); await page.locator('[data-game]').first().waitFor(); assert.equal(await page.locator('[data-game]').count(), 4);
});
test('games: review, with key moments, arrows and kinds of moves', async () => {
  await open('#games'); await page.locator('[data-game]', { hasText: 'Foe2' }).click(); await page.locator('[data-do=moment]').waitFor({ timeout: 60000 });
  await page.click('[data-do=moment]'); assert.match(await text('.say'), /brilliant|great|mistake|miss|blunder/); assert.ok(await page.locator('#badge').isVisible()); await shot('review');
  assert.match(await text('#above'), /Foe2\s+\(1500\)/); assert.match(await text('#under'), /you\s+\(1510\)/);
  const kind = page.locator('.kind:not(:disabled)').first(), name = await kind.getAttribute('data-kind'); await kind.click(); // a row of the table goes to the first move of that kind
  assert.ok(await page.locator(`#badge.${name}`).isVisible()); assert.match(await text('[data-do=nextKind]'), /next/); await shot('review-kind'); await page.click('[data-do=nextKind]'); assert.ok(await page.locator(`#badge.${name}`).isVisible());
  await page.click('[data-do=moment]'); assert.equal(await page.locator('[data-do=nextKind]').count(), 0);
  // the best move shows by itself only after a bad move; otherwise there's a button for it
  for (let p = 1, asked = false; p <= 13; p++) {
    await page.click(`[data-ply="${p}"]`); const bad = /inaccuracy|mistake|miss|blunder/.test(await text('.say')), button = page.locator('[data-do=best]'), best = page.locator('#arrows g');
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
test('puzzles: from Lichess, a wrong move, a hint, another mate, and the built-in ones', async () => {
  const on = (s, p) => page.locator(`.pc[data-s=${s}][data-p=${p}]`).waitFor(), move = async u => { await square(u.slice(0, 2)); await square(u.slice(2, 4)); }, arrows = () => page.locator('#arrows line').count();
  puzzles.push(liPuzzle('legal', 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6', ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5']), liPuzzle('mate', 'e4 e5 Qh5 Nc6 Bc4 Nf6', ['c4f7']), 429);
  await open('#games'); await page.click('nav a[href="#puzzles"]'); await on('g4', 'bb'); assert.match(await text('#panel'), /white to move/); assert.doesNotMatch(await text('#panel'), /1432/); await shot('puzzles');
  await move('h2h3'); assert.match(await text('.say'), /not h3/); await on('h2', 'wp'); assert.equal(await arrows(), 0);
  await page.click('[data-do=analyze]'); await page.waitForFunction(() => document.querySelector('#eng')?.textContent.startsWith('best')); await on('g4', 'bb'); assert.doesNotMatch(await text('#panel'), /London/); await move('h2h3'); await on('h3', 'wp'); await shot('puzzles-analyze'); // the analysis changes nothing in the puzzle
  await page.click('[data-do=back]'); await on('h2', 'wp'); assert.match(await text('#panel'), /white to move/);
  await page.keyboard.press('h'); assert.equal(await arrows(), 1); await move('f3e5'); await on('d1', 'bb'); assert.equal(await arrows(), 0);
  await page.keyboard.press('ArrowLeft'); await on('d1', 'wq'); await page.keyboard.press('ArrowRight'); await on('d1', 'bb');
  await move('c4f7'); await on('e7', 'bk'); await move('c3d5'); assert.match(await text('#panel'), /rating 1432\s+solved/); await shot('puzzles-solved');
  await page.keyboard.press('Enter'); await on('h5', 'wq'); await move('h5f7'); assert.equal(await text('.say'), 'solved'); assert.equal(puzzlesAsked, 2);
  await page.click('[data-do=next]'); await page.locator('[data-do=hint]').waitFor(); assert.equal(puzzlesAsked, 3); // too many requests: a built-in one
  const board = await page.locator('.pc').evaluateAll(l => l.map(e => e.dataset.s + e.dataset.p).sort().join());
  const p = load('puzzles.json').find(p => new Chess(p.fen).board().flat().filter(Boolean).map(x => x.square + x.color + x.type).sort().join() === board); assert.ok(p);
  for (const [i, u] of p.moves.entries()) if (i % 2 === 0) { await move(u); await wait(700); }
  assert.equal(await text('.say'), 'solved'); assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.puzzles)), [p.id]);
  await page.click('[data-do=next]'); await page.locator('[data-do=hint]').waitFor(); assert.equal(puzzlesAsked, 3); // and Lichess is left alone for a minute
});
test('Lichess login, statistics and settings', async () => {
  await open('#import'); await page.click('[data-do=login]'); await page.locator('[data-do=logout]').waitFor({ state: 'attached' });
  await open('#study-london-system'); await wait(400); assert.equal(asked, 0); assert.equal(await page.locator('#people').count(), 0); // closed: nothing is asked
  const first = () => page.locator('.ex b').first(); await page.click('[data-do=people]'); await first().waitFor(); assert.equal(await page.locator('.ex').count(), 8); assert.match(await text('#people'), /Lichess games around 1800, 10,000 games/); await shot('study-people');
  const was = await text('#people'), n = asked; for (let i = 0; i < 3; i++) await page.click('[data-step="-1"]'); await first().waitFor(); assert.notEqual(await text('#people'), was); assert.equal(asked, n + 1); // only where you stop
  const san = await first().innerText(); await first().click(); assert.ok((await text('.moves')).trim().endsWith(san));
  await open('#games'); await page.locator('[data-game]', { hasText: 'Foe2' }).click(); /* still open */ await first().waitFor(); await shot('review-people'); await first().click(); await page.locator('[data-do=back]').waitFor();
  await open('#settings'); assert.equal(await text('#rating'), '1510 on chess.com is about 1800 on Lichess.'); await shot('settings-chesscom'); const tip = page.locator('#tip'); assert.ok(!await tip.isVisible()); await page.hover('.info button'); assert.ok(await tip.isVisible()); await shot('settings-info'); await page.click('[data-rating-by=lichess]'); assert.match(await text('#rating'), /first/); // the rating
  await page.click('[data-rating-by=own]'); await page.fill('#own', '1900'); await page.press('#own', 'Tab'); await page.reload(); assert.equal(await page.locator('#own').inputValue(), '1900'); await shot('settings');
  await open('#study-london-system'); if (!await page.locator('#people').count()) await page.click('[data-do=people]'); await first().waitFor(); assert.match(await text('#people'), /around 1900/); await open('#settings');
  await page.click('[data-theme-set=light]'); await page.reload(); await page.locator('[data-theme-set]').first().waitFor(); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light'); await shot('settings-light');
  await page.click('[data-theme-set=dark]');
});
test('minigames: blind guessing', async () => {
  const low = async s => (await text(s)).toLowerCase(); // the page shows it in capitals
  await open('#studies'); await page.click('nav a[href="#minigames"]'); await shot('minigames'); await page.click('#panel .card');
  const pieces = () => page.locator('.pc').evaluateAll(l => Object.fromEntries(l.map(e => [e.dataset.s, e.dataset.p]))), current = () => page.locator('nav [aria-current]').innerText();
  const begin = page.locator('[data-do=look]'), ask = page.locator('#ask'), asked = () => page.locator('.sq.lm').getAttribute('data-sq');
  assert.equal(await current(), 'minigames'); await begin.waitFor(); assert.deepEqual(await pieces(), {}); await shot('blind-start');
  for (const hidden of ['#eval', '#arrows line']) assert.equal(await page.locator(hidden).filter({ visible: true }).count(), 0);
  // right, with the keyboard only
  await begin.focus(); await page.keyboard.press('Enter'); let layout = await pieces(); assert.ok(Object.keys(layout).length >= 8); await shot('blind-look');
  const from = page.locator('.pc').first(), was = await from.getAttribute('style'), b = await from.boundingBox(); await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 120, b.y + 90, { steps: 3 }); assert.equal(await from.getAttribute('style'), was); await page.mouse.up();
  await ask.waitFor({ timeout: 8000 }); assert.deepEqual(await pieces(), {}); await shot('blind-ask');
  const names = await page.locator('.choices button').evaluateAll(l => l.map(e => e.getAttribute('aria-label') || e.textContent)); assert.equal(new Set(names).size, 13); assert.ok(names.includes('white knight') && names.includes('empty'));
  const right = layout[await asked()] || 'none', tabs = await page.locator('.choices button').evaluateAll((l, p) => l.findIndex(e => e.dataset.piece === p) + 1, right);
  for (let i = 0; i < tabs; i++) await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
  assert.match(await low('#told'), /^right, it was/); assert.match(await low('.streak'), /streak 1 . best 1/); assert.deepEqual(await pieces(), layout); assert.equal(await page.locator('.sq.lm').count(), 1); await shot('blind-right');
  // wrong, in the light theme
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await page.keyboard.press('Enter'); layout = await pieces(); await ask.waitFor({ timeout: 8000 }); await shot('blind-ask-light');
  await page.click(`[data-piece=${layout[await asked()] === 'wq' ? 'bq' : 'wq'}]`); assert.match(await low('#told'), /^wrong, it was/); assert.match(await low('.streak'), /streak 0 . best 1/); await shot('blind-wrong-light');
  // leaving halfway stops the round
  await begin.click(); await page.click('#top button'); await page.locator('#panel .card').waitFor(); assert.match(await low('#panel'), /best streak 1/); await page.goBack(); await begin.waitFor(); await wait(5300); assert.equal(await low('[data-do=look]'), 'start'); assert.deepEqual(await pieces(), {});
  await page.reload(); await begin.waitFor(); assert.equal(await page.evaluate(() => localStorage.minigames), '{"blind":1}');
});
test('nothing sticks out on a phone, and no script errors', async () => {
  await page.setViewportSize({ width: 390, height: 780 });
  for (const h of ['studies', 'study-london-system', 'play-london-system', 'games', 'import', 'puzzles', 'settings', 'minigames', 'minigame-blind']) { await open('#' + h); if (h === 'settings') { await page.click('[data-rating-by=chesscom]'); await page.focus('.info button'); } await wait(300); await shot('phone-' + h); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, h); }
  await open('#studies'); await page.fill('#find', 'king'); await fold('kings-indian-defense').or(page.locator('[data-fold]').first()).first().click(); await page.locator('[data-options]').first().click(); await page.locator('[data-in]').nth(1).check(); await page.locator('[data-small] summary').first().click();
  await shot('phone-studies-options'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await page.fill('#find', ''); await fold('london-system').click(); await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await fold('london-system').scrollIntoViewIfNeeded(); await shot('phone-studies-light');
  await page.setViewportSize({ width: 1280, height: 820 }); await shot('studies-light'); await page.setViewportSize({ width: 390, height: 780 }); await open('#minigame-blind');
  await page.click('[data-do=look]'); await shot('phone-blind-look'); await page.locator('#ask').waitFor({ timeout: 8000 }); await shot('phone-blind-ask'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await page.click('[data-piece=none]'); await shot('phone-blind-done');
  assert.deepEqual(errors, []);
});
