// Data and settings that every page shares. Nothing here draws anything.
import { Repertoire, Progress, analyse, openingStudy, openingBook, setSide, slug } from './core.js';
import * as remote from './remote.js';

export const { read, save } = remote.store;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const json = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };

/* ---------- studies ---------- */
const [london, extra, names] = await Promise.all(['data/repertoire.json', 'data/replies.json', 'data/openings.json'].map(json));
export const LONDON = 'london-system'; // its saved line ids have no prefix, they're older than the other checked studies
function checkedStudy(id, t, side, main, extra) {
  extra.lines.forEach(l => { l.cut = 2 * parseInt(l.t) - (side === 'w' ? 1 : 2); }); // where the line leaves the main one
  const rep = new Repertoire({ ch: [...main.ch, { t: 'Smaller lines', lines: extra.lines }], pos: { ...extra.pos, ...main.pos } }, side, id === LONDON ? '' : id + '/');
  return { id, t, side, checked: true, rep, lines: rep.lines, n: 1e9 };
}
// checked: every move was checked with Stockfish, and positions (in rep) come with explanations.
const londonStudy = checkedStudy(LONDON, 'London System', 'w', london, extra);
export const rep = londonStudy.rep; // your games are compared with the London only
export const studies = [londonStudy,
  ...names.filter(f => !f.t.startsWith('London System')).map(f => ({ id: slug(f.t), t: f.t, f, n: f.v.length }))].sort((a, b) => b.n - a.n);
export const byId = Object.fromEntries(studies.map(s => [s.id, s]));

export const cfg = { user: '', liUser: '', months: 3, ...read('settings') };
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
// Your rating, for the Lichess statistics: from your newest Lichess game, else your newest chess.com game.
export function myRating() {
  const last = site => db.games.filter(g => g.mine && String(g.url).startsWith(site)).sort((a, b) => b.t - a.t)[0]?.mine;
  return last('https://lichess.org/') || last('https://www.chess.com/') || 1500;
}
