// The board, the address bar, and the parts of the screen that several pages use.
//
// A page is an object registered with addPage(). app.js calls these, all optional except panel():
//   tab            which item in the navigation lights up
//   path           true if the address holds a study, like #study-london-system
//   cur()          what's on the board: { moves, ply }
//   side(st)       'w' or 'b': who sits at the bottom
//   open(st)       runs before drawing; return true to stop, when it goes elsewhere
//   top(st), above(st), under(st), panel(st)    HTML at the top, right above, under and next to the board
//   badge()        a mark on a square: { sq, cls, html }
//   after(st)      runs when the HTML is in place
//   move(m)        a move was made on the board
//   mine(g), arrows(g, fen, live)    may you move, and which arrows to show
//   enter(from), leave(to)
//   do: { name() }                   buttons with data-do="name"
//   click(data, st), input(el), change(el, st), submit(el), key(event)
import { Board } from './board.js';
import { Chess, winPct, evalText } from './core.js';
import { esc, byId, study, cfg, saveCfg } from './state.js';

export const $ = (s, r = document) => r.querySelector(s);
export const pages = {};
export const addPage = (name, page) => { pages[name] = page; };

/* ---------- the address bar ---------- */
export function here() {
  const h = location.hash.slice(1), m = h.match(/^([a-z]+)-(.+)$/);
  if (m && pages[m[1]]?.path && byId[m[2]]) return { name: m[1], id: m[2] };
  return { name: pages[h] && !pages[h].path && (!pages[h].ready || pages[h].ready()) ? h : 'studies', id: null };
}
export const page = () => pages[here().name];
export const go = h => { location.hash === h ? show() : location.hash = h; };

/* ---------- the board ---------- */
export const at = (c, p = c.ply) => { const g = new Chess(); c.moves.slice(0, p).forEach(m => g.move(m)); return g; };
export const arrowOf = (fen, san) => { const m = new Chess(fen).move(san); return { from: m.from, to: m.to }; };
export const board = new Board($('#board'), m => page().move?.(m));
// The corner of the board changes its size on every page; it's remembered, and never gets taller than the window.
const setSize = px => { px ? document.documentElement.style.setProperty('--board-size', px + 'px') : document.documentElement.style.removeProperty('--board-size'); };
setSize(cfg.board);
{
  const grip = $('#grip'); let from = null;
  grip.addEventListener('pointerdown', e => { from = { x: e.clientX, y: e.clientY, w: $('#play').offsetWidth }; grip.setPointerCapture(e.pointerId); e.preventDefault(); });
  // The board is centred, so on one side it only grows half as fast as the pointer moves; doubling keeps the corner under it.
  grip.addEventListener('pointermove', e => { if (from) { const d = Math.max(e.clientX - from.x, e.clientY - from.y); setSize(cfg.board = Math.round(Math.max(320, Math.min(1000, innerHeight - 90, from.w + d * 1.5)))); } });
  const end = () => { if (from) { from = null; saveCfg(); } };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  grip.addEventListener('dblclick', () => { delete cfg.board; setSize(); saveCfg(); });
}
export function draw() {
  const p = page(), c = p.cur?.(); if (!c) return;
  const g = at(c), h = g.history({ verbose: true }), live = c.ply === c.moves.length;
  board.set(g, { last: h.at(-1), movable: p.mine ? p.mine(g, live) : true, arrows: p.arrows?.(g, live) || [], badge: p.badge?.() });
}
export function step(p) {
  const c = page().cur?.(); if (!c) return;
  c.ply = Math.max(0, Math.min(c.moves.length, p)); page().quietSteps ? draw() : show();
}
export function setEval(cp, text = evalText(cp)) {
  const e = $('#eval'), n = $('#cp'); e.classList.toggle('flip', board.flipped); e.style.setProperty('--white', winPct(cp) + '%');
  const t = Math.abs(cp) < 30 ? 'about equal' : `${cp > 0 ? 'White' : 'Black'} is ahead, ${evalText(cp)}`; e.setAttribute('aria-label', t); e.title = t;
  if (n) n.textContent = text;
}
export const navRow = () => `<div class="nav"><p id="cp"></p><p class="eng" id="eng"></p><div><button data-step="-999" aria-label="first move">«</button><button data-step="-1" aria-label="previous move">‹</button><button data-step="1" aria-label="next move">›</button><button data-step="999" aria-label="last move">»</button><button data-do="flip" aria-label="turn the board" title="turn the board">⇅</button></div></div>`;
// The next page leaves the board turned the way it is now, as from a game to the analysis and back.
let keep = false;
export const keepSide = () => { keep = true; };
// The moves run on like text, a number stays with its move. look 'whole': a whole game, in a part of the panel that scrolls by itself
export const moveList = (c, cls = () => '', look = '') => `<div class="moves ${look}">${c.moves.map((m, i) => `${i % 2 ? '' : `<div><span>${i / 2 + 1}.</span>`}<button class="${cls(i)}" data-ply="${i + 1}"${i + 1 === c.ply ? ' aria-current="step"' : ''}>${esc(m)}</button>${i % 2 ? '' : '</div>'}`).join('')}</div>`;

