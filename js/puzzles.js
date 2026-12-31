// Puzzles: find the best move. They come from Lichess, near your own puzzle rating, or from data/puzzles.json when Lichess can't be reached.
import { Chess, readPuzzle, ratePuzzle } from './core.js';
import { puzzle } from './remote.js';
import { LONDON, dataFile, puzzled, read, save } from './state.js';
import { openAnalysis } from './studies.js';
import { dayRatings } from './ratings.js';
import { addPage, here, show, at, board, arrowOf, toolbar, moveList, streaks, puzzleModes, CHECK } from './ui.js';
import { play } from './sound.js';

// { id, moves, ply, start, side, solution, rating, ... }: moves is the whole game up to now, start is where the puzzle begins,
// solution has your moves and the replies, score and hint: see below, gained: what it did to your rating, own is true for a built-in one, wait is true while the reply is on its way.
let P = null, loading = false, own = null;
const EMPTY = { moves: [], ply: 0 };
const loadOwn = () => own ??= fetch(dataFile('puzzles.json')).then(r => r.ok ? r.json() : Promise.reject()).catch(() => { own = null; return []; });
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
  let p = await puzzle(puzzled().rating); if (!p || p.id === P?.id) p = await builtIn();
  loading = false; board.forget(); if (p) { P = { ...p, start: p.moves.length, ply: p.moves.length, said: '', score: 1 }; if (here().name === 'puzzles') board.orient(P.side === 'b'); }
  redraw();
}
const push = san => { P.moves.push(san); P.ply = P.moves.length; };
const lastMove = () => at(P, P.moves.length).history({ verbose: true }).at(-1);
const want = () => P.solution[P.moves.length - P.start];
function solved() {
  P.done = true; play('solved'); board.celebrate(lastMove().to);
  const me = puzzled(), streak = P.score === 1 ? me.streak + 1 : 0, rating = P.rating ? ratePuzzle(me.rating, P.rating, P.score, me.n) : me.rating, n = me.n + !!P.rating;
  if (streak) P.lit = Date.now(); P.gained = rating - me.rating; save('puzzleRating', { ...(n ? { rating } : {}), n, streak, days: P.rating ? dayRatings(read('puzzleRating')?.days, me.rating, rating) : read('puzzleRating')?.days || [], best: Math.max(streak, me.best), solved: me.solved + 1 });
  if (P.own) save('puzzles', [...new Set([...read('puzzles') || [], P.id])]);
}
function answer(m) {
  if (m.san !== want() && !m.san.endsWith('#')) { P.score = 0; P.said = `not ${m.san}, try again`; show(); return board.bad(m.to); } // any mate is right
  P.said = ''; push(m.san);
  const done = m.san.endsWith('#') || !want();
  if (!done) { const p = P; p.wait = true; setTimeout(() => { p.wait = false; if (P === p) { push(want()); redraw(); } }, 220); }
  if (done) solved(); show();
}
const mine = live => !!P && live && !loading && !P.done && !P.wait;

// The first hint names the piece, the second one shows the move.
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const hinted = () => P?.hint?.ply === P?.moves.length ? P?.hint?.n || 0 : 0;
const hintText = () => hinted() === 2 ? `play ${want()}` : `move the ${NAMES[new Chess(at(P, P.moves.length).fen()).move(want()).piece]}`;

// Looking back: buttons for one move back and forward, and the moves since the puzzle began.
const steps = () => ({ left: P.ply > P.start ? '' : 'off', right: P.ply < P.moves.length ? '' : 'off' });
const played = () => P.moves.length > P.start ? moveList(P, () => '', 'since', P.start) : '';

addPage('puzzles', {
  tab: 'puzzles', cur: () => P || EMPTY, side: () => P?.side || 'w', move: answer,
  mine: (g, live) => mine(live), soon: (g, live) => P?.wait && live && !P.done && !loading ? P.side : null,
  arrows: (g, live) => mine(live) && hinted() === 2 ? [arrowOf(g.fen(), want())] : [],
  tip: (g, live) => mine(live) && hinted() === 1 ? arrowOf(g.fen(), want()).from : null,
  badge: () => P?.done && P.ply === P.moves.length ? { sq: lastMove().to, cls: 'sign best solved', html: CHECK } : null,
  enter() { if (!P) next(); },
  above() { // two lines, always, so that the board stays where it is
    const [text, cls] = loading ? ['loading', 'soft'] : !P ? ['no puzzles right now', 'soft'] : P.done ? ['solved', 'good'] : P.said ? [P.said, 'err'] : hinted() ? [hintText(), ''] : [P.moves.length > P.start ? 'right, go on' : 'find the best move', ''];
    const below = !P || loading ? '&nbsp;' : !P.done ? `${P.side === 'w' ? 'white' : 'black'} to move` : P.rating ? `this puzzle: ${P.rating}` : 'without a rating', g = P?.done && !loading ? P.gained : null, me = puzzled();
    return `<div><p class="say ${cls}" aria-live="polite">${text}</p><p class="soft">${below}</p></div><div class="rating">${streaks(P && !P.done && P.score < 1 ? 0 : me.streak, me.best, Date.now() - P?.lit < 1200)}<p><small>rating</small>${g ? `<i class="${g > 0 ? 'up' : 'down'}">${g > 0 ? '+' : '\u2212'}${Math.abs(g)}</i>` : ''}<b>${me.rating}</b></p></div>`;
  },
  // analyzing and the next puzzle only come when it's solved; with two hints everyone gets there
  under: () => loading || !P ? toolbar({ hint: loading ? 'wait' : 'off' }, loading ? '' : 'try again') : P.done ? toolbar({ analyze: '', ...steps() }, 'next puzzle') + played() : toolbar({ hint: hinted() === 2 ? 'off' : P.wait ? 'wait' : '', ...steps() }) + played(),
  panel: () => puzzleModes('puzzles'),
  key(e) {
    if (e.key === 'Enter' && !e.repeat && !e.target.closest('button,a')) this.do.next(); else if (e.key === 'a') this.do.analyze(); else if (e.key === 'h') this.do.hint();
  },
  do: {
    next() { if (!P || P.done) next(); }, analyze() { if (P?.done && !loading) openAnalysis(LONDON, P.moves, P.ply, '#puzzles'); },
    hint() { if (P && !loading && !P.done && !P.wait && hinted() < 2) { P.ply = P.moves.length; P.hint = { ply: P.ply, n: hinted() + 1 }; P.score = Math.min(P.score, P.hint.n === 1 ? .5 : 0); P.said = ''; show(); } },
  },
});
