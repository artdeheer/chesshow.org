// The analysis board of a study: which moves to show, what line they lead into, and the tree of all lines.
// Logic without any page code, so that it can be tested in Node.
import { Chess, key } from './core.js';

/* ---------- statistics ---------- */
// Lichess counts games per rating group, named after its lowest rating. The groups are asked for in pairs.
export const ratingsText = g => { const l = g.split(',').map(Number), end = { 1000: 1200, 2200: 2500, 2500: 0 }[l.at(-1)] ?? l.at(-1) + 200; return end ? `rated ${l[0]} to ${end}` : `rated ${l[0]} and up`; };
// Both sources in one form: { all: number of games, moves: { san: number of games }, group }
export const fromLichess = (d, group) => ({ all: d.white + d.draws + d.black, moves: Object.fromEntries(d.moves.map(m => [m.san, m.white + m.draws + m.black])), group });
// data/stats.json: { groups: ["1000,1200", ...], pos: { position: ["games,move,games,move,games", ...] } }, one text per group, empty if not asked.
export function fromFile(file, k, rating) {
  const text = file?.pos?.[k]; if (!text) return null;
  const i = Math.max(0, file.groups.findLastIndex(g => parseInt(g) <= rating)), l = (text[i] || '').split(','); if (!l[0]) return null;
  const moves = {}; for (let j = 1; j < l.length; j += 2) moves[l[j]] = +l[j + 1];
  return { all: +l[0], moves, group: file.groups[i] };
}
// How often a move is played, as text. A move that isn't in the statistics was left out because it's rare: how rare follows
// from the games that are left over. If that doesn't say enough, there's no percentage.
export function percent(stats, san) {
  if (!stats?.all) return '';
  const n = stats.moves[san], counts = Object.values(stats.moves), pc = x => x / stats.all * 100;
  if (n != null) return pc(n) < 1 ? '<1%' : Math.round(pc(n)) + '%';
  return pc(Math.min(stats.all - counts.reduce((a, b) => a + b, 0), ...counts)) < 1 ? '<1%' : '';
}

/* ---------- the lines of a study, by position ---------- */
// Which lines go through a position. Another move order that gets to the same position counts too.
export function lineIndex(lines) {
  const through = new Map(), known = new Map([['', new Chess().fen()]]);
  for (const l of lines) {
    let path = ''; const keys = l.ks ? [...l.ks] : [];
    if (l.ks) { const g = new Chess(keys.at(-1) + ' 0 1'); g.move(l.m.at(-1)); keys.push(key(g.fen())); }
    else { keys.push(key(known.get(''))); for (const m of l.m) { const next = path + ' ' + m; if (!known.has(next)) { const g = new Chess(known.get(path)); g.move(m); known.set(next, g.fen()); } path = next; keys.push(key(known.get(path))); } }
    for (const k of new Set(keys)) through.has(k) ? through.get(k).push(l) : through.set(k, [l]);
  }
  return through;
}
export const sharedStart = lines => { let n = 0; while (lines.every(l => l.m.length > n && l.m[n] === lines[0].m[n])) n++; return n; };

/* ---------- the names of openings ---------- */
// The same moves by both sides in another order give the same position, nearly always. So first look for those, then check the board.
export function openingNames(families) {
  const by = new Map(), bag = m => [0, 1].map(s => m.filter((_, i) => i % 2 === s).sort().join(' ')).join('|');
  const end = moves => { const g = new Chess(); moves.forEach(m => g.move(m)); return key(g.fen()); };
  for (const f of families) for (const [, v, m] of f.v) { const l = m.split(' '), b = bag(l); by.has(b) ? by.get(b).push([f.t, v, l]) : by.set(b, [[f.t, v, l]]); }
  const exact = moves => { const l = by.get(bag(moves)); return l && l.find(x => x[2].join() === moves.join() || end(x[2]) === end(moves)) || null; };
  // The last position on the way that has a name: { t, v, exact }, or null. exact: this position itself has a name.
  return moves => { for (let n = Math.min(moves.length, 40); n; n--) { const x = exact(moves.slice(0, n)); if (x) return { t: x[0], v: x[1], exact: n === moves.length }; } return null; };
}

