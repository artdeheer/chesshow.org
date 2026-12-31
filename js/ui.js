// The board, the address bar, and the parts of the screen that several pages use.
//
// A page is an object registered with addPage(). app.js calls these, all optional except panel():
//   tab            which item in the navigation lights up
//   path           true if the address holds a study, like #study-london-system
//   cur()          what's on the board: { moves, ply }, and fen if it doesn't start from the first position
//   side(st)       'w' or 'b': who sits at the bottom
//   open(st)       runs before drawing; return true to stop, when it goes elsewhere
//   top(st), above(st), under(st), panel(st)    HTML at the top, right above, under and next to the board
//   badge()        a mark on a square: { sq, cls, html }
//   tip(g, live)   a square to point at
//   soon(g, live)  your colour if the other side is about to move, so that you can play ahead
//   marks(g)       saved arrows and circles of this position
//   drew(list, g)  someone drew on the board; with this a click doesn't remove the drawings
//   after(st)      runs when the HTML is in place
//   move(m)        a move was made on the board
//   mine(g), arrows(g, fen, live)    may you move, and which arrows to show
//   enter(from), leave(to)
//   do: { name() }                   buttons with data-do="name"
//   click(data, st), input(el), change(el, st), submit(el), key(event)
import { Board } from './board.js';
import { play } from './sound.js';
import { PIECES } from './pieces.js';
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
export const at = (c, p = c.ply) => { const g = new Chess(c.fen); c.moves.slice(0, p).forEach(m => g.move(m)); return g; };
export const arrowOf = (fen, san) => { const m = new Chess(fen).move(san); return { from: m.from, to: m.to }; };
export const board = new Board($('#board'), m => page().move?.(m));
board.heard = play; board.toQueen = () => !!cfg.queen && !page().choose; // choose: a page where the piece you take can be the point
board.onDraw = l => { const p = page(), c = p.cur?.(); if (p.drew && c) p.drew(l, at(c)); };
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
  const g = at(c), h = g.history({ verbose: true }), live = c.ply === c.moves.length, movable = p.mine ? p.mine(g, live) : true;
  board.set(g, { last: h.at(-1), movable, soon: !movable && p.soon?.(g, live) || null, arrows: p.arrows?.(g, live) || [], badge: p.badge?.(), tip: p.tip?.(g, live), marks: p.marks?.(g), keep: !!p.drew });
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
export const navRow = () => `<div class="nav"><p id="cp"></p><p class="eng" id="eng"></p>${stepBar()}</div>`;
// The next page leaves the board turned the way it is now, as from a game to the analysis and back.
let keep = false;
export const keepSide = () => { keep = true; };
// The moves run on like text, a number stays with its move. look 'whole': a whole game, in a part of the panel that scrolls by itself
// from: leave out the moves before this one
export const moveList = (c, cls = () => '', look = '', from = 0) => `<div class="moves ${look}">${c.moves.map((m, i) => i < from ? '' : `${i % 2 && i > from ? '' : `<div><span>${(i >> 1) + 1}${i % 2 ? '...' : '.'}</span>`}<button class="${cls(i)}" data-ply="${i + 1}"${i + 1 === c.ply ? ' aria-current="step"' : ''}>${esc(m)}</button>${i % 2 ? '' : '</div>'}`).join('')}</div>`;

