import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { missed, toLichess, Repertoire, Progress, analyse, follow, judge, pick, startAt, selection, openingStudy, setSide, review, openingBook, openingStats, playedLike, readPuzzle, ratePuzzle, difficulty, key, Chess, DAY } from '../js/core.js';
import { dayRatings, daily, graph, period, scale } from '../js/ratings.js';
import { doneNodes, fromFile, layout, lineIndex, lineTree, openingNames, pathOf, percent, ratingsText, realistic, sharedStart, treeRows } from '../js/explore.js';
import { FIRST_LINES } from '../data/first-lines.js';
import { blank, build, clean, copyOf, fromPgn as linesFromPgn, playMove } from '../js/own.js';
import { randomLayout, askSquare, MOST } from '../js/blind.js';
import { parsePgn, fromPgn, chessCom, lichess, puzzle } from '../js/remote.js';

const load = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const london = load('repertoire.json'), extra = load('replies.json');
const rep = new Repertoire({ ch: [...london.ch, { t: 'x', lines: extra.lines }], pos: { ...extra.pos, ...london.pos } });
const game = (s, score = 1) => ({ moves: s.split(' '), score, url: 'x' });

test('every line starts with White and every White move has one answer and a note', () => {
  for (const l of rep.lines) l.ks.forEach((k, i) => { if (i % 2 === 0) { assert.equal(rep.pos[k].m, l.m[i], l.id); assert.ok(l.small || rep.pos[k].n, l.id); } });
});
test('a study for Black: your moves are the second ones, and low evaluations are good', () => {
  const p = { m: 'c6', v: 30, top: [[20, ['e5']], [30, ['c6']], [44, ['c5']], [90, ['f6']]], n: 'x' };
  const r = new Repertoire({ ch: [{ t: 'x', lines: [{ id: 'a', m: ['e4', 'c6', 'd4', 'd5'] }, { id: 'b', m: ['e4', 'c6', 'Nc3', 'd5'] }] }], pos: {} }, 'b', 'test/');
  const g = new Chess(); g.move('e4'); const k = key(g.fen()); g.move('c6');
  assert.deepEqual(r.at[k], ['a', 'b']); assert.equal(r.byId.a.cards.length, 2); assert.equal(r.byId.a.cards[0], k);
  assert.deepEqual(Object.keys(r.replies), [key(g.fen())]); assert.deepEqual(Object.keys(r.replies[key(g.fen())]), ['d4', 'Nc3']);
  assert.equal(r.byId.a.done, 'test/a'); assert.equal(rep.byId.setup.done, 'setup');
  assert.deepEqual(['c6', 'e5', 'c5', 'f6', 'a6'].map(m => judge(p, m, 'b')), ['match', 'also', 'also', 'miss', 'miss']);
});
test('finds where you or your opponent left the lines', () => {
  assert.equal(follow(rep, 'd4 d5 Bf4 Nf6 e3 Nh5 Bg3'.split(' ')).out.by, 'you');
  const t = follow(rep, 'd4 d5 Bf4 h5 e3'.split(' ')); assert.equal(t.out.by, 'them'); assert.equal(t.out.san, 'h5');
});
test('another move order that comes back to a line is not a mistake', () => {
  assert.equal(follow(rep, 'd4 d5 Nf3 Nf6 Bf4 g6 e3 Bg7 h3'.split(' ')).out, null);
});
test('games without Bf4 are left out', () => {
  const r = analyse(rep, [game('e4 e5 Nf3'), game('d4 d5 c4 e6'), game('d4 d5 Bf4 Nf6 e3 Nh5 Bg3', 0)]);
  assert.equal(r.london, 1); assert.equal(r.yours[0].san, 'Bg3');
});
test('reviews spread out, and a mistake resets them', () => {
  const p = new Progress(); let now = 0; p.answer('k', true, now); assert.ok(!p.due('k', now)); assert.ok(p.due('k', DAY));
  p.answer('k', true, DAY); assert.ok(!p.due('k', 2 * DAY)); p.answer('k', false, 2 * DAY); assert.ok(p.due('k', 2 * DAY));
});
test('a near-equal move is not punished', () => {
  const k = rep.byId.setup.keys.at(-1); assert.equal(judge(rep.pos[k], 'O-O'), 'also'); assert.equal(judge(rep.pos[k], 'a3'), 'miss');
});
test('reads PGN with clocks, and filters on White', () => {
  const pgn = '[Event "a"]\n[White "Me"]\n[Black "X"]\n[Result "0-1"]\n\n1. d4 {[%clk 0:10:00]} 1... d5 {[%clk 0:09:58]} 2. Bf4 0-1\n';
  assert.equal(parsePgn(pgn + '\n' + pgn).length, 2); assert.equal(fromPgn(pgn, 'me')[0].score, 0); assert.equal(fromPgn(pgn, 'x')[0].score, 1);
});
test('positions alternate reviews with new lines and never repeat straight away', () => {
  const p = new Progress(), seen = []; let last = null;
  for (let i = 0; i < 6; i++) { const l = pick(p, rep.lines, last, 0); assert.notEqual(l.done, last); seen.push(l.id); l.cards.forEach(k => p.answer(k, i % 2 === 0, 0)); p.finish(l, 0); last = l.done; }
  assert.deepEqual(seen.slice(0, 2), [rep.lines[0].id, rep.lines[1].id]);
});
test('one line again and again: the start changes, and what needs work comes first', () => {
  const p = new Progress(), l = rep.byId.setup, n = l.cards.length, starts = []; let last = null;
  assert.equal(startAt(p, l, 0), 0);
  l.cards.slice(0, 3).forEach(k => p.answer(k, true, 0)); assert.equal(startAt(p, l, 0, { last: 0 }), 3); // on to what you haven't seen
  l.cards.slice(3).forEach(k => p.answer(k, true, 0)); p.finish(l, 1); // nothing needs work now
  for (let i = 0; i < 60; i++) { const s = startAt(p, l, 0, { last }); assert.notEqual(s, last); assert.ok(s >= 0 && s < n); starts.push(s); last = s; }
  assert.equal(new Set(starts).size, n);
  p.answer(l.cards[4], false, 0); assert.equal(startAt(p, l, 0, { last: 0 }), 4); assert.notEqual(startAt(p, l, 0, { last: 4 }), 4); assert.equal(startAt(p, l, 0, { weak: true }), 4);
  assert.equal(startAt(p, { cards: ['a'], done: 'a' }, 0, { last: 0 }), 0); assert.equal(startAt(p, { cards: [], done: 'b' }, 0, { last: 0 }), 0);
});
test('which lines are selected: the first main one, and what older versions saved', () => {
  const lines = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'x', small: true }, { id: 'y', small: true }], ids = s => selection(lines, s).lines.map(l => l.id).join('');
  for (const s of [undefined, null, 'text', 7, [], {}, { off: [], on: [], any: false, weak: false }, { off: 'a', on: null }, { off: ['gone'], on: [] }, { off: ['a', 'b', 'c'], on: [] }, { lines: [] }, { lines: ['gone', null] }, { lines: 'b' }]) assert.equal(ids(s), 'a', JSON.stringify(s));
  assert.equal(ids({ off: ['a'], on: [] }), 'bc'); assert.equal(ids({ off: [], on: ['y'] }), 'abcy'); assert.equal(ids({ off: ['a', 'b', 'c'], on: ['x'] }), 'x');
  assert.equal(ids({ lines: ['y', 'b'] }), 'by'); assert.equal(ids({ lines: ['c'], off: ['c'], on: ['x'] }), 'c');
  assert.deepEqual([selection(lines, { off: [], on: [], any: true, weak: 1 })].map(s => [s.any, s.weak]), [[true, false]]);
  for (const f of load('openings.json')) { const st = openingStudy(f); assert.deepEqual(selection(st.lines).lines, [st.lines[0]]); assert.ok(!st.lines[0].small); }
});
test('opening studies: one line per name, the right colour, and playable moves', () => {
  for (const f of load('openings.json')) {
    const st = setSide(openingStudy(f), openingStudy(f).side);
    assert.equal(new Set(st.lines.map(l => l.id)).size, st.lines.length, f.t);
    assert.ok(st.lines.some(l => !l.small), f.t);
  }
  const by = t => openingStudy(load('openings.json').find(f => f.t === t));
  assert.equal(by('Sicilian Defense').side, 'b'); assert.equal(by("Queen's Gambit").side, 'w');
});
test('the first line of well-known openings is chosen by hand', () => {
  const all = load('openings.json'), end = m => { const g = new Chess(); m.forEach(x => g.move(x)); return key(g.fen()); };
  for (const [t, name] of Object.entries(FIRST_LINES)) {
    const f = all.find(x => x.t === t); assert.ok(f, t); const { lines, stem } = openingStudy(f), l = lines[0];
    assert.equal(l.t, name, t); assert.ok(!l.small && l.m.length > stem.length, t); assert.ok(f.v.some(v => v[1] === name && v[2] === l.m.join(' ')), t); assert.ok(end(l.m));
    assert.deepEqual(lines.slice(1).filter(x => !x.small).map(x => x.t), lines.slice(1).filter(x => !x.small).map(x => x.t).sort((a, b) => a.localeCompare(b)), t); // the rest stays in order
  }
  const main = t => openingStudy(all.find(x => x.t === t)).lines[0].m.join(' ');
  assert.match(main('Ruy Lopez'), /Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6/); assert.match(main('Sicilian Defense'), /d6 d4 cxd4 Nxd4 Nf6 Nc3 a6/); assert.match(main("Queen's Gambit Declined"), /Be7 Bg5 O-O e3 Nbd7$/);
  const st = openingStudy(all.find(x => x.t === 'Ruy Lopez')); assert.deepEqual(selection(st.lines, { lines: ['alapin-defense'] }).lines.map(l => l.t), ['Alapin Defense']); // what someone chose stays
});
test('a review marks the blunder and not the best move', () => {
  const r = review([[20, 'e4'], [20, 'e5'], [30, 'Nf3'], [-900, 'x']], ['e4', 'e5', 'Qh5']);
  assert.equal(r.moves[0].kind, 'best'); assert.equal(r.moves[2].kind, 'blunder'); assert.ok(r.b.acc > r.w.acc);
});
// Every position is equal unless told otherwise, and the best move is one nobody played.
const kind = (moves, i, evals) => { moves = moves.split(' '); const e = moves.map(() => [0, 'x', 0]); e.push([0, null]); Object.assign(e, evals); return review(e, moves).moves[i].kind; };
test('kinds of moves: brilliant, great, miss and book', () => {
  assert.equal(kind('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1', 8, { 8: [300, 'Nxe5', 100], 9: [300, 'x', 0] }), 'brilliant'); // leaves the queen
  assert.equal(kind('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6', 6, { 6: [0, 'Bxc6', -300] }), 'great'); // a trade isn't a sacrifice
  assert.equal(kind('e4 d5 exd5 Qxd5', 3, { 3: [0, 'Qxd5', 300] }), 'best'); // taking back is nothing special
  assert.equal(kind('e4 e5 Nf3 f6 a3', 4, { 3: [0, 'Nc6', -50], 4: [300, 'Nxe5', 0] }), 'miss');
  assert.equal(review([[20, 'x'], [20, 'x'], [20, 'x']], ['e4', 'e5'], 1).moves[0].kind, 'book');
  assert.equal(review([[20, 'e4'], [20, 'x']], ['e4']).moves[0].kind, 'best'); // saved by an older version
});
test('openings are recognized by position, and counted per colour', () => {
  const book = openingBook(load('openings.json')), name = s => book(s.split(' ')).name;
  assert.equal(name('d4 d5 Bf4 Nf6 e3'), 'London System'); assert.equal(name('d4 e6 e4 d5'), 'French Defense'); assert.ok(book('e4 e5 h4 h5 a4 a5'.split(' ')).book < 6);
  const g = (op, side, score) => ({ op, side, score }), l = [g('A', 'w', 1), g('A', 'w', 0), g('A', 'b', .5), g('B', 'b', 1), g('B', 'b', null)];
  assert.deepEqual(openingStats(l).map(o => [o.name, o.n, o.win]), [['A', 3, 33], ['B', 1, 100]]); assert.equal(openingStats(l, '', 'win')[0].name, 'B'); assert.equal(openingStats(l, 'w').length, 1);
});
test('import: the period, unfinished games and opponents without a name', async () => {
  const real = globalThis.fetch, now = Date.now(), asked = [], ago = d => new Date(now - d * DAY), month = t => t.toISOString().slice(0, 7).replace('-', '/');
  const g = (t, result, i) => ({ rules: 'chess', url: 'u' + i, end_time: t / 1000, pgn: `[Result "${result}"]\n\n1. e4 {[%clk 0:09:59.9]} 1... c5 {[%clk 0:09:58]} 2. Nf3 {[%clk 0:09:57]} ${result}\n`, white: { username: 'Me' }, black: { username: 'You' } });
  const say = x => ({ ok: true, json: async () => x, body: new Blob([[].concat(x).map(y => JSON.stringify(y)).join('\n') + '\n']).stream() });
  globalThis.fetch = async u => { asked.push(u); return say(u.endsWith('archives') ? { archives: [month(ago(700)), month(ago(1))].map(m => 'https://x/games/' + m) } : u.includes('lichess') ? [{ id: 'a', variant: 'standard', status: 'resign', winner: 'white', createdAt: now, moves: 'e4 e5', players: { white: { user: { name: 'Me' } }, black: {} } }, { id: 'b', variant: 'standard', status: 'aborted', createdAt: now, moves: 'e4', players: { white: { user: { name: 'Me' } }, black: {} } }]
    : { games: [g(now - DAY, '1-0', 1), g(now - DAY, '*', 2), g(now - DAY, '1/2-1/2', 3), g(now - 700 * DAY, '1-0', 4)] }); };
  try {
    const c = await chessCom('me', 6, () => {}); assert.deepEqual(c.map(x => x.score), [1, .5]); assert.deepEqual(c[0].moves, ['e4', 'c5', 'Nf3']); assert.equal(asked.length, 2);
    const l = await lichess('me', 6, () => {}); assert.equal(l.length, 1); assert.equal(l[0].opp, 'anonymous'); assert.equal(l[0].score, 1);
  } finally { globalThis.fetch = real; }
});
test('a rating guess needs enough moves, and cheaper moves mean a higher rating', () => {
  const l = (n, cp) => Array.from({ length: n }, () => ({ cp }));
  assert.equal(playedLike(l(9, 10)), null); assert.ok(playedLike(l(20, 20)) > playedLike(l(20, 80))); assert.equal(playedLike(l(20, 75)) % 50, 0);
});
test('blind guessing: random boards look legal, and most questions are about a piece', () => {
  const most = { k: 1, q: 1, r: 2, b: 2, n: 2, p: 8 }, N = 5000; let occupied = 0;
  for (let i = 0; i < N; i++) {
    const n = i % MOST + 1, l = randomLayout(n), squares = Object.keys(l), all = Object.values(l), at = p => squares.find(s => l[s] === p); assert.equal(all.length, n);
    assert.ok(squares.every(s => /^[a-h][1-8]$/.test(s))); 
    for (const c of 'wb') for (const p in most) assert.ok(all.filter(x => x === c + p).length <= most[p], JSON.stringify(l));
    const [a, b] = [at('wk'), at('bk')]; if (a && b) assert.ok(Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(a[1] - b[1])) > 1, a + b);
    assert.ok(squares.every(s => l[s][1] !== 'p' || !/[18]/.test(s[1])), JSON.stringify(l));
    const q = askSquare(l); assert.match(q, /^[a-h][1-8]$/); occupied += !!l[q];
  }
  assert.ok(Math.abs(occupied / N - .75) < .04, occupied / N);
});
test('a chess.com rating becomes a Lichess rating', () => {
  for (const [r, speed, want] of [[500, 'blitz', 1090], [1200, 'blitz', 1560], [1500, 'blitz', 1760], [2200, 'blitz', 2220], [3000, 'blitz', 2750], [1170, 'rapid', 1550], [1500, 'rapid', 1800], [1870, 'rapid', 2070], [1500, undefined, 1760]]) assert.ok(Math.abs(toLichess(r, speed) - want) <= 10, `${speed} ${r}: ${toLichess(r, speed)}`);
  for (const speed of ['blitz', 'rapid']) for (let r = 200; r < 3200; r += 50) assert.ok(toLichess(r + 50, speed) > toLichess(r, speed), speed + r);
});
test('puzzles: the built-in ones are legal, and answers from Lichess are checked', async () => {
  const all = load('puzzles.json'); assert.ok(all.length >= 25); assert.equal(new Set(all.map(p => p.id)).size, all.length);
  for (const p of all) {
    const q = readPuzzle(p.game, p.moves); assert.ok(q, p.id); const g = new Chess(); q.moves.forEach(m => g.move(m));
    assert.equal(key(g.fen()), key(p.fen), p.id); assert.equal(g.turn(), q.side); assert.ok(p.moves.length <= 5, p.id);
  }
  assert.equal(new Set(all.map(p => p.fen.split(' ')[1])).size, 2);
  assert.equal(readPuzzle('e4 e5', ['e2e4']), null); assert.equal(readPuzzle('e4 e5', ['g1f3', 'b8c6']), null);
  const promo = 'e4 d5 e5 d4 e6 d3 exf7+ Kd7'; assert.ok(readPuzzle(promo, ['f7g8q'])); assert.equal(readPuzzle(promo, ['f7g8n']), null);
  const real = globalThis.fetch, asked = []; let answer;
  globalThis.fetch = async u => { asked.push(u); if (!answer) throw new Error('offline'); return answer; };
  const ok = x => ({ ok: true, status: 200, json: async () => x });
  try {
    const one = (id, rating, pgn = 'e4 e5 Qh5 Nc6 Bc4 Nf6', solution = ['h5f7']) => ({ game: { id: 'g', pgn }, puzzle: { id, rating, plays: 1, solution, themes: ['mate'], initialPly: 5 } });
    answer = ok({ puzzles: [one('a', 900), one('b', 1250), one('bad', 1200, 'e4 e5'), one('c', 1600)] });
    const got = await puzzle(1200); assert.deepEqual(got.solution, ['Qxf7#']); assert.equal(got.id, 'b'); assert.match(asked[0], /difficulty=easier/); // the nearest one first
    answer = ok({ something: 'else' }); assert.equal((await puzzle(1200)).id, 'a'); answer = ok({ puzzles: [one('b', 1250)] }); assert.equal((await puzzle(1200)).id, 'c'); assert.equal(await puzzle(1200), null); // none twice
    answer = null; assert.equal(await puzzle(1500), null);
    answer = { ok: false, status: 429 }; assert.equal(await puzzle(1500), null); const n = asked.length; await puzzle(1500); assert.equal(asked.length, n); // waits a minute
  } finally { globalThis.fetch = real; }
});

