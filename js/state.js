// Data and settings that every page shares. Nothing here draws anything.
import { Repertoire, Progress, analyse, openingStudy, openingBook, setSide, slug } from './core.js';
import * as remote from './remote.js';

export const { read, save } = remote.store;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const json = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };

/* ---------- studies ---------- */
const [london, extra, names] = await Promise.all(['data/repertoire.json', 'data/replies.json', 'data/openings.json'].map(json));
extra.lines.forEach(l => { l.cut = 2 * parseInt(l.t) - 1; }); // where the line leaves the main one
export const rep = new Repertoire({ ch: [...london.ch, { t: 'Smaller lines', lines: extra.lines }], pos: { ...extra.pos, ...london.pos } });
export const LONDON = 'london-system';
// checked: every move was checked with Stockfish, and positions come with explanations.
export const studies = [{ id: LONDON, t: 'London System', side: 'w', checked: true, lines: rep.lines, n: 1e9 },
  ...names.filter(f => !f.t.startsWith('London System')).map(f => ({ id: slug(f.t), t: f.t, f, n: f.v.length }))].sort((a, b) => b.n - a.n);
export const byId = Object.fromEntries(studies.map(s => [s.id, s]));

export const cfg = { user: '', liUser: '', rating: 1500, months: 3, ...read('settings') };
cfg.sel ??= {}; cfg.side ??= {};
export const saveCfg = () => save('settings', cfg);
export const prog = new Progress(read('progress') || {});
export const saveProg = () => save('progress', prog.s);

export function study(id) { // the full study is built the first time you open it
  const s = byId[id]; if (!s) return null;
  if (!s.lines) { Object.assign(s, openingStudy(s.f)); setSide(s, cfg.side[id] || s.side); }
  return s;
}
// Which lines are in flashplay.
export const sel = st => cfg.sel[st.id] ??= { off: [], on: [], any: false, weak: false };
export const isIn = (st, l) => l.small ? sel(st).on.includes(l.id) : !sel(st).off.includes(l.id);

/* ---------- games ---------- */
let book;
export const opening = moves => (book ??= openingBook(names))(moves);
export const db = { games: (read('games') || []).filter(g => g.side), reviews: read('reviews') || {}, report: null };
export function setGames(list) { db.games = list; save('games', list.length ? list : null); refreshReport(); }
export function refreshReport() { db.report = db.games.length ? analyse(rep, db.games) : null; }
refreshReport();
