// Data and settings that every page shares. Nothing here draws anything.
import { Repertoire, Progress, analyse, openingStudy, openingBook, setSide, selection, slug, toLichess } from './core.js';
import { openingNames } from './explore.js';
import { build, clean } from './own.js';
import * as remote from './remote.js';
import { FIRST } from '../data/studies.js';

export const { read, save } = remote.store;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
// A file in data/, with its version from the import map in index.html.
export const dataFile = name => import.meta.resolve('../data/' + name);
const json = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };

/* ---------- studies ---------- */
const [london, extra, names] = await Promise.all(['repertoire.json', 'replies.json', 'openings.json'].map(n => json(dataFile(n))));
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

const USUAL = { user: '', liUser: '', months: 3 };
export const cfg = { ...USUAL, ...read('settings') };
// Also after importing a file, which may hold anything.
export const tidyCfg = () => { for (const k of ['sel', 'side']) if (!cfg[k] || typeof cfg[k] !== 'object' || Array.isArray(cfg[k])) cfg[k] = {}; };
tidyCfg();
export const saveCfg = () => save('settings', cfg);
// Your favourite studies, in the order you added them.
export const favourites = () => (Array.isArray(cfg.fav) ? cfg.fav : FIRST).filter(id => typeof id === 'string' && byId[id]);
export function favourite(id) { const f = favourites(); cfg.fav = f.includes(id) ? f.filter(x => x !== id) : [...f, id]; saveCfg(); }
export const prog = new Progress(read('progress') || {});
export const saveProg = () => save('progress', prog.s);
export const rushed = () => ({ best: 0, runs: 0, solved: 0, ...read('rush') }); // time mode: the most puzzles in one minute, how often you played, and all you solved
export const mini = read('minigames') || {}; // what you reached in each minigame, by its id: the best streak, or the puzzles you solved
export const saveMini = () => save('minigames', mini);
export const puzzled = () => { const p = read('puzzleRating'); return { rating: p?.rating > 0 ? p.rating : myRating(), n: p?.n || 0, streak: p?.streak || 0, best: p?.best || 0, solved: p?.solved || p?.n || 0 }; }; // your puzzle rating (before the first one, your Lichess rating), how many counted for it, and puzzles in a row without help or a mistake

// The names and moves of the lines are enough for the list. The positions take longer, so they wait until you open the study.
export const withLines = s => s.lines ? s : Object.assign(s, openingStudy(s.f));
export function study(id) {
  const s = byId[id]; if (!s) return null;
  if (!withLines(s).checked && !s.moves) setSide(s, cfg.side[id] || s.side);
  return s;
}
// What flashplay practises: { lines, any, weak }. Every page reads it with sel() and changes it with choose().
export const sel = st => selection(st.lines, cfg.sel[st.id]);
export function choose(st, change) { // the first main line is what you get without saving anything
  const s = { ...sel(st), ...change }, { lines } = selection(st.lines, { lines: s.lines.map(l => l.id) }), usual = lines.length === 1 && lines[0] === selection(st.lines).lines[0];
  if (usual && !s.any && !s.weak) delete cfg.sel[st.id];
  else cfg.sel[st.id] = { ...(usual ? {} : { lines: lines.map(l => l.id) }), any: s.any, weak: s.weak };
  saveCfg();
}

let namer;
export const openingName = moves => (namer ??= openingNames(names))(moves); // with the variation; see explore.js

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

/* ---------- studies you made yourself ---------- */
export let own = []; // as the pages use them; what's saved of each is in .own
const nameOf = moves => { const o = openingName(moves); return o ? o.v ? `${o.t}: ${o.v}` : o.t : ''; };
const put = d => { const st = build(d, nameOf); byId[d.id] = st; return st; };
export function loadOwn() { own.forEach(s => delete byId[s.id]); const l = read('own'); own = (Array.isArray(l) ? l : []).map(clean).filter(Boolean).map(put); }
const keepOwn = () => save('own', own.length ? own.map(s => ({ ...s.own, lines: s.own.lines.filter(l => l.m.length) })) : null);
export function saveOwn(d) { d.at = Date.now(); const st = put(d), i = own.findIndex(s => s.id === d.id); if (i < 0) { own.push(st); favourite(d.id); } else own[i] = st; keepOwn(); return st; } // a new one also comes on the first page
export function deleteOwn(id) { save('ownGone', { ...read('ownGone'), [id]: Date.now() }); own = own.filter(s => s.id !== id); delete byId[id]; if (Array.isArray(cfg.fav)) { cfg.fav = cfg.fav.filter(x => x !== id); } delete cfg.sel[id]; delete cfg.side[id]; saveCfg(); keepOwn(); }
loadOwn();
// Everything again from what's saved, after a backup or an account brought other things.
export function reloadAll() {
  prog.s = { cards: {}, done: {}, ...read('progress') }; for (const k of Object.keys(cfg)) delete cfg[k]; Object.assign(cfg, USUAL, read('settings')); tidyCfg();
  for (const k of Object.keys(mini)) delete mini[k]; Object.assign(mini, read('minigames')); loadOwn();
  for (const s of studies) if (s.moves && cfg.side[s.id] && cfg.side[s.id] !== s.side) setSide(s, cfg.side[s.id]);
}
