// Puzzles: find the best move. They come from Lichess, or from data/puzzles.json when Lichess can't be reached.
import { readPuzzle } from './core.js';
import { puzzle } from './remote.js';
import { LONDON, read, save } from './state.js';
import { openAnalysis } from './studies.js';
import { addPage, here, show, at, board, arrowOf } from './ui.js';

// { id, moves, ply, start, side, solution, rating, ... }: moves is the whole game up to now, start is where the puzzle begins,
// solution has your moves and the replies, own is true for a built-in one, wait is true while the reply is on its way.
let P = null, loading = false, own = null;
const EMPTY = { moves: [], ply: 0 };
const loadOwn = () => own ??= fetch('data/puzzles.json').then(r => r.ok ? r.json() : Promise.reject()).catch(() => { own = null; return []; });
async function builtIn() {
  const all = await loadOwn(); let done = read('puzzles') || [], left = all.filter(p => !done.includes(p.id));
  if (!left.length) { save('puzzles', null); left = all; } // all solved: start again
  if (left.length > 1) left = left.filter(p => p.id !== P?.id);
  const p = left[Math.floor(Math.random() * left.length)], r = p && readPuzzle(p.game, p.moves);
  return r && { ...r, id: p.id, own: true };
}
const redraw = () => { if (here().name === 'puzzles') show(); };
async function next() {
  if (loading) return; loading = true; loadOwn(); redraw();
  let p = await puzzle(); if (!p || p.id === P?.id) p = await builtIn();
  loading = false; if (p) { P = { ...p, start: p.moves.length, ply: p.moves.length, said: '' }; if (here().name === 'puzzles') board.orient(P.side === 'b'); }
  redraw();
}
const push = san => { P.moves.push(san); P.ply = P.moves.length; };
const want = () => P.solution[P.moves.length - P.start];
function solved() {
  P.done = true;
  if (P.own) save('puzzles', [...new Set([...read('puzzles') || [], P.id])]);
}
function answer(m) {
  if (m.san !== want() && !m.san.endsWith('#')) { P.said = `not ${m.san}, try again`; show(); return board.bad(m.to); } // any mate is right
  P.said = ''; push(m.san);
  if (m.san.endsWith('#') || !want()) solved();
  else { const p = P; p.wait = true; setTimeout(() => { p.wait = false; if (P === p) { push(want()); redraw(); } }, 400); }
  show();
}
const mine = live => !!P && live && !loading && !P.done && !P.wait;

addPage('puzzles', {
  tab: 'puzzles', quietSteps: true, cur: () => P || EMPTY, side: () => P?.side || 'w', move: answer,
  mine: (g, live) => mine(live),
  arrows: (g, live) => mine(live) && P.hint === P.ply ? [arrowOf(g.fen(), want())] : [], // only after a hint
  enter() { if (!P) next(); },
  panel() {
    const next = '<button class="go" data-do="next" title="enter">next puzzle</button>', look = '<button data-do="analyze" title="a">analyze</button>';
    if (!P) return `<p class="soft" aria-live="polite">${loading ? 'loading' : 'no puzzles right now'}</p>${loading ? '' : next}`;
    const top = !P.done ? `${P.side === 'w' ? 'white' : 'black'} to move` : P.rating ? `<span class="soft">rating ${P.rating}</span>` : '&nbsp;';
    const text = loading ? 'loading' : P.done ? 'solved' : P.said || (P.moves.length > P.start ? 'right, go on' : 'find the best move');
    return `<p>${top}</p><p class="say ${loading ? 'soft' : P.done ? 'good' : P.said ? 'err' : 'soft'}" aria-live="polite">${text}</p>
    <div class="row mid">${next}${look}${P.done ? '' : '<button class="bare" data-do="hint" title="h">hint</button>'}</div>`;
  },
  key(e) {
    if (e.key === 'Enter' && !e.repeat && !e.target.closest('button,a')) this.do.next(); else if (e.key === 'a') this.do.analyze(); else if (e.key === 'h') this.do.hint();
  },
  do: { next, analyze() { if (P && !loading) openAnalysis(LONDON, P.moves, P.ply, '#puzzles'); }, hint() { if (!mine(true)) return; P.hint = P.ply = P.moves.length; show(); } },
});
