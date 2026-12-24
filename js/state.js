// Data and settings that every page shares. Nothing here draws anything.
import { Repertoire, Progress, analyse, openingStudy, openingBook, setSide, slug, toLichess } from './core.js';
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
export const mini = read('minigames') || {}; // the best streak in each minigame
export const saveMini = () => save('minigames', mini);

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
// Your rating on Lichess, for its statistics: { by, rating, theirs }. by is 'lichess', 'chesscom' (converted; theirs is the
// rating there) or 'own'. You choose in the settings; until then it's Lichess if we know that one, else chess.com.
const newest = site => { // bullet and daily ratings say little about blitz and rapid, so only without anything better
  const l = db.games.filter(g => g.mine && String(g.url).startsWith(site)).sort((a, b) => b.t - a.t);
  return l.find(g => g.speed === 'blitz' || g.speed === 'rapid') || l[0];
};
export function ratingFrom(by) {
  if (by === 'own') return cfg.ownRating ? { by, rating: cfg.ownRating } : null;
  if (by === 'lichess') { const r = newest('https://lichess.org/')?.mine || remote.auth()?.rating; return r ? { by, rating: r } : null; }
  const g = newest('https://www.chess.com/'); return g ? { by: 'chesscom', rating: toLichess(g.mine, g.speed), theirs: g.mine } : null;
}
export const ratingBy = () => cfg.ratingBy || ['lichess', 'chesscom'].find(ratingFrom) || 'lichess';
export const myRating = () => (ratingFrom(ratingBy()) || ratingFrom('lichess') || ratingFrom('chesscom') || { rating: 1500 }).rating;
