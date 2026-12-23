// The board, the address bar, and the parts of the screen that several pages use.
//
// A page is an object registered with addPage(). app.js calls these, all optional except panel():
//   tab            which item in the navigation lights up
//   path           true if the address holds a study, like #study-london-system
//   cur()          what's on the board: { moves, ply }
//   side(st)       'w' or 'b': who sits at the bottom
//   open(st)       runs before drawing; return true to stop, when it goes elsewhere
//   top(st), under(st), panel(st)    HTML above, under and next to the board
//   after(st)      runs when the HTML is in place
//   move(m)        a move was made on the board
//   mine(g), arrows(g, fen, live)    may you move, and which arrows to show
//   enter(from), leave(to)
//   do: { name() }                   buttons with data-do="name"
//   click(data, st), input(el), change(el, st), submit(el), key(event)
import { Board } from './board.js';
import { Chess, winPct, evalText } from './core.js';
import { esc, byId, study } from './state.js';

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
export function draw() {
  const p = page(), c = p.cur?.(); if (!c) return;
  const g = at(c), h = g.history({ verbose: true }), live = c.ply === c.moves.length;
  board.set(g, { last: h.at(-1), movable: p.mine ? p.mine(g, live) : true, arrows: p.arrows?.(g, live) || [] });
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
export const navRow = () => `<div class="nav"><p id="cp"></p><div><button data-step="-999" aria-label="first move">«</button><button data-step="-1" aria-label="previous move">‹</button><button data-step="1" aria-label="next move">›</button><button data-step="999" aria-label="last move">»</button><button data-do="flip" aria-label="turn the board" title="turn the board">⇅</button></div></div>`;
export const moveList = (c, cls = () => '') => `<div class="moves">${c.moves.map((m, i) => `${i % 2 ? '' : `<span>${i / 2 + 1}.</span>`}<button class="${cls(i)}" data-ply="${i + 1}"${i + 1 === c.ply ? ' aria-current="step"' : ''}>${esc(m)}</button>`).join('')}</div>`;

/* ---------- messages ---------- */
let message = '';
export function say(t = '') { message = t; const m = $('#msg'); if (m) { m.textContent = t; m.hidden = !t; } }
export const messageLine = cls => `<p id="msg" role="status" class="${cls}"${message ? '' : ' hidden'}>${esc(message)}</p>`;

/* ---------- drawing the page ---------- */
let shown = '';
const attr = x => 'data-' + x.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
export function show() {
  const { name, id } = here(), p = pages[name], h = location.hash, st = id && study(id);
  document.body.dataset.view = name;
  document.querySelectorAll('nav a').forEach(a => a.hash.slice(1) === p.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (p.open?.(st)) return;
  // Redrawing replaces the buttons, so give the focus back to the same one.
  const f = document.activeElement, same = f?.closest?.('main') && (f.id ? '#' + CSS.escape(f.id) : ['do', 'step', 'ply', 'line', 'side', 'colour', 'by', 'themeSet'].filter(x => f.dataset[x] != null).map(x => `[${attr(x)}="${f.dataset[x]}"]`)[0]);
  $('#top').innerHTML = p.top?.(st) || ''; $('#under').innerHTML = p.under?.(st) || ''; $('#panel').innerHTML = p.panel(st);
  if (same && shown === h) $('main ' + same)?.focus({ preventScroll: true });
  if (shown !== h) { const s = p.side?.(st); if (s) board.orient(s === 'b'); scrollTo(0, 0); shown = h; }
  draw(); p.after?.(st);
}
