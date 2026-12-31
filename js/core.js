// Logic without any page code, so that it can be tested in Node.
import { Chess } from '../vendor/chess.js';
import { FIRST_LINES } from '../data/first-lines.js';
export { Chess };

export const key = fen => fen.split(' ').slice(0, 4).join(' ');
export const DAY = 864e5;
const STEPS = [0, 1, 3, 7, 16, 35, 80]; // days until the next review, per box

export class Repertoire {
  constructor(data, side = 'w', prefix = '') { // side: whose moves you learn; prefix: keeps saved line ids of studies apart
    const mine = side === 'w' ? 0 : 1;
    this.side = side; this.chapters = data.ch; this.pos = data.pos; this.lines = [];
    this.replies = {}; // position after your move -> { their move: [line ids] }
    this.at = {};      // position where you move -> line ids
    data.ch.forEach((c, ci) => c.lines.forEach(l => {
      l.ch = ci; l.done = prefix + l.id; this.lines.push(l);
      const g = new Chess(); l.keys = []; l.ks = [];
      l.m.forEach((s, i) => {
        const k = key(g.fen());
        l.ks.push(k);
        if (i % 2 === mine) { l.keys.push(k); (this.at[k] ??= []).push(l.id); }
        else if (i > mine) { const r = (this.replies[k] ??= {}); (r[s] ??= []).push(l.id); }
        g.move(s);
      });
      l.cards = l.keys;
    }));
    this.byId = Object.fromEntries(this.lines.map(l => [l.id, l]));
  }
}

const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
// Spaced repetition, kept per position: a move shared by ten lines is learned once.
export class Progress {
  constructor(state = {}) { this.s = { cards: {}, done: {}, ...state }; }
  card(k) { return this.s.cards[k]; }
  due(k, now) { const c = this.card(k); return !c || c.due <= now; }
  answer(k, ok, now) {
    const c = this.s.cards[k] ??= { box: 0, due: 0, miss: 0, n: 0 };
    c.n++;
    if (ok) {
      if (c.due <= now) c.box = Math.min(c.box + 1, STEPS.length - 1);
      else return; // practising early doesn't push the review further away
    } else { c.box = 0; c.miss++; c.lastMiss = now; }
    c.due = now + STEPS[c.box] * DAY - (c.box ? DAY / 4 : 0);
  }
  // How many replies you gave, by study and line: { study: { line: [replies, right the first time] } }.
  reply(study, line, ok) { const all = this.s.replies = obj(this.s.replies), s = all[study] = obj(all[study]), l = s[line] = Array.isArray(s[line]) ? s[line] : [0, 0]; l[0]++; if (ok) l[1]++; }
  replies(study) { // { n, ok, lines: { line: [n, ok] } }
    const lines = Object.fromEntries(Object.entries(obj(obj(this.s.replies)[study])).filter(([, l]) => Array.isArray(l) && l[0] > 0)), sum = i => Object.values(lines).reduce((a, l) => a + (+l[i] || 0), 0); return { n: sum(0), ok: sum(1), lines };
  }
  learned(l) { return !!this.s.done[l.done]; }
  finish(l, now) { this.s.done[l.done] ??= now; }
  dueLines(lines, now) { return lines.filter(l => this.learned(l) && l.cards.some(k => this.due(k, now))); }
  // How much of these lines you know, from 0 to 1: the moves you got right the last time. A position they share counts once.
  knows(k) { return (this.card(k)?.box || 0) > 0; }
  share(lines) { const all = new Set(lines.flatMap(l => l.cards || [])); return all.size ? [...all].filter(k => this.knows(k)).length / all.size : 0; }
  // Lines with a move you got wrong and haven't made solid yet.
  isShaky(k) { const c = this.card(k); return !!c && c.miss > 0 && c.box < 3; }
  shaky(lines) { return lines.filter(l => l.cards.some(k => this.isShaky(k))); }
}

// Which position comes next: reviews first, then new lines, main lines before smaller ones.
// The same line never comes twice in a row unless it's the only one.
export function pick(prog, lines, last, now, rnd = Math.random) {
  const other = lines.filter(l => l.done !== last);
  if (!other.length) return lines[0] || null;
  return prog.dueLines(other, now)[0] || other.find(l => !prog.learned(l)) || other[Math.floor(rnd() * other.length)];
}

// Where in a line to start: at the first position that needs work, instead of replaying the whole line every time.
// last: where you started if this line comes twice in a row. Then it starts somewhere else, also when nothing needs work.
export function startAt(prog, l, now, { last = null, weak = false, rnd = Math.random } = {}) {
  const all = l.cards.map((_, i) => i), wrong = weak ? all.filter(i => prog.isShaky(l.cards[i])) : [];
  const need = wrong.length ? wrong : all.filter(i => prog.learned(l) ? prog.due(l.cards[i], now) : !prog.card(l.cards[i]));
  if (last == null) return need[0] ?? 0;
  const other = all.filter(i => i !== last);
  return need.find(i => i !== last) ?? other[Math.floor(rnd() * other.length)] ?? 0;
}