test('puzzles: your rating, and how hard they should be', () => {
  assert.equal(ratePuzzle(1500, 1500, 1, 0), 1520); assert.equal(ratePuzzle(1500, 1500, 1, 20), 1510); assert.equal(ratePuzzle(1500, 1500, .5, 0), 1500); assert.equal(ratePuzzle(1500, 1500, 0, 20), 1490);
  assert.ok(ratePuzzle(1500, 1900, 1, 20) > 1515); assert.equal(ratePuzzle(1500, 1000, 1, 20), 1501); assert.equal(ratePuzzle(400, 400, 0, 0), 400);
  assert.deepEqual([600, 1200, 1500, 1640, 1700, 2600].map(difficulty), ['easiest', 'easier', 'normal', 'normal', 'harder', 'hardest']);
});
test('how much you know: the moves you got right the last time, shared positions once', () => {
  const p = new Progress(), l = rep.byId.setup; assert.equal(p.share([l]), 0); assert.equal(p.share([]), 0);
  l.cards.forEach(k => p.answer(k, true, 0)); assert.equal(p.share([l]), 1); assert.equal(p.share([l, l]), 1); const all = p.share(rep.lines); assert.ok(all > 0 && all < .1);
  p.answer(l.cards[0], false, 1); assert.equal(p.share([l]), 1 - 1 / l.cards.length);
});

