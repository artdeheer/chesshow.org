// The list of minigames, and the first one: blind guessing. You see a board for a few seconds, then say what stood on one square.
import { PIECES } from './pieces.js';
import { randomLayout, askSquare, seconds, MOST, SQUARES } from './blind.js';
import { mini, saveMini } from './state.js';
import { play } from './sound.js';
import { $, addPage, show, board, backButton, icon, longest } from './ui.js';

/* ---------- list ---------- */
const BLIND_KNIGHT = `<svg viewBox="3 3 42 39" aria-hidden="true"><clipPath id="head"><path d="M22 10C32.5 11 38.5 18 38 39L15 39C15 30 25 32.5 23 18L24 18C24.4 20.9 18.5 25.4 16 27C13 29 13.2 31.3 11 31C10 30 12.4 28 11 28C10 28 11.2 29.2 10 30C9 30 6 31 6 26C6 24 12 14 12 14C12 14 13.9 12.1 14 10.5C13.3 9.5 13.5 8.5 13.5 7.5C14.5 6.5 16.5 10 16.5 10L18.5 10C18.5 10 19.3 8 21 7C22 7 22 10 22 10Z"/></clipPath><path fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" d="M22 10C32.5 11 38.5 18 38 39L15 39C15 30 25 32.5 23 18L24 18C24.4 20.9 18.5 25.4 16 27C13 29 13.2 31.3 11 31C10 30 12.4 28 11 28C10 28 11.2 29.2 10 30C9 30 6 31 6 26C6 24 12 14 12 14C12 14 13.9 12.1 14 10.5C13.3 9.5 13.5 8.5 13.5 7.5C14.5 6.5 16.5 10 16.5 10L18.5 10C18.5 10 19.3 8 21 7C22 7 22 10 22 10Z"/><g class="fold"><path class="gap" clip-path="url(#head)" d="M5 16.2Q20 13 40 17.6"/><path clip-path="url(#head)" d="M5 16.2Q20 13 40 17.6"/><path class="tail" d="M34.5 17Q39 11.5 43 13.5M34.5 17Q39 17.5 42 22"/></g></svg>`;
const CRAZY_QUEEN = `<svg viewBox="3 3 42 39" aria-hidden="true"><g fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><g stroke="none"><circle cx="6.6" cy="13.5" r="2.3"/><circle cx="14.6" cy="8.4" r="2.3"/><circle cx="24" cy="6.3" r="2.5"/><circle cx="33.4" cy="8.4" r="2.3"/><circle cx="41.4" cy="13.5" r="2.3"/></g><path d="M7 15L12.2 22L15 10.5L20 19L24 8L28 19L33 10.5L35.8 22L41 15L36.6 34.5Q24 31.8 11.4 34.5ZM11 37.2Q24 34.6 37 37.2L38 40.8L10 40.8Z"/></g><g class="dizzy"><circle cx="18.2" cy="25" r="5.2"/><circle cx="30" cy="25" r="5.2"/><path d="M18.2 25.0 18.3 25.1 18.2 25.3 18.0 25.4 17.7 25.3 17.4 25.0 17.4 24.5 17.6 24.1 18.1 23.7 18.8 23.7 19.5 24.1 19.9 24.8 19.9 25.7 19.5 26.6 18.5 27.2 17.4 27.2 16.3 26.6 15.6 25.5 15.5 24.1 16.2 22.8 17.4 21.9 19.1 21.8 20.6 22.5 21.7 23.9 21.9 25.8 21.2 27.6 19.6 28.9M30.0 25.0 29.8 25.0 29.7 24.9 29.7 24.7 29.8 24.4 30.2 24.2 30.6 24.3 31.0 24.6 31.2 25.2 31.1 25.9 30.6 26.5 29.8 26.7 28.9 26.5 28.1 25.8 27.8 24.8 28.0 23.7 28.8 22.8 30.1 22.3 31.5 22.6 32.6 23.5 33.2 24.9 32.9 26.6 31.9 27.9 30.2 28.6 28.4 28.4 26.8 27.3 25.9 25.5"/></g></svg>`;
const GAMES = [{ id: 'blind', t: 'blind guessing', icon: BLIND_KNIGHT, key: 'pieces', score: n => longest(n, 'most pieces') }, { id: 'crazy', t: 'crazy puzzles', icon: CRAZY_QUEEN, score: s => `${s.total} solved` }]; // each one has a page called minigame-<id>, and mini[key or id] is what you reached
addPage('minigames', { tab: 'minigames', panel: () => `<ul class="cards">${GAMES.map(g => `<li><button class="card" data-go="#minigame-${g.id}">${g.icon}<b>${g.t}</b>${mini[g.key || g.id] ? `<span>${g.score(mini[g.key || g.id])}</span>` : ''}</button></li>`).join('')}</ul>` });