/* ---------- which lines of a study you practise ---------- */
// saved: { lines: [ids], any, weak }. Without lines it's the first main line, and there's always at least one.
// Older versions saved { off, on }: main lines were in unless listed in off, smaller ones only if listed in on. If both
// are empty nobody chose anything. This can also come from an imported file, so anything may be missing or wrong.
export function selection(lines, saved) {
  const s = saved && typeof saved === 'object' ? saved : {}, listed = x => lines.filter(l => Array.isArray(x) && x.includes(l.id));
  let l = listed(s.lines);
  if (!Array.isArray(s.lines)) { const off = listed(s.off), on = listed(s.on); if (off.length || on.length) l = lines.filter(x => x.small ? on.includes(x) : !off.includes(x)); }
  return { lines: l.length ? l : [lines.find(x => !x.small) || lines[0]], any: s.any === true, weak: s.weak === true };
}

/* ---------- studies made from the public list of opening names ---------- */
export const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// One study per opening. Of lines with the same name only the longest stays.
export function openingStudy(f) {
  const best = new Map(), subs = {};
  for (const [, name, m] of f.v) if (!best.has(name) || m.length > best.get(name).length) best.set(name, m);
  if (best.has('') && [...best].some(([n, m]) => n && (m + ' ').startsWith(best.get('') + ' '))) best.delete('');
  for (const n of best.keys()) { const t = n.split(', ')[0]; subs[t] = (subs[t] || 0) + 1; }
  const heads = [...best.keys()].filter(n => !n.includes(', '));
  const main = new Set((heads.length ? heads : [...best.keys()]).sort((a, b) => subs[b] - subs[a]).slice(0, 12));
  const id = slug(f.t), short = f.v.reduce((a, b) => b[2].split(' ').length < a[2].split(' ').length ? b : a)[2].split(' ');
  const st = { id, t: f.t, side: short.length % 2 ? 'w' : 'b', stem: short, lines: [] }; // whoever made the defining move
  for (const [n, m] of best) st.lines.push({ id: slug(n) || 'main', t: n || 'Main line', m: m.split(' '), small: !main.has(n) });
  const first = l => !l.small && l.t === FIRST_LINES[f.t];
  st.lines.sort((a, b) => a.small - b.small || first(b) - first(a) || a.t.localeCompare(b.t));
  return st;
}
// The positions you have to answer depend on your colour, and here also on the line you're in.
export function setSide(st, side) {
  st.side = side; const first = side === 'w' ? 0 : 1; st.moves = {};
  for (const l of st.lines) {
    const g = new Chess(); l.cards = []; l.done = `${st.id}/${side}/${l.id}`;
    l.m.forEach((s, i) => {
      if (i % 2 === first) { const k = key(g.fen()); l.cards.push(k + '|' + s); (st.moves[k] ??= {})[s] ??= l.t; }
      g.move(s);
    });
  }
  return st;
}

const NEAR = 25; // centipawns: a move this close to the best one isn't a mistake
// Evaluations are from White's side, so for Black the lowest one is the best.
export function judge(p, san, side = 'w') {
  if (san === p.m) return 'match';
  const t = p.top.find(x => x[1][0] === san), sign = side === 'w' ? 1 : -1;
  return t && t[0] * sign >= Math.max(p.v * sign, p.top[0][0] * sign - NEAR) - NEAR ? 'also' : 'miss';
}

// Follow one game through the repertoire and find where it left for good.
export function follow(rep, sans) {
  const g = new Chess(); let out = null, london = false, depth = 0;
  for (let i = 0; i < Math.min(sans.length, 40); i++) {
    const k = key(g.fen()), white = i % 2 === 0;
    let m; try { m = g.move(sans[i]); } catch { break; }
    if (white && i < 10 && m.san === 'Bf4') london = true;
    if (white && rep.pos[k]) {
      depth = i; out = null;
      if (m.san !== rep.pos[k].m) out = { by: 'you', k, san: m.san, ply: i, v: judge(rep.pos[k], m.san) };
    } else if (!white && rep.replies[k]) {
      depth = i; out = null;
      if (!rep.replies[k][m.san]) out = { by: 'them', k, san: m.san, ply: i };
    }
  }
  return { london, out, depth };
}

