// Time mode: one minute, puzzles that get harder, and it stops after three mistakes. The clock starts with your first move.
// A wrong move takes you to the next puzzle. At the end you can look at every puzzle again.
import { readPuzzle } from './core.js';
import { puzzleSet } from './remote.js';
import { LONDON, dataFile, read, rushed, save } from './state.js';
import { openAnalysis } from './studies.js';
import { $, addPage, here, show, at, board, toolbar, moveList, miniBoard, icon, longest, puzzleModes } from './ui.js';
import { play } from './sound.js';

export const SECONDS = 60, MISTAKES = 3;
// The run: { step: 'loading' | 'none' | 'ready' | 'run' | 'done', list, i, done, wrong, ends, record }. done has { p, ok } for each puzzle
// you had, wrong counts the mistakes. A puzzle on the board: { moves, ply, start, side, solution, rating }, wait while the reply is on its way.
let R = null, P = null, L = null, timer; // L: the puzzle you look at again after the end
const EMPTY = { moves: [], ply: 0 };
const right = () => R.done.filter(x => x.ok).length, left = () => R.ends ? Math.max(0, R.ends - Date.now()) : SECONDS * 1000;
const clock = () => { const s = Math.ceil(left() / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const redraw = () => { if (here().name === 'rush') show(); };
const deal = p => ({ ...p, moves: [...p.moves], start: p.moves.length, ply: p.moves.length });
async function builtIn() { // without Lichess: the site's own puzzles, the short ones first
  try {
    const r = await fetch(dataFile('puzzles.json')), all = r.ok ? await r.json() : [];
    return all.map(p => [Math.random(), p]).sort((a, b) => a[1].moves.length - b[1].moves.length || a[0] - b[0]).map(([, p]) => ({ ...readPuzzle(p.game, p.moves), id: p.id }));
  } catch { return []; }
}
async function prepare() {
  clearInterval(timer); const q = R = { step: 'loading', list: [], i: 0, done: [], wrong: 0, ends: 0 }; P = L = null; redraw();
  let list = await puzzleSet(); if (list.length < 10) list = await builtIn(); if (R !== q) return;
  q.list = list; if (list.length) { q.step = 'ready'; put(); } else q.step = 'none'; redraw();
}
function put() { board.forget(); P = deal(R.list[R.i]); if (here().name === 'rush') board.orient(P.side === 'b'); }
function begin() {
  const q = R; q.step = 'run'; q.ends = Date.now() + SECONDS * 1000;
  let last = SECONDS; timer = setInterval(() => { if (R !== q || q.step !== 'run') return clearInterval(timer); if (!left()) return finish(); const s = Math.ceil(left() / 1000); if (s < last) { last = s; play(s <= 10 ? 'hurry' : 'tick'); } const e = $('#clock'); if (e) { e.textContent = clock(); e.classList.toggle('err', left() < 1e4); } }, 100);
}
function finish() {
  if (R.step !== 'run') return; clearInterval(timer); R.step = 'done'; P = null;
  const s = rushed(), n = right(); R.record = n > s.best; save('rush', { best: Math.max(n, s.best), runs: s.runs + 1, solved: s.solved + n }); play(R.record ? 'solved' : 'over'); redraw();
}
const want = () => P.solution[P.moves.length - P.start], push = san => { P.moves.push(san); P.ply = P.moves.length; };
function closePuzzle(ok) { // and on to the next one
  R.done.push({ p: R.list[R.i], ok }); if (ok) play('right'); else R.wrong++;
  const q = R, p = P; p.wait = p.over = true;
  setTimeout(() => { if (R !== q || q.step !== 'run' || P !== p) return; if (q.wrong >= MISTAKES || ++q.i >= q.list.length) return finish(); put(); redraw(); }, ok ? 250 : 500);
}
function answer(m) {
  if (R.step === 'ready') begin();
  if (m.san !== want() && !m.san.endsWith('#')) { closePuzzle(false); show(); return board.bad(m.to); }
  push(m.san); if (m.san.endsWith('#') || !want()) closePuzzle(true);
  else { const p = P; p.wait = true; setTimeout(() => { p.wait = false; if (P === p) { push(want()); redraw(); } }, 180); }
  show();
}
const playing = () => R && ['ready', 'run'].includes(R.step);
const crosses = () => `<span class="score crosses" role="img" aria-label="${R.wrong} of ${MISTAKES} mistakes" title="mistakes">${[...Array(MISTAKES)].map((_, i) => `<i${i < R.wrong ? ' class="err"' : ''}>${icon('close')}</i>`).join('')}</span>`;
function look(i) { const { p } = R.done[i], q = deal(p); L = { ...q, i, moves: [...q.moves, ...p.solution] }; board.orient(L.side === 'b'); show(); scrollTo(0, 0); }
function results() {
  const n = right();
  return `<div class="stack result"><p class="big">${n}</p><p class="${R.record ? 'good' : 'soft'}">${R.record ? 'a new record' : `solved, your record is ${rushed().best}`}</p><button class="go" data-do="again">play again</button></div>
  ${R.done.length ? `<ul class="cards small">${R.done.map(({ p, ok }, i) => `<li><button class="card" data-look="${i}" aria-label="puzzle ${i + 1}, ${ok ? 'solved' : 'wrong'}"${L?.i === i ? ' aria-current="true"' : ''}>${miniBoard(at({ moves: p.moves, ply: p.moves.length }), p.side === 'b')}<span class="${ok ? 'good' : 'err'}">${icon(ok ? 'check' : 'close')}${p.rating || ''}</span></button></li>`).join('')}</ul>` : ''}`;
}
const panel = () => !R || R.step === 'loading' ? '<p class="soft">getting puzzles</p>' : R.step === 'none' ? '<p class="soft">no puzzles right now</p><button data-do="again">try again</button>' : R.step === 'ready' ? `<div class="row mid">${longest(rushed().best)}</div>` : '';

addPage('rush', {
  tab: 'puzzles', cur: () => L || P || EMPTY, side: () => (L || P)?.side || 'w', move: answer,
  mine: (g, live) => !L && playing() && live && !P.wait, soon: (g, live) => !L && R?.step === 'run' && P?.wait && !P.over && live ? P.side : null,
  enter(from) { if (!(from === 'study' && L)) prepare(); }, // back from the analysis you still see the same puzzle
  leave(to) { if (R.step === 'run') { finish(); R = null; } else if (to !== 'study') R = { ...R, step: 'left' }; clearInterval(timer); $('#play').hidden = false; },
  above() { // two lines, always, so that the board stays where it is
    if (L) return `<div><p class="say">puzzle ${L.i + 1}, ${R.done[L.i].ok ? 'solved' : 'wrong'}</p><p class="soft">${L.rating ? `rated ${L.rating}` : '&nbsp;'}</p></div>`;
    if (!playing()) return '';
    return `<div><p class="say">${P.side === 'w' ? 'white' : 'black'} to move</p><p class="soft">${R.step === 'ready' ? 'move to start the clock' : P.rating ? `this puzzle: ${P.rating}` : '&nbsp;'}</p></div>
    <div class="rating"><p class="streak">${crosses()}<span class="score" role="img" aria-label="${right()} solved" title="solved">${icon('check')}${right()}</span></p><p><b id="clock" role="timer"${left() < 1e4 ? ' class="err"' : ''}>${clock()}</b></p></div>`;
  },
  under: () => L ? toolbar({ analyze: '', left: L.ply > L.start ? '' : 'off', right: L.ply < L.moves.length ? '' : 'off' }) + moveList(L, () => '', 'since', L.start) : '',
  panel: () => R?.step === 'done' ? puzzleModes('rush', true) + results() : panel() + puzzleModes('rush'),
  after() { $('#play').hidden = !L && !playing(); },
  click(d) { if (d.look) look(+d.look); },
  do: { again: prepare, analyze() { if (L) openAnalysis(LONDON, L.moves, L.ply, '#rush'); } },
});