/* ---------- icons ---------- */
const ICONS = {
  hint: '<path d="M9 17.5h6M10 20.5h4M8.8 14.6C7.2 13.5 6 11.7 6 9.5a6 6 0 0 1 12 0c0 2.2-1.2 4-2.8 5.1-.5.4-.7.9-.7 1.4v1.5h-5V16c0-.5-.2-1-.7-1.4z"/>',
  analyze: '<circle cx="10.5" cy="10.5" r="7"/><path d="M15.7 15.7L21 21M7.5 12.5v-2M10.5 12.5V7.5M13.5 12.5v-3"/>',
  takeback: '<path d="M8.5 5L4 9.5 8.5 14M4.5 9.5H14a5.5 5.5 0 0 1 0 11H9"/>',
  flip: '<path d="M2.8 10.5A9.5 9.5 0 0 1 20.3 7.3M20.9 3v4.7h-4.7M21.2 13.5A9.5 9.5 0 0 1 3.7 16.7M3.1 21v-4.7h4.7"/><path d="M8 8h8v8H8z" stroke-width="1.4"/><path d="M8 8h4v4H8zM12 12h4v4h-4z" fill="currentColor" stroke="none"/>',
  next: '<path d="M5 12h14M13 6l6 6-6 6"/>', left: '<path d="M15 5l-7 7 7 7"/>', first: '<path d="M18 6l-6 6 6 6M11 6l-6 6 6 6"/>', last: '<path d="M6 6l6 6-6 6M13 6l6 6-6 6"/>',
  dark: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>', light: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7"/>',
  save: '<path d="M12 3.5V15M7.5 10.5L12 15l4.5-4.5M4.5 20.5h15"/>', load: '<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8M4.5 20.5h15"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  flame: '<path d="M12 2.5c.6 3.6 5.8 6 5.8 11.6a5.8 5.8 0 0 1-11.6 0c0-2.4 1.1-4 2.4-5.3.2 1.6.8 2.5 1.8 3C10 8.5 10.4 5 12 2.500z"/>', trophy: '<path d="M7.5 4h9v5.500a4.5 4.5 0 0 1-9 0zM7.5 5.500H4c0 3.200 1.300 5 3.900 5.200M16.5 5.500H20c0 3.200-1.300 5-3.900 5.200M12 14v3.500M8 20.500h8M9.5 20.500c0-1.800 1-3 2.5-3s2.5 1.200 2.5 3"/>',
  star: '<path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>', plus: '<path d="M12 4.5v15M4.5 12h15"/>',
  heart: '<path d="M12 20s-7.5-4.6-9-9.2C2 7.3 4.2 4.5 7.3 4.5c2 0 3.7 1.1 4.7 2.8 1-1.7 2.7-2.8 4.7-2.8 3.1 0 5.3 2.8 4.3 6.3C19.5 15.4 12 20 12 20z"/>', pencil: '<path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.5l3.5 3.5"/>', trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>', cut: '<circle cx="6.5" cy="6.5" r="2.7"/><circle cx="6.5" cy="17.5" r="2.7"/><path d="M8.8 8.2L20 17M8.8 15.8L20 7"/>', picture: '<path d="M4 5h16v14H4zM4 16l4.5-4.5 3.5 3.5 3-3 5 5"/><circle cx="15.5" cy="9" r="1.3"/>', up: '<path d="M12 19.5V5M6 11l6-6 6 6"/>', paste: '<path d="M8 5H5.5v15.5h13V5H16M8.5 3.5h7v3.5h-7zM9 12h6M9 16h4"/>',
  pawn: '<path d="M12 3.3a3.2 3.2 0 1 1 0 6.4a3.2 3.2 0 1 1 0-6.4zM8.5 11.5h7M10.3 11.5c0 2.8-.8 4.7-3 6.5h9.4c-2.2-1.8-3-3.7-3-6.5M6 20.8h12"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  tree: '<path d="M3 12h5M8 12c4 0 3-7 8-7M8 12h8M8 12c4 0 3 7 8 7"/><circle cx="18.5" cy="5" r="2"/><circle cx="18.5" cy="12" r="2"/><circle cx="18.5" cy="19" r="2"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', on: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500zM15.5 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/>', off: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.2"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>', filter: '<path d="M4 7h16M7 12h10M10 17h4"/>', chart: '<path d="M5 20v-7M12 20V4M19 20v-11"/>', down: '<path d="M6 9l6 6 6-6"/>', right: '<path d="M9 6l6 6-6 6"/>',
  bullet: '<path d="M4 9h9c4 0 7 1.5 7 3s-3 3-7 3H4zM8 9v6"/>', blitz: '<path d="M13 3L6 13h5l-1 8 8-11h-6z"/>', rapid: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M10 3h4"/>', daily: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>',
};
export const icon = n => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ICONS.rapid}</svg>`;
export const iconButton = (n, act, label, on, words) => `<button class="tool${words ? ' wide' : ''}" data-do="${act}"${words ? '' : ` aria-label="${label}" title="${label}"`} aria-expanded="${!!on}">${icon(n)}${words ? label : ''}</button>`;
/* ---------- the toolbar under the board ---------- */
// Icon buttons: the name shows on hover and with the keyboard, and on a phone as a word under the icon.
const TOOLS = { hint: ['hint', 'hint', 'h'], analyze: ['analyze', 'analyze', 'a'], takeback: ['take back', 'take back'], flip: ['flip board', 'flip'], left: ['previous move', 'back', '', -1], right: ['next move', 'forward', '', 1] };
const tool = (ic, label, attrs, word = '') => `<button class="press" aria-label="${label}" ${attrs}>${icon(ic)}${word && `<small>${word}</small>`}</button>`;
// tools: { name: state }, where 'off' dims a button and 'wait' only ignores it for a moment, so that it doesn't flicker.
// Flipping is always there, and go is the text of the yellow button; without it there's no such button.
export const toolbar = (tools, go) => `<div class="toolbar">${Object.entries({ ...tools, flip: '' }).map(([n, state]) => {
  const [label, word, key, by] = TOOLS[n]; // not the disabled attribute: that would lose the keyboard's place
  return tool(n, label, `${by ? `data-step="${by}"` : `data-do="${n}"`}${key ? ` aria-keyshortcuts="${key}"` : ''}${state ? ` aria-disabled="true" data-state="${state}"` : ''}`, word);
}).join('')}${go ? `<button class="go" data-do="next" title="enter">${go}${icon('next')}</button>` : ''}</div>`;
export const stepBar = () => `<div class="toolbar steps">${[['first', 'first move', -999], ['left', 'previous move', -1], ['right', 'next move', 1], ['last', 'last move', 999]].map(([i, t, n]) => tool(i, t, `data-step="${n}"`)).join('')}${tool('flip', 'flip board', 'data-do="flip"')}</div>`;
export const backButton = (text, attrs) => `<button class="press back" ${attrs}>${icon('left')}<span>${text}</span></button>`;

// A small i with an explanation, for the mouse, the keyboard and a tap.
export const info = (label, text) => `<span class="info"><button type="button" aria-label="${label}" aria-describedby="tip">${icon('info')}</button><span id="tip" role="tooltip">${text}</span></span>`;

// A small picture of a position.
export const miniBoard = (chess, flipped) => `<span class="mini" aria-hidden="true">${chess.board().flat().filter(Boolean).map(p => { const x = 'abcdefgh'.indexOf(p.square[0]), y = 8 - p.square[1];
  return `<svg viewBox="0 0 45 45" style="left:${(flipped ? 7 - x : x) * 12.5}%;top:${(flipped ? 7 - y : y) * 12.5}%">${PIECES[p.color + p.type]}</svg>`; }).join('')}</span>`;
// A flame with your streak now (none at zero; grew: it flares up for a moment), and a trophy with the longest one.
export const longest = (n, t = 'longest streak') => `<span class="score won" role="img" aria-label="${t} ${n}" title="${t}">${icon('trophy')}${n}</span>`;
export const streaks = (now, best, grew) => `<p class="streak">${now ? `<span class="score hot${grew ? ' grew' : ''}" role="img" aria-label="streak ${now}" title="streak">${icon('flame')}${now}</span>` : ''}${longest(best)}</p>`;
// How much you've learned of something, n from 0 to 1.
export const bar = n => `<span class="bar" aria-hidden="true"><i style="width:${n * 100}%"></i></span>`;
export const CHECK = '<svg viewBox="0 0 24 24"><path d="M6.5 12.500l3.800 3.800 7.200-8"/></svg>'; // on the board when something is solved

// The kinds of puzzles, each on a page of its own.
const MODES = { puzzles: 'rated', rush: 'time mode', mistakes: 'mistakes' }; let modesOpen = false; // open also stays open when the page is drawn again
export const puzzleModes = (now, down) => `<details class="menu${down ? ' down' : ''}"${modesOpen ? ' open' : ''}><summary aria-label="kind of puzzles: ${MODES[now]}">${MODES[now]}</summary><div>${Object.entries(MODES).map(([v, t]) => `<button data-go="#${v}"${v === now ? ' aria-current="true"' : ''}>${t}</button>`).join('')}</div></details>`;
document.addEventListener('toggle', e => { if (e.target.matches?.('.menu')) modesOpen = e.target.open; }, true);
const shut = () => { modesOpen = false; $('.menu[open]')?.removeAttribute('open'); };
document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) shut(); }); document.addEventListener('click', e => { if (e.target.closest('.menu button')) shut(); }, true); document.addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });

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
  return f.id ? '#' + CSS.escape(f.id) : ['do', 'step', 'ply', 'line', 'only', 'in', 'all', 'opt', 'fold', 'options', 'side', 'colour', 'by', 'kind', 'themeSet', 'ratingBy', 'san', 'node', 'pick', 'view', 'fav', 'like', 'look', 'sort', 'hue', 'sound'].filter(x => f.dataset[x] != null).map(x => `[${attr(x)}="${f.dataset[x]}"]`)[0];
}
export function show() {
  const { name, id } = here(), p = pages[name], h = location.hash, st = id && study(id);
  document.body.dataset.view = name; document.body.classList.remove('loading'); // the placeholders of index.html
  document.querySelectorAll('nav a').forEach(a => a.hash.slice(1) === p.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (p.open?.(st)) return;
  if (shown !== h) { const s = p.side?.(st); if (s && !keep) board.orient(s === 'b'); keep = false; } // first, because the names beside the board depend on it
  // Redrawing replaces the buttons, so give the focus back to the same one.
  const same = focused();
  const scrolled = ['#panel', '.whole', '#view'].map(x => $(x)?.scrollTop || 0);
  $('#top').innerHTML = p.top?.(st) || ''; $('#above').innerHTML = p.above?.(st) || ''; $('#under').innerHTML = p.under?.(st) || ''; $('#panel').innerHTML = p.panel(st);
  if (shown === h) ['#panel', '.whole', '#view'].forEach((x, i) => { const e = $(x); if (e) e.scrollTop = scrolled[i]; });
  if (same && (shown === h || $('.modes ' + same))) $('main ' + same)?.focus({ preventScroll: true });
  if (shown !== h) { scrollTo(0, 0); shown = h; board.wipe(); board.forget(); }
  draw(); p.after?.(st);
}