export function analyse(rep, games) {
  const london = [], groups = {};
  for (const g of games) {
    if (g.side === 'b') continue;
    const f = follow(rep, g.moves);
    if (!f.london) continue;
    london.push(g);
    if (!f.out || f.out.v === 'also') continue;
    const id = f.out.by + f.out.k + f.out.san;
    const x = groups[id] ??= { ...f.out, n: 0, pts: 0, games: [], moves: g.moves.slice(0, f.out.ply) };
    x.n++; x.pts += g.score; x.games.push(g.url);
  }
  const all = Object.values(groups).sort((a, b) => b.n - a.n || a.pts / a.n - b.pts / b.n);
  return { total: games.filter(g => g.side !== 'b').length, london: london.length, score: london.reduce((s, g) => s + g.score, 0),
    yours: all.filter(x => x.by === 'you'), theirs: all.filter(x => x.by === 'them') };
}

/* ---------- game review ---------- */
export const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
// The kinds of moves, from best to worst.
export const KINDS = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
export const isBad = kind => KINDS.indexOf(kind) > 5;
export const isKey = kind => ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(kind); // the moments worth looking at
// A rough guess at the rating someone played like, from the centipawns lost per move. Too few moves say nothing.
export const playedLike = l => l.length < 10 ? null : Math.max(100, Math.round(3100 * Math.exp(-0.01 * l.reduce((t, x) => t + x.cp, 0) / l.length) / 50) * 50);

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
// What the side to move wins by capturing on a square, if both sides keep taking back with their cheapest piece.
function gain(g, sq) {
  const takes = g.moves({ verbose: true }).filter(m => m.to === sq && m.captured).sort((a, b) => VALUE[a.piece] - VALUE[b.piece]);
  if (!takes.length) return 0;
  g.move(takes[0]); const v = VALUE[takes[0].captured] - gain(g, sq); g.undo();
  return Math.max(0, v);
}
// Does this move leave a piece to be taken, for less than it won? Moving a piece that was already lost doesn't count.
function sacrifice(m) {
  const g = new Chess(m.after), won = m.captured ? VALUE[m.captured] : 0;
  const lost = g.board().flat().filter(p => p && p.color === m.color && !'pk'.includes(p.type)).map(p => [gain(g, p.square), p.square]).sort((a, b) => b[0] - a[0])[0];
  if (!lost || lost[0] - won < 2) return false;
  if (lost[1] !== m.to || new Chess(m.before).inCheck()) return true;
  const f = m.before.split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-';
  return gain(new Chess(f.join(' ')), m.from) < lost[0];
}
// evals: one per position, starting before move one: [centipawns for White, best move, centipawns of the second-best move].
// The last one is null if there was only one move, and missing in reviews saved by older versions.
// book: how many moves at the start are known opening moves. The limits are the ones chess.com publishes.
export function review(evals, moves, book = 0) {
  const g = new Chess(), out = [];
  moves.forEach((san, i) => {
    const m = g.move(san), mine = cp => i % 2 ? 100 - winPct(cp) : winPct(cp), [cp, best, second] = evals[i], last = out[i - 1];
    const before = mine(cp), after = mine(evals[i + 1][0]), loss = san === best ? 0 : Math.max(0, before - after);
    let kind = san === best ? 'best' : loss < 2 ? 'excellent' : loss < 5 ? 'good' : loss < 10 ? 'inaccuracy' : loss < 20 ? 'mistake' : 'blunder';
    if (i < book && loss < 10) kind = 'book';
    else if (loss >= 10 && last?.loss >= 10 && after >= before - last.loss - 5) kind = 'miss'; // the other side slipped, and you let it go
    else if (second != null && loss < 2) {
      const other = mine(second), tookBack = m.captured && last?.m.captured && last.m.to === m.to;
      if (after >= 45 && other < 90 && sacrifice(m)) kind = 'brilliant';
      else if (kind === 'best' && before >= 40 && before - other >= 15 && !tookBack && !new Chess(m.before).inCheck()) kind = 'great'; // the only good move, and not a forced one
    }
    const cap = v => Math.max(-1000, Math.min(1000, v)) * (i % 2 ? -1 : 1);
    out.push({ m, san, best, loss, cp: san === best ? 0 : Math.max(0, cap(cp) - cap(evals[i + 1][0])), acc: Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669)), kind });
  });
  const side = s => { const l = out.filter((_, i) => i % 2 === s); return { like: playedLike(l), acc: l.length ? l.reduce((t, x) => t + x.acc, 0) / l.length : null, ...Object.fromEntries(KINDS.map(k => [k, l.filter(x => x.kind === k).length])) }; };
  return { moves: out, w: side(0), b: side(1) };
}

// The moments in a game where you had one good move and played something that cost a lot. Looks only at what review() gets, so it's quick.
export function missed(moves, evals, side) {
  const mine = cp => side === 'w' ? winPct(cp) : 100 - winPct(cp), out = [];
  moves.forEach((san, ply) => {
    const [cp, best, second] = evals[ply] || [], after = evals[ply + 1]?.[0]; if ((ply % 2 ? 'b' : 'w') !== side || !best || best === san || typeof second !== 'number' || after == null || /=[RBN]/.test(best)) return;
    const loss = mine(cp) - mine(after); if (mine(cp) >= 30 && loss >= 10 && mine(cp) - mine(second) >= 10) out.push({ ply, san, best, loss });
  });
  return out;
}

