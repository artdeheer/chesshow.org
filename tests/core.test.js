import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Repertoire, Progress, analyse, follow, judge, pick, openingStudy, setSide, review, key, Chess, DAY } from '../js/core.js';
import { parsePgn, fromPgn } from '../js/remote.js';

const load = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const london = load('repertoire.json'), extra = load('replies.json');
const rep = new Repertoire({ ch: [...london.ch, { t: 'x', lines: extra.lines }], pos: { ...extra.pos, ...london.pos } });
const game = (s, score = 1) => ({ moves: s.split(' '), score, url: 'x' });

test('every line starts with White and every White move has one answer and a note', () => {
  for (const l of rep.lines) l.ks.forEach((k, i) => { if (i % 2 === 0) { assert.equal(rep.pos[k].m, l.m[i], l.id); assert.ok(l.small || rep.pos[k].n, l.id); } });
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
  for (let i = 0; i < 6; i++) { const l = pick(p, rep.lines, last, 0); assert.notEqual(l.done, last); seen.push(l.id); l.cards.forEach(k => p.card(k) ? p.answer(k, true, 0) : p.see(k, 0)); p.finish(l, 0); last = l.done; }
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
