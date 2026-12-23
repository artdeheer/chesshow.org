// Logic without any page code, so that it can be tested in Node.
import { Chess } from '../vendor/chess.js';
export { Chess };

export const key = fen => fen.split(' ').slice(0, 4).join(' ');
export const DAY = 864e5;
const STEPS = [0, 1, 3, 7, 16, 35, 80]; // days until the next review, per box

export class Repertoire {
  constructor(data) {
    this.chapters = data.ch; this.pos = data.pos; this.lines = [];
    this.replies = {}; // position after White's move -> { black move: [line ids] }
    this.at = {};      // White position -> line ids
    data.ch.forEach((c, ci) => c.lines.forEach(l => {
      l.ch = ci; l.done = l.id; this.lines.push(l);
      const g = new Chess(); l.keys = []; l.ks = [];
      l.m.forEach((s, i) => {
        const k = key(g.fen());
        l.ks.push(k);
        if (i % 2 === 0) { l.keys.push(k); (this.at[k] ??= []).push(l.id); }
        else { const r = (this.replies[k] ??= {}); (r[s] ??= []).push(l.id); }
        g.move(s);
      });
      l.cards = l.keys;
    }));
    this.byId = Object.fromEntries(this.lines.map(l => [l.id, l]));
  }
}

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
  // A move that was shown with an arrow: known from now on, but still to be asked.
  see(k, now) { this.s.cards[k] ??= { box: 0, due: now, miss: 0, n: 0 }; }
  learned(l) { return !!this.s.done[l.done]; }
  finish(l, now) { this.s.done[l.done] ??= now; }
  dueLines(lines, now) { return lines.filter(l => this.learned(l) && l.cards.some(k => this.due(k, now))); }
  // Lines with a move you got wrong and haven't made solid yet.
  shaky(lines) { return lines.filter(l => l.cards.some(k => { const c = this.card(k); return c && c.miss && c.box < 3; })); }
}

// Which position comes next: reviews first, then new lines, main lines before smaller ones.
// The same line never comes twice in a row unless it's the only one.
export function pick(prog, lines, last, now, rnd = Math.random) {
  const other = lines.filter(l => l.done !== last);
  if (!other.length) return lines[0] || null;
  return prog.dueLines(other, now)[0] || other.find(l => !prog.learned(l)) || other[Math.floor(rnd() * other.length)];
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
  st.lines.sort((a, b) => a.small - b.small || a.t.localeCompare(b.t));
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
export function judge(p, san) {
  if (san === p.m) return 'match';
  const t = p.top.find(x => x[1][0] === san);
  return t && t[0] >= Math.max(p.v, p.top[0][0] - NEAR) - NEAR ? 'also' : 'miss';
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
// evals: one per position, [centipawns for White, best move], starting before move one.
export function review(evals, moves) {
  const out = moves.map((san, i) => {
    const sign = i % 2 ? -1 : 1, before = winPct(evals[i][0]), after = winPct(evals[i + 1][0]);
    const loss = san === evals[i][1] ? 0 : Math.max(0, (before - after) * sign);
    return { san, best: evals[i][1], loss, acc: Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669)), kind: loss >= 15 ? 'blunder' : loss >= 10 ? 'mistake' : loss >= 5 ? 'inaccuracy' : san === evals[i][1] ? 'best' : 'good' };
  });
  const side = s => { const m = out.filter((_, i) => i % 2 === s), n = k => m.filter(x => x.kind === k).length; return { acc: m.length ? m.reduce((t, x) => t + x.acc, 0) / m.length : null, best: n('best'), good: n('good'), inaccuracy: n('inaccuracy'), mistake: n('mistake'), blunder: n('blunder') }; };
  return { moves: out, w: side(0), b: side(1) };
}

export const numbered = (sans, start = 0) => sans.map((s, i) => { const p = i + start; return p % 2 ? (i ? s : (p + 1) / 2 + '...' + s) : p / 2 + 1 + '.' + s; }).join(' ');
export const evalText = cp => Math.abs(cp) > 9000 ? '#' + (cp > 0 ? '' : '-') + (10000 - Math.abs(cp)) : Math.abs(cp) < 5 ? '0.0' : (cp > 0 ? '+' : '') + (cp / 100).toFixed(1);