/* ---------- puzzles ---------- */
// game: the moves before the puzzle, as text. uci: your moves and the replies, like e2e4. Returns null if anything is wrong with it.
export function readPuzzle(game, uci) {
  try {
    const g = new Chess(); game.trim().split(/\s+/).forEach(m => g.move(m));
    const moves = g.history(), side = g.turn(); if (!(uci.length % 2)) return null; // it ends with your move
    const solution = uci.map((u, i) => {
      if (i % 2 === 0 && u[4] && u[4] !== 'q') throw 0; // with the setting "always a queen" you couldn't solve it
      return g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san;
    });
    return { moves, side, solution };
  } catch { return null; }
}

// Your puzzle rating after a puzzle, like Elo. score: 1 solved, .5 with one hint, 0 with a mistake or the whole move given away.
// n: how many rated puzzles you did; the first ones count double, to get near your level sooner.
export const ratePuzzle = (mine, theirs, score, n) => Math.max(400, Math.round(mine + (n < 15 ? 40 : 20) * (score - 1 / (1 + 10 ** ((theirs - mine) / 400)))));
// What to ask Lichess for. Without a login its steps are about 300 points apart, around 1500.
export const difficulty = rating => ['easiest', 'easier', 'normal', 'harder', 'hardest'][Math.max(0, Math.min(4, Math.round((rating - 1500) / 300) + 2))];

/* ---------- which openings you play ---------- */
// Recognizes openings by position, so another move order gives the same name. Making one takes about a second.
export function openingBook(families) {
  const known = new Map(), keys = new Map([['', { fen: new Chess().fen() }]]);
  const walk = (moves, see) => {
    let path = '';
    moves.forEach((m, i) => {
      const next = path + ' ' + m;
      if (!keys.has(next)) { const g = new Chess(keys.get(path).fen); g.move(m); keys.set(next, { fen: g.fen(), k: key(g.fen()) }); }
      path = next; see?.(keys.get(path).k, i + 1);
    });
    return keys.get(path).k;
  };
  for (const f of families) for (const [, v, m] of f.v) known.set(walk(m.split(' ')), /^(Accelerated )?London System/.test(v) || f.t.startsWith('London System') ? 'London System' : f.t); // the list files most of the London under other openings
  // The opening's name, and how many moves were still in the list.
  return moves => { const r = { name: '', book: 0 }; walk(moves.slice(0, 24), (k, n) => { if (known.has(k)) { r.name = known.get(k); r.book = n; } }); return r; };
}
// side: 'w', 'b' or '' for both. by: 'n' (most played) or 'win'.
export function openingStats(games, side = '', by = 'n') {
  const all = new Map();
  for (const g of games) if (g.op && g.score != null && (!side || g.side === side)) {
    const o = all.get(g.op) || { name: g.op, n: 0, won: 0 }; o.n++; o.won += g.score === 1; all.set(g.op, o);
  }
  const list = [...all.values()]; list.forEach(o => { o.win = Math.round(o.won / o.n * 100); });
  return list.sort((a, b) => b[by] - a[by] || b.n - a.n || a.name.localeCompare(b.name));
}

export const numbered = (sans, start = 0) => sans.map((s, i) => { const p = i + start; return p % 2 ? (i ? s : (p + 1) / 2 + '...' + s) : p / 2 + 1 + '.' + s; }).join(' ');
export const evalText = cp => Math.abs(cp) > 9000 ? '#' + (cp > 0 ? '' : '-') + (10000 - Math.abs(cp)) : Math.abs(cp) < 5 ? '0.0' : (cp > 0 ? '+' : '') + (cp / 100).toFixed(1);

/* ---------- ratings ---------- */
// The same player on chess.com and on Lichess, measured by ChessGoals (July 2026, chessgoals.com/rating-comparison) and, for
// rapid, chessiro.com. About half of all players are within 70 to 90 points of it.
const ON_LICHESS = { blitz: [[500, 1090], [1500, 1755], [3000, 2745]], rapid: [[815, 1290], [1500, 1795], [2110, 2260], [2430, 2615]] };
export function toLichess(rating, speed) {
  const t = ON_LICHESS[speed] || ON_LICHESS.blitz, i = Math.max(1, t.findIndex((p, i) => i && rating <= p[0]) + 1 || t.length) - 1, [a, b] = [t[i - 1] || t[0], t[i] || t.at(-1)];
  return Math.round((a[1] + (rating - a[0]) * (b[1] - a[1]) / (b[0] - a[0])) / 10) * 10;
}
