// Studies people make themselves. Logic without any page code, so that it can be tested in Node.
// Saved: { id: 'own-...', t: name, about, side, colour: 0-7 or null, cover: [moves] or null, lines: [{ id, t, part, m: [moves] }],
// at: when it was last changed, notes: { position: text }, draw: { position: [{ from, to, pen }] } }. Notes and drawings belong to a position, so lines share them.
import { Chess, key } from './core.js';

export const isOwn = id => typeof id === 'string' && id.startsWith('own-');
export const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const blank = (t = '') => ({ id: newId('own-'), t, about: '', side: 'w', colour: null, cover: null, at: 0, lines: [], notes: {}, draw: {} });
const text = (x, n) => typeof x === 'string' ? x.slice(0, n) : '';
const legal = m => { const g = new Chess(), out = []; for (const s of Array.isArray(m) ? m.slice(0, 200) : []) { try { out.push(g.move(s).san); } catch { break; } } return out; };
const some = (x, f) => Object.fromEntries(Object.entries(x && typeof x === 'object' && !Array.isArray(x) ? x : {}).map(([k, v]) => [k, f(v)]).filter(([, v]) => v?.length));
const PENS = ['green', 'red', 'blue', 'yellow'], square = s => typeof s === 'string' && /^[a-h][1-8]$/.test(s);
// What comes out of storage or a backup file may hold anything. Gives a proper study, or null.
export function clean(d) {
  if (!d || !/^own-[a-z0-9]+$/.test(d.id)) return null; const ids = new Set();
  const name = id => { const x = typeof id === 'string' && /^[a-z0-9-]+$/.test(id) && !ids.has(id) ? id : newId('l'); ids.add(x); return x; };
  const lines = (Array.isArray(d.lines) ? d.lines : []).slice(0, 500).map(l => ({ id: name(l?.id), t: text(l?.t, 80), part: text(l?.part, 80), m: legal(l?.m) })).filter(l => l.m.length);
  return { id: d.id, t: text(d.t, 80), about: text(d.about, 600), side: d.side === 'b' ? 'b' : 'w', colour: Number.isInteger(d.colour) && d.colour >= 0 && d.colour < 8 ? d.colour : null, cover: Array.isArray(d.cover) ? legal(d.cover) : null, at: Number.isFinite(d.at) ? d.at : 0, lines,
    notes: some(d.notes, v => text(v, 1000)), draw: some(d.draw, v => (Array.isArray(v) ? v : []).filter(x => square(x?.from) && square(x?.to) && PENS.includes(x.pen)).map(x => ({ from: x.from, to: x.to, pen: x.pen }))) };
}
// The study as the pages use it. nameOf(moves) names a line that has no name yet.
export function build(d, nameOf = () => '') {
  const used = new Map(), name = l => { const t = l.t.trim() || nameOf(l.m) || 'line', n = (used.get(t) || 0) + 1; used.set(t, n); return n > 1 ? `${t} (${n})` : t; };
  const parts = [...new Set(d.lines.map(l => l.part.trim()))];
  return { id: d.id, t: d.t.trim() || 'my study', side: d.side, own: d, notes: d.notes, draw: d.draw, parts, lines: d.lines.map(l => ({ id: l.id, t: name(l), m: l.m, small: false, ch: parts.indexOf(l.part.trim()) })) };
}
export const keyAfter = moves => { const g = new Chess(); moves.forEach(m => g.move(m)); return key(g.fen()); };

// Someone plays a move after the first `ply` moves of a line. At its end the line gets longer. Anywhere else the move belongs to
// another line that already goes there, or starts a new one. Gives the line it's in now.
export function playMove(d, line, ply, san) {
  const so = [...line.m.slice(0, ply), san]; if (line.m[ply] === san) return line;
  const there = d.lines.find(l => so.every((m, i) => l.m[i] === m)); if (there) return there;
  if (ply === line.m.length) { line.m.push(san); return line; }
  const l = { id: newId('l'), t: '', part: line.part, m: so }; d.lines.splice(d.lines.indexOf(line) + 1, 0, l); return l;
}
// Lines from a PGN: every variation becomes a line of its own, and comments become notes. { t, lines: [[moves]], notes }
export function fromPgn(pgn) {
  const out = { t: '', lines: [], notes: {} };
  for (const part of String(pgn).slice(0, 500000).split(/\r?\n(?=\s*\[Event )/)) {
    const head = part.match(/\[(?:ChapterName|Event)\s+"([^"]*)"\]/); if (head && !out.t && !/^\?*$/.test(head[1])) out.t = head[1];
    const words = part.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ').match(/\{[^}]*\}|;[^\n]*|[()]|[^\s(){};]+/g) || [];
    let now = [], grew = false, bad = 0; const back = [], game = [], keep = () => { if (grew && now.length) game.push([back.length, now.map(x => x.san)]); grew = false; }; // now: { san, fen } of each move
    for (const w of words) {
      if (w === '(') { back.push([now, grew, bad]); now = now.slice(0, -1); grew = false; if (bad) bad++; }
      else if (w === ')') { keep(); if (back.length) [now, grew, bad] = back.pop(); }
      else if (bad) continue; // after a move that isn't possible the rest of this variation is left out
      else if (w[0] === '{' || w[0] === ';') { const t = w.replace(/^[{;]|\}$/g, '').replace(/\[%[^\]]*\]/g, '').replace(/\s+/g, ' ').trim(); if (t && now.length) { const k = key(now.at(-1).fen); out.notes[k] ??= t.slice(0, 1000); } }
      else {
        const s = w.replace(/^\d+\.*/, '').replace(/[!?]+$/, ''); if (!s || s[0] === '$' || /^(1-0|0-1|1\/2-1\/2|\*|-1|-0|\/2-1\/2)$/.test(s) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(w)) continue;
        try { const m = new Chess(now.at(-1)?.fen).move(s.replace(/0-0-0/, 'O-O-O').replace(/0-0/, 'O-O')); now = [...now, { san: m.san, fen: m.after }]; grew = true; } catch { bad = 1; }
      }
    }
    keep(); while (back.length) { [now, grew] = back.pop(); keep(); } // brackets that were never closed
    out.lines.push(...game.sort((a, b) => a[0] - b[0]).map(x => x[1])); // the main line first
  }
  const all = out.lines.map(l => l.join(' ')); // a line that is only the start of another one adds nothing
  out.lines = out.lines.filter((l, i) => !all.some((x, j) => j !== i && (x + ' ').startsWith(all[i] + ' ') && (x !== all[i] || j < i))).slice(0, 500); return out;
}
// A copy of a study to change: its main lines with their explanations.
export function copyOf(st) {
  const d = blank(st.own ? `${st.t} (copy)` : `My ${st.t}`); d.side = st.side;
  for (const l of st.lines.filter(l => !l.small)) {
    d.lines.push({ id: newId('l'), t: l.t, part: st.rep?.chapters[l.ch]?.t || st.parts?.[l.ch] || '', m: [...l.m] });
    if (st.rep) { const g = new Chess(); for (const m of l.m) { const p = st.rep.pos[key(g.fen())]; g.move(m); if (p?.n && p.m === m) d.notes[key(g.fen())] ??= p.n; } }
  }
  if (st.own) { Object.assign(d.notes, st.own.notes); d.draw = structuredClone(st.own.draw); d.about = st.own.about; d.colour = st.own.colour; }
  return d;
}