/* ---------- the moves to show ---------- */
// The most realistic moves in a position, at most max: { san, from, to, lines, sel, share }. lines: the study's lines it leads into,
// sel: some of those are selected, share: part of the games, or null if that isn't known.
export function realistic(chess, { through = new Map(), selected = [], stats = null, side = '', max = 4 } = {}) {
  const has = !!stats?.all, out = [];
  for (const m of chess.moves({ verbose: true })) {
    const lines = through.get(key(m.after)) || [], n = has ? stats.moves[m.san] : null; if (!lines.length && !n) continue;
    const share = has && n != null ? n / stats.all : null, sel = lines.some(l => selected.includes(l));
    const must = sel || !!lines.length && m.color === side; // your own move in the lines always shows
    if (has && !must && (share || 0) < (lines.length ? .005 : .02)) continue;
    out.push({ san: m.san, from: m.from, to: m.to, lines, sel, share, must, main: lines.filter(l => !l.small).length });
  }
  const often = (a, b) => (b.share || 0) - (a.share || 0) || b.sel - a.sel || b.main - a.main || b.lines.length - a.lines.length;
  return out.sort((a, b) => (has ? b.must - a.must : b.sel - a.sel) || often(a, b)).slice(0, max).sort(often);
}

/* ---------- the tree of variations ---------- */
// All lines merged where the moves are the same. A node: { id, san, ply, up, kids, lines (through it), ends (lines that end here) }
export function lineTree(lines) {
  let id = 0; const root = { id: id++, ply: 0, up: null, kids: [], lines, ends: [] };
  for (const l of lines) {
    let n = root;
    l.m.forEach((san, i) => {
      let next = n.kids.find(x => x.san === san); if (!next) n.kids.push(next = { id: id++, san, ply: i + 1, up: n, kids: [], lines: [], ends: [] });
      next.lines.push(l); n = next;
    });
    n.ends.push(l);
  }
  return root;
}
export const pathOf = n => { const out = []; for (; n.up; n = n.up) out.unshift(n.san); return out; };
// What you've done: a line you finished in flashplay, or as far into it as you've answered. answered(l, i): you answered move i of line l before.
export function doneNodes(root, side, learned, answered) {
  const done = new Set(), mine = side === 'w' ? 1 : 0;
  const walk = n => { for (const k of n.kids) {
    const i = k.ply % 2 === mine ? k.ply - 1 : k.ply; // their move counts once you've answered it
    if (k.lines.some(l => learned(l) || i < l.m.length && answered(l, i))) { done.add(k); walk(k); }
  } };
  walk(root); return done;
}
// The rows to draw. A row holds the moves up to the next branch: { nodes, rows, leaves, off }. show(node) says what is visible.
// moves is what's on the board now: it's always in the tree, also where it leaves the lines (off is true there).
export function treeRows(root, show, moves = []) {
  const on = new Set(); let n = root, i = 0;
  for (let k; i < moves.length && (k = n.kids.find(x => x.san === moves[i])); i++) on.add(n = k);
  let extra = null, at = n;
  for (let p = n, j = i; j < moves.length; j++) { const x = { id: 'x' + (j + 1), san: moves[j], ply: j + 1, up: p, kids: [], lines: [], ends: [], off: true }; if (extra) p.kids = [x]; else extra = x; p = x; }
  const kids = x => { const l = x.kids.filter(k => k.off || on.has(k) || show(k)); return x === at && extra ? [...l, extra] : l; };
  const row = first => {
    const nodes = [first]; let next = kids(first);
    while (next.length === 1 && !!next[0].off === !!first.off) { nodes.push(next[0]); next = kids(next[0]); }
    const rows = next.map(row); return { nodes, rows, leaves: rows.length ? rows.reduce((a, r) => a + r.leaves, 0) : +!first.off, off: !!first.off };
  };
  return { rows: kids(root).map(row), on };
}
// Gives every branch a place: x is how many times it split off, y a row. The biggest branch goes straight on, the others above and below it.
export function layout(rows) {
  const out = []; let y = 0, deep = 0;
  const place = (r, x) => {
    deep = Math.max(deep, x); const big = [...r.rows].sort((a, b) => b.leaves - a.leaves), order = big.length ? [big[0]] : [];
    big.slice(1).forEach((k, i) => i % 2 ? order.unshift(k) : order.push(k));
    const at = { r, x, kids: order.map(k => place(k, x + 1)) };
    at.y = at.kids.length ? at.kids.find(k => k.r === big[0]).y : y++;
    out.push(at); return at;
  };
  rows.forEach(r => place(r, 0)); return { all: out, wide: deep + 1, high: y };
}
