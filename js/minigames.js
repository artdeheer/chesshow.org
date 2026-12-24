// The list of minigames, and the first one: blind guessing. You see a board for a few seconds, then say what stood on one square.
import { PIECES } from './pieces.js';
import { randomLayout, askSquare, SECONDS, SQUARES } from './blind.js';
import { mini, saveMini } from './state.js';
import { $, addPage, show, board } from './ui.js';

/* ---------- list ---------- */
const BLIND_KNIGHT = `<svg viewBox="3 3 42 39" aria-hidden="true"><clipPath id="head"><path d="M22 10C32.5 11 38.5 18 38 39L15 39C15 30 25 32.5 23 18L24 18C24.4 20.9 18.5 25.4 16 27C13 29 13.2 31.3 11 31C10 30 12.4 28 11 28C10 28 11.2 29.2 10 30C9 30 6 31 6 26C6 24 12 14 12 14C12 14 13.9 12.1 14 10.5C13.3 9.5 13.5 8.5 13.5 7.5C14.5 6.5 16.5 10 16.5 10L18.5 10C18.5 10 19.3 8 21 7C22 7 22 10 22 10Z"/></clipPath><path fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" d="M22 10C32.5 11 38.5 18 38 39L15 39C15 30 25 32.5 23 18L24 18C24.4 20.9 18.5 25.4 16 27C13 29 13.2 31.3 11 31C10 30 12.4 28 11 28C10 28 11.2 29.2 10 30C9 30 6 31 6 26C6 24 12 14 12 14C12 14 13.9 12.1 14 10.5C13.3 9.5 13.5 8.5 13.5 7.5C14.5 6.5 16.5 10 16.5 10L18.5 10C18.5 10 19.3 8 21 7C22 7 22 10 22 10Z"/><g class="fold"><path class="gap" clip-path="url(#head)" d="M5 16.2Q20 13 40 17.6"/><path clip-path="url(#head)" d="M5 16.2Q20 13 40 17.6"/><path class="tail" d="M34.5 17Q39 11.5 43 13.5M34.5 17Q39 17.5 42 22"/></g></svg>`;
const GAMES = [{ id: 'blind', t: 'blind guessing', icon: BLIND_KNIGHT }]; // each one has a page called minigame-<id>, and its best streak is mini[id]
addPage('minigames', { tab: 'minigames', panel: () => `<ul class="cards">${GAMES.map(g => `<li><button class="card" data-go="#minigame-${g.id}">${g.icon}<b>${g.t}</b>${mini[g.id] ? `<span>best streak ${mini[g.id]}</span>` : ''}</button></li>`).join('')}</ul>` });

/* ---------- blind guessing ---------- */
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }, SIDES = { w: 'white', b: 'black' };
const name = p => `${SIDES[p[0]]} ${NAMES[p[1]]}`;
let R = { step: 'start' }; // the round: { step: 'start' | 'look' | 'ask' | 'done', layout, sq, right }
let streak = 0, timer;
const stop = () => { clearInterval(timer); R = { step: 'start' }; streak = 0; };

function look() {
  clearInterval(timer);
  const layout = randomLayout(); let left = SECONDS;
  board.set(asBoard({})); // or the pieces of the last board would slide to their new places
  R = { step: 'look', layout, sq: askSquare(layout) }; show();
  timer = setInterval(() => {
    if (--left) { $('#count').textContent = left; return; }
    clearInterval(timer); R.step = 'ask'; show();
  }, 1000);
}
function answer(p) {
  R.right = p === (R.layout[R.sq] || 'none'); R.step = 'done';
  streak = R.right ? streak + 1 : 0;
  if (streak > (mini.blind || 0)) { mini.blind = streak; saveMini(); }
  show();
}

const asBoard = layout => ({ board: () => [SQUARES.map(s => layout[s] && { square: s, color: layout[s][0], type: layout[s][1] })] }); // the only thing Board needs while nothing can move
const choices = () => `<div class="choices">${[...'wb'].flatMap(c => Object.keys(NAMES).map(t => c + t)).map(p => `<button data-piece="${p}" aria-label="${name(p)}"><svg viewBox="0 0 45 45" aria-hidden="true">${PIECES[p]}</svg></button>`).join('')}<button class="none" data-piece="none">empty</button></div>`;
const STEPS = {
  start: () => `<p>remember the board, then name the piece on one square.</p><button class="go" data-do="look">start</button>`,
  look: () => `<p id="count" class="soft" role="timer">${SECONDS}</p>`,
  ask: () => `<p id="ask" tabindex="-1">what was on ${R.sq}?</p>${choices()}`,
  done: () => { const p = R.layout[R.sq]; return `<p id="told" class="${R.right ? 'good' : 'err'}">${R.right ? 'right' : 'wrong'}, it was ${p ? 'a ' + name(p) : 'empty'}</p><button class="go" data-do="look" aria-describedby="told">next board</button>`; },
};

addPage('minigame-blind', {
  tab: 'minigames', side: () => 'w', enter: stop, leave: stop,
  top: () => '<button class="bare" data-go="#minigames">‹ minigames</button>',
  panel: () => `${STEPS[R.step]()}${R.step === 'start' ? '' : `<p class="soft streak">streak ${streak} · best ${mini.blind || 0}</p>`}`,
  after() {
    const marked = R.step === 'ask' || R.step === 'done';
    board.set(asBoard(R.step === 'look' || R.step === 'done' ? R.layout : {}), { last: marked ? { from: R.sq, to: R.sq } : null });
    // The buttons were replaced, so take the keyboard along.
    if (marked) $(R.step === 'ask' ? '#ask' : '[data-do=look]').focus({ preventScroll: true });
  },
  click(d) { if (d.piece && R.step === 'ask') answer(d.piece); },
  do: { look },
});
