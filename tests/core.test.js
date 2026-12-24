import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Repertoire, Progress, analyse, follow, judge, pick, openingStudy, setSide, review, openingBook, openingStats, playedLike, key, Chess, DAY } from '../js/core.js';
import { parsePgn, fromPgn, chessCom, lichess } from '../js/remote.js';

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
test('opening studies: one line per name, the right colour, and playable moves', () => {
  for (const f of load('openings.json')) {
    const st = setSide(openingStudy(f), openingStudy(f).side);
    assert.equal(new Set(st.lines.map(l => l.id)).size, st.lines.length, f.t);
    assert.ok(st.lines.some(l => !l.small), f.t);
  }
  const by = t => openingStudy(load('openings.json').find(f => f.t === t));
  assert.equal(by('Sicilian Defense').side, 'b'); assert.equal(by("Queen's Gambit").side, 'w');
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