/* the analysis board of a study */
const through = lineIndex(rep.lines), after = s => { const g = new Chess(); s.split(' ').filter(Boolean).forEach(m => g.move(m)); return g; }, setup = rep.byId.setup;
const sans = l => l.map(x => x.san);
test('moves to show: at most four, from the lines, and by how often they are played', () => {
  assert.equal(sharedStart(rep.lines), 1); const plain = realistic(after('d4'), { through, selected: [setup], side: 'w' });
  assert.equal(plain.length, 4); assert.equal(plain[0].san, 'd5'); assert.ok(plain[0].sel && !plain[1].sel); assert.ok(plain.every(x => x.share === null));
  const stats = { all: 1000, moves: { Nf6: 600, d5: 200, b5: 150, a5: 10, h6: 1 }, group: '1400,1600' }, l = realistic(after('d4'), { through, selected: [setup], side: 'w', stats });
  assert.deepEqual(sans(l).slice(0, 3), ['Nf6', 'd5', 'b5']); assert.equal(l[2].lines.length, 0); assert.ok(!sans(l).includes('a5') && !sans(l).includes('h6'));
  assert.ok(sans(realistic(after('d4 d5'), { through, side: 'w', stats: { all: 1e4, moves: { c4: 5e3, Nf3: 3e3, e3: 1e3, Nc3: 900, Bf4: 5 }, group: '' } })).includes('Bf4')); // your own move always shows
  assert.deepEqual(realistic(after('a4 a5 h4'), { through }), []);
});
test('percentages are never made up', () => {
  const s = { all: 1000, moves: { d5: 600, Nf6: 300, a6: 4 } };
  assert.deepEqual(['d5', 'a6', 'h6'].map(m => percent(s, m)), ['60%', '<1%', '<1%']); assert.equal(percent({ all: 1000, moves: { d5: 500, e6: 200 } }, 'h6'), ''); assert.equal(percent(null, 'd5'), ''); assert.equal(percent({ all: 0, moves: {} }, 'd5'), '');
  const file = { groups: ['1000,1200', '1400,1600'], pos: { k: ['', '10,d5,7,O-O,3'] } };
  assert.deepEqual(fromFile(file, 'k', 1700), { all: 10, moves: { d5: 7, 'O-O': 3 }, group: '1400,1600' }); assert.equal(fromFile(file, 'k', 1100), null); assert.equal(fromFile(file, 'x', 1500), null); assert.equal(fromFile(null, 'k', 1500), null);
  assert.deepEqual(['1000,1200', '1800,2000', '2200,2500', '2500'].map(ratingsText), ['rated 1000 to 1400', 'rated 1800 to 2200', 'rated 2200 and up', 'rated 2500 and up']);
});
test('another move order is recognized, in the lines and in the names of openings', () => {
  const g = after('d4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3 Nc6 Nbd2'); assert.ok(through.get(key(g.fen())).includes(setup)); assert.equal(through.get(key(after('d4 h5').fen())), undefined);
  const name = openingNames(load('openings.json')); assert.equal(name(['e4', 'c5']).t, 'Sicilian Defense'); assert.deepEqual(name('Nf3 d5 d4'.split(' ')), name('d4 d5 Nf3'.split(' ')));
  assert.equal(name(['e4', 'c5', 'a4', 'h5']).exact, false); assert.equal(name([]), null);
});
test('the tree merges the lines, keeps what you did apart and shows where you are', () => {
  const tree = lineTree(rep.lines); assert.equal(tree.kids.length, 1); let n = tree; for (const m of setup.m) n = n.kids.find(x => x.san === m); assert.deepEqual(pathOf(n), setup.m); assert.ok(n.ends.includes(setup));
  const p = new Progress(), done = () => doneNodes(tree, 'w', l => p.learned(l), (l, i) => !!p.card(l.cards[i / 2])); assert.equal(done().size, 0);
  p.answer(setup.cards[0], true, 0); p.answer(setup.cards[1], false, 0); assert.deepEqual([...done()].map(x => pathOf(x).join(' ')), ['d4', 'd4 d5', 'd4 d5 Bf4']);
  p.finish(setup, 1); assert.ok(done().has(n));
  const mine = treeRows(tree, x => x.lines.includes(setup)); assert.equal(mine.rows.length, 1); assert.equal(mine.rows[0].nodes.length, setup.m.length); // one row without branches
  const off = treeRows(tree, x => x.lines.includes(setup), ['d4', 'd5', 'h4', 'h5']); assert.equal(off.rows[0].rows.length, 2); assert.deepEqual(off.rows[0].rows[1].nodes.map(x => x.san), ['h4', 'h5']); assert.ok(off.rows[0].rows[1].off);
  const all = treeRows(tree, () => true); assert.equal(all.rows[0].nodes.length, 1); assert.ok(all.rows[0].leaves > 500);
  const { rows } = treeRows(tree, x => x.lines.some(l => !l.small)), map = layout(rows), root = map.all.at(-1), ends = map.all.filter(a => !a.kids.length); // the window with the branches
  assert.equal(ends.length, 27); assert.equal(map.high, 27); assert.equal(new Set(ends.map(a => a.y)).size, 27); assert.equal(root.x, 0); assert.ok(root.y > 0 && root.y < 26); assert.ok(map.all.every(a => a.kids.every(k => k.x === a.x + 1)));
});
test('crazy puzzles: every position loads, and the solution is a forced mate in exactly n', () => {
  const all = load('crazy.json'), ids = new Set(all.map(p => p.id)); assert.ok(all.length >= 40); assert.equal(ids.size, all.length); assert.equal(new Set(all.map(p => p.t)).size, all.length);
  assert.ok(all.some(p => p.fen.includes(' b ')) && all.some(p => p.m.some(u => u[4] === 'n')));
  const uci = m => m.from + m.to + (m.promotion || '');
  // Can the side to move force mate within n? Only for 1 and 2: the build script searches the longer ones.
  const winners = (g, n) => g.moves({ verbose: true }).filter(m => (n > 1 || m.san.endsWith('#')) && (g.move(m), true) && [g.isCheckmate() || (n > 1 && !g.isStalemate() && lost(g, n - 1)), g.undo()][0]);
  const lost = (g, n) => g.moves({ verbose: true }).every(m => { g.move(m); const ok = winners(g, n).length > 0; g.undo(); return ok; });
  for (const p of all) {
    const g = new Chess(p.fen), them = new Chess(p.fen.replace(/ [wb] /, x => x === ' w ' ? ' b ' : ' w ')); assert.ok(!them.isCheck(), p.id); assert.equal(p.m.length, 2 * p.n - 1, p.id);
    if (p.n <= 2) assert.deepEqual(winners(g, p.n).map(uci), [p.m[0]], p.id);
    if (p.n === 2) assert.equal(winners(g, 1).length, 0, p.id);
    p.m.forEach((u, i) => {
      const left = p.n - (i >> 1); assert.ok(!g.isGameOver() || g.isInsufficientMaterial(), p.id);
      if (i % 2 === 0 && left === 1) assert.ok(winners(g, 1).some(m => uci(m) === u), p.id); else if (i % 2 === 0) assert.equal(winners(g, 1).length, 0, p.id);
      const m = g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); g.undo(); g.move(m.san); assert.equal(uci(g.history({ verbose: true }).at(-1)), u, p.id); // the page replays the moves as text
    });
    assert.ok(g.isCheckmate(), p.id);
  }
});
test('replies are counted by study and line', () => {
  const p = new Progress(); assert.equal(p.replies('x').n, 0); p.reply('x', 'a', true); p.reply('x', 'a', false); p.reply('x', 'b', true); assert.deepEqual(p.replies('x'), { n: 3, ok: 2, lines: { a: [2, 1], b: [1, 1] } });
  const q = new Progress({ replies: { x: 5, y: { a: 'z', b: [2, 1] } } }); assert.equal(q.replies('x').n, 0); assert.equal(q.replies('y').n, 2); q.reply('x', 'a', true); assert.equal(q.replies('x').n, 1); // a backup may hold anything
});
test('own studies: every way you go becomes a line', () => {
  const d = blank('x'), l = { id: 'a', t: '', part: '', m: ['e4', 'e5', 'Nf3'] }; d.lines.push(l);
  assert.equal(playMove(d, l, 1, 'e5'), l); assert.equal(playMove(d, l, 3, 'Nc6'), l); assert.equal(l.m.length, 4); // along the line, and at its end
  const n = playMove(d, l, 1, 'c5'); assert.notEqual(n, l); assert.deepEqual(n.m, ['e4', 'c5']); assert.equal(d.lines.length, 2); assert.equal(playMove(d, l, 1, 'c5'), n); assert.equal(d.lines.length, 2);
  const st = build(d, m => m.length === 2 ? 'Sicilian' : 'Sicilian'); assert.deepEqual(st.lines.map(x => x.t), ['Sicilian', 'Sicilian (2)']); setSide(st, 'b'); assert.equal(st.lines[1].cards.length, 1); assert.ok(st.lines[1].done.startsWith(d.id + '/b/'));
});
test('own studies: a PGN with variations and comments', () => {
  const r = linesFromPgn('[Event "My lines"]\n[Site "?"]\n\n1. e4 {best} e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6 $1 {sharp [%cal Ge2e4]}) (1... Ke3 2. d4) 2. Nf3! Nc6 3. Bb5 a6 1-0\n\n[Event "b"]\n\n1.e4 e5 *');
  assert.equal(r.t, 'My lines'); assert.deepEqual(r.lines.map(l => l.join(' ')), ['e4 e5 Nf3 Nc6 Bb5 a6', 'e4 c5 Nf3 d6', 'e4 c5 c3 d5']); assert.deepEqual(Object.values(r.notes), ['best', 'sharp']);
  assert.deepEqual(linesFromPgn('hello').lines, []); assert.deepEqual(linesFromPgn('').lines, []); assert.deepEqual(linesFromPgn('1. e4 (((').lines, [['e4']]);
});
test('own studies: what comes out of storage is checked, and copies keep the explanations', () => {
  for (const x of [null, 5, {}, { id: 'london-system' }, { id: 'own-"><b>' }]) assert.equal(clean(x), null);
  const d = clean({ id: 'own-a1', t: 5, side: 'x', colour: 99, cover: ['e4', 'e4'], lines: [{ id: 'q"', m: ['e4', 'Ke7', 'd4'] }, { id: 'b', m: [] }, 7, { id: 'c', t: 'x', m: ['d4'] }, { id: 'c', m: ['c4'] }], notes: { a: 'n', b: 5 }, draw: { a: [{ from: 'e2', to: 'e4', pen: 'green' }, { from: 'z9', to: 'e4', pen: 'green' }, { from: 'a1', to: 'a1', pen: 'x' }] } });
  assert.equal(d.t, ''); assert.equal(d.side, 'w'); assert.equal(d.colour, null); assert.deepEqual(d.cover, ['e4']); assert.deepEqual(d.lines.map(l => l.m), [['e4'], ['d4'], ['c4']]); assert.equal(new Set(d.lines.map(l => l.id)).size, 3); assert.ok(d.lines.every(l => /^[a-z0-9-]+$/.test(l.id))); assert.deepEqual(d.notes, { a: 'n' }); assert.equal(d.draw.a.length, 1);
  const c = copyOf({ t: 'London System', side: 'w', rep, lines: rep.lines }); assert.equal(c.lines.length, 27); assert.ok(Object.keys(c.notes).length > 100); assert.deepEqual(clean(c), c); assert.equal(c.lines[0].part, 'The core setup');
});
test('likes on the server: counted once per browser, only real openings, only from the site', async () => {
  const { DatabaseSync } = await import('node:sqlite'), { onRequestGet, onRequestPost } = await import('../functions/api/likes.js'), db = new DatabaseSync(':memory:'), file = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'); db.exec(file('migrations/0001_likes.sql'));
  const DB = { prepare: sql => { const q = db.prepare(sql.replace(/\?\d/g, '?')); let a = []; const o = { bind: (...x) => { a = x; return o; }, all: async () => ({ results: q.all(...a) }), first: async () => q.get(...a), run: async () => q.run(...a) }; return o; } };
  const env = { DB, ASSETS: { fetch: async u => new Response(file(new URL(u).pathname.slice(1))) } }, who = 'a'.repeat(32), post = async (d, origin = 'https://x.nl', e = env) => { const r = await onRequestPost({ env: e, request: new Request('https://x.nl/api/likes', { method: 'POST', headers: { origin }, body: typeof d === 'string' ? d : JSON.stringify(d) }) }); return [r.status, await r.json()]; };
  assert.deepEqual(await post({ id: 'ruy-lopez', on: true, who }), [200, { count: 1 }]); assert.deepEqual(await post({ id: 'ruy-lopez', on: true, who }), [200, { count: 1 }]); assert.deepEqual(await post({ id: 'ruy-lopez', on: true, who: 'b'.repeat(32) }), [200, { count: 2 }]); assert.deepEqual(await post({ id: 'london-system', on: true, who }), [200, { count: 1 }]);
  assert.deepEqual(await (await onRequestGet({ env })).json(), { counts: { 'ruy-lopez': 2, 'london-system': 1 } }); assert.deepEqual(await post({ id: 'ruy-lopez', on: false, who }), [200, { count: 1 }]);
  for (const bad of ['', '[]', 'null', '{', { id: 'nope', on: true, who }, { id: 'ruy-lopez', on: 1, who }, { id: 'ruy-lopez', on: true, who: 'short' }, { id: 'ruy-lopez', on: true, who: "x'; DROP TABLE likes; --aaaaa" }, 'x'.repeat(400)]) assert.equal((await post(bad))[0], 400);
  assert.equal((await post({ id: 'ruy-lopez', on: true, who }, 'https://evil.nl'))[0], 403); assert.equal((await post({ id: 'ruy-lopez', on: true, who }, 'https://x.nl', {}))[0], 503);
  assert.ok(db.prepare('SELECT who FROM likes').all().every(r => /^[0-9a-f]{64}$/.test(r.who) && !r.who.includes(who))); assert.equal(new Set(db.prepare('SELECT who FROM likes').all().map(r => r.who)).size, 2); // what's stored doesn't show who, or that two likes are from the same person
});
test('the graph of a rating: one point a day, a period, and round numbers', () => {
  assert.deepEqual(daily([{ t: 2 * DAY + 5, rating: 1510 }, { t: 2 * DAY, rating: 1500 }, { t: DAY, rating: 1490 }]), [[1, 1490], [2, 1510]]);
  const p = [[10, 1400], [50, 1450], [95, 1500]];
  assert.deepEqual(period(p, '30', 1512, 100), [[70, 1450], [95, 1500], [100, 1512]]); // it was 1450 when the period began
  assert.deepEqual(period(p, 'all', null, 100), p); assert.deepEqual(period(p, '30', 1512, 95).at(-1), [95, 1512]); assert.deepEqual(period([], '30', 1512, 100), []);
  assert.deepEqual(scale([1450, 1512]), [1440, 1460, 1480, 1500, 1520]); assert.ok(scale([1500]).length > 1); assert.ok(scale([400, 3000]).length <= 5);
  for (const [a, b] of [[p, 'all'], [[[100, 1500]], 'all'], [[[100, 1500]], '30']]) assert.ok(!/NaN|Infinity/.test(graph(a, b, 100).html));
});
test('every file has the version that belongs to what is in it (python3 tools/build_headers.py)', async () => {
  const { createHash } = await import('node:crypto'), { readdirSync } = await import('node:fs'), at = f => new URL('../' + f, import.meta.url), hash = f => createHash('sha256').update(readFileSync(at(f))).digest('hex').slice(0, 8);
  const html = readFileSync(at('index.html'), 'utf8'), { imports } = JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/s)[1]);
  for (const f of readdirSync(at('js/')).filter(f => f.endsWith('.js'))) assert.ok(imports['./js/' + f], f);
  for (const [k, v] of Object.entries(imports)) assert.equal(v, k + '?v=' + hash(k), k);
  assert.doesNotMatch(html, /<link rel="(module)?preload"/); assert.match(readFileSync(at('_headers'), 'utf8'), /\n {2}! Link\n/); // no list ahead of the page, see index.html
  for (const page of ['index.html', 'privacy.html', 'terms.html']) for (const [, f, v] of readFileSync(at(page), 'utf8').matchAll(/(?:href|src)="((?:js|css|data|vendor)\/[^"?]+)(?:\?v=(\w+))?"/g)) assert.equal(v, hash(f), page + ' ' + f);
  for (const [, code] of html.matchAll(/<script(?: type="importmap")?>(.*?)<\/script>/gs)) assert.ok(readFileSync(at('_headers'), 'utf8').includes(createHash('sha256').update(code).digest('base64')));
});
test('missed moves: one good move, and you played something that cost a lot', () => {
  const m = ['e4', 'e5', 'Qh5', 'Nc6'], e = (cp, best, second) => [cp, best, second], run = (list, side = 'w') => missed(m, list, side).map(x => [x.ply, x.best]);
  assert.deepEqual(run([e(400, 'd4', 50), e(0, 'e5', 0), e(0, 'Qh5', 0), e(0, 'Nc6', 0), e(0, null)]), [[0, 'd4']]);
  assert.deepEqual(run([e(400, 'd4', 380), e(0, 'e5', 0), e(0, 'Qh5', 0), e(0, 'Nc6', 0), e(0, null)]), []); // another move was good too
  assert.deepEqual(run([e(400, 'd4', 50), e(380, 'e5', 0), e(0, 'Qh5', 0), e(0, 'Nc6', 0), e(0, null)]), []); // what you played was fine
  assert.deepEqual(run([e(0, 'e4', 0), e(-300, 'c5', 0), e(200, 'Qh5', 0), e(0, 'Nc6', 0), e(0, null)], 'b'), [[1, 'c5']]);
  assert.deepEqual(run([e(-900, 'd4', -1400), e(-1500, 'e5', 0)]), []); assert.deepEqual(run([e(400, 'd4'), e(0, 'e5')]), []); assert.deepEqual(run([]), []); // lost anyway, an old review, none at all
});
test('puzzle rating by day: starts at what it was, and today changes', () => {
  const one = dayRatings(undefined, 1500, 1512, 100); assert.deepEqual(one, [[99, 1500], [100, 1512]]);
  assert.deepEqual(dayRatings(one, 1512, 1498, 100), [[99, 1500], [100, 1498]]); assert.deepEqual(dayRatings(one, 1512, 1530, 104).at(-1), [104, 1530]);
});