/* ---------- icons ---------- */
const ICONS = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>', filter: '<path d="M4 7h16M7 12h10M10 17h4"/>', chart: '<path d="M5 20v-7M12 20V4M19 20v-11"/>', down: '<path d="M6 9l6 6 6-6"/>', right: '<path d="M9 6l6 6-6 6"/>',
  bullet: '<path d="M4 9h9c4 0 7 1.5 7 3s-3 3-7 3H4zM8 9v6"/>', blitz: '<path d="M13 3L6 13h5l-1 8 8-11h-6z"/>', rapid: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M10 3h4"/>', daily: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>',
};
export const icon = n => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ICONS.rapid}</svg>`;
export const iconButton = (n, act, label, on, words) => `<button class="tool${words ? ' wide' : ''}" data-do="${act}"${words ? '' : ` aria-label="${label}" title="${label}"`} aria-expanded="${!!on}">${icon(n)}${words ? label : ''}</button>`;
// A small i with an explanation, for the mouse, the keyboard and a tap.
export const info = (label, text) => `<span class="info"><button type="button" aria-label="${label}" aria-describedby="tip">${icon('info')}</button><span id="tip" role="tooltip">${text}</span></span>`;

/* ---------- messages ---------- */
let message = '';
export function say(t = '') { message = t; const m = $('#msg'); if (m) { m.textContent = t; m.hidden = !t; } }
export const messageLine = cls => `<p id="msg" role="status" class="${cls}"${message ? '' : ' hidden'}>${esc(message)}</p>`;

/* ---------- drawing the page ---------- */
let shown = '';
const attr = x => 'data-' + x.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
// How to find the button that has the focus again after drawing it anew.
export function focused() {
  const f = document.activeElement; if (!f?.closest?.('main')) return null;
  return f.id ? '#' + CSS.escape(f.id) : ['do', 'step', 'ply', 'line', 'only', 'in', 'all', 'opt', 'fold', 'options', 'side', 'colour', 'by', 'kind', 'themeSet', 'ratingBy'].filter(x => f.dataset[x] != null).map(x => `[${attr(x)}="${f.dataset[x]}"]`)[0];
}
export function show() {
  const { name, id } = here(), p = pages[name], h = location.hash, st = id && study(id);
  document.body.dataset.view = name;
  document.querySelectorAll('nav a').forEach(a => a.hash.slice(1) === (a.className === 'sub' ? name : p.tab) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (p.open?.(st)) return;
  // Redrawing replaces the buttons, so give the focus back to the same one.
  const same = focused();
  const scrolled = ['#panel', '.whole'].map(x => $(x)?.scrollTop || 0);
  $('#top').innerHTML = p.top?.(st) || ''; $('#above').innerHTML = p.above?.(st) || ''; $('#under').innerHTML = p.under?.(st) || ''; $('#panel').innerHTML = p.panel(st);
  if (shown === h) ['#panel', '.whole'].forEach((x, i) => { const e = $(x); if (e) e.scrollTop = scrolled[i]; });
  if (same && shown === h) $('main ' + same)?.focus({ preventScroll: true });
  if (shown !== h) { const s = p.side?.(st); if (s && !keep) board.orient(s === 'b'); keep = false; scrollTo(0, 0); shown = h; }
  draw(); p.after?.(st);
}