/* ---------- blind guessing ---------- */
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }, SIDES = { w: 'white', b: 'black' };
const name = p => `${SIDES[p[0]]} ${NAMES[p[1]]}`;
// One piece on the first board, and one more on every next one, until you're wrong. The most pieces you got right is kept in mini.pieces.
// (mini.blind is the streak of an older version, with 8 to 12 pieces on every board. It's kept, but not shown.)
let R = { step: 'start' }; // the round: { step: 'start' | 'look' | 'ask' | 'done', layout, sq, right }
let n = 1, run = false, timer; // how many pieces are on the board, and if this run has a new record
const stop = () => { clearInterval(timer); $('#play').hidden = false; R = { step: 'start' }; n = 1; };

function look() {
  clearInterval(timer);
  if (R.step === 'done' && R.right) n = Math.min(MOST, n + 1); else { n = 1; run = false; }
  const layout = randomLayout(n); let left = seconds(n);
  board.set(asBoard({})); // or the pieces of the last board would slide to their new places
  R = { step: 'look', layout, sq: askSquare(layout) }; show();
  timer = setInterval(() => {
    if (--left) { $('#count').textContent = left; return; }
    clearInterval(timer); R.step = 'ask'; show();
  }, 1000);
}
function answer(p) {
  R.right = p === (R.layout[R.sq] || 'none'); R.step = 'done';
  play(R.right ? 'right' : 'wrong');
  if (R.right && n > (mini.pieces || 0)) { mini.pieces = n; run = true; saveMini(); }
  show();
}

const asBoard = layout => ({ board: () => [SQUARES.map(s => layout[s] && { square: s, color: layout[s][0], type: layout[s][1] })] }); // the only thing Board needs while nothing can move
const choices = () => `<div class="choices">${[...'wb'].flatMap(c => Object.keys(NAMES).map(t => c + t)).map(p => `<button data-piece="${p}" aria-label="${name(p)}"><svg viewBox="0 0 45 45" aria-hidden="true">${PIECES[p]}</svg></button>`).join('')}<button class="none" data-piece="none">empty</button></div>`;
const STEPS = {
  start: () => `<p>remember the board, then name what stood on one square. it starts with one piece, and every board has one more.</p><button class="go" data-do="look">start</button>`,
  look: () => `<p id="count" class="soft" role="timer">${seconds(n)}</p>`,
  ask: () => `<p id="ask" tabindex="-1">what was on ${R.sq}?</p>${choices()}`,
  done: () => { const p = R.layout[R.sq]; return `<p id="told" class="${R.right ? 'good' : 'err'}">${R.right ? 'right' : 'wrong'}, it was ${p ? 'a ' + name(p) : 'empty'}</p>${R.right ? '' : `<p class="soft">${n > 1 ? `you got to ${n - 1} ${n > 2 ? 'pieces' : 'piece'}${run ? ', your new record' : ''}` : 'you didn\'t get past the first piece'}</p>`}<button class="go" data-do="look" aria-describedby="told">${R.right ? `next: ${Math.min(MOST, n + 1)} pieces` : 'start again'}</button>`; },
};

addPage('minigame-blind', {
  tab: 'minigames', side: () => 'w', enter: stop, leave: stop,
  top: () => backButton('minigames', 'data-go="#minigames"'),
  panel: () => `${STEPS[R.step]()}${R.step === 'start' ? '' : `<p class="streak"><span class="score" role="img" aria-label="pieces on the board ${n}" title="pieces on the board">${icon('pawn')}${n}</span>${longest(mini.pieces || 0, 'most pieces')}</p>`}`,
  after() {
    $('#play').hidden = R.step === 'start'; // nothing to see yet
    const marked = R.step === 'ask' || R.step === 'done';
    board.set(asBoard(R.step === 'look' || R.step === 'done' ? R.layout : {}), { last: marked ? { from: R.sq, to: R.sq } : null });
    // The buttons were replaced, so take the keyboard along.
    if (marked) $(R.step === 'ask' ? '#ask' : '[data-do=look]').focus({ preventScroll: true });
  },
  click(d) { if (d.piece && R.step === 'ask') answer(d.piece); },
  do: { look },
});
