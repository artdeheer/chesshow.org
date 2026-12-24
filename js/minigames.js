// The list of minigames, and the first one: blind guessing. You see a board for a few seconds, then say what stood on one square.
import { PIECES } from './pieces.js';
import { randomLayout, askSquare, SECONDS, SQUARES } from './blind.js';
import { mini, saveMini } from './state.js';
import { $, addPage, show, board } from './ui.js';

/* ---------- list ---------- */
const GAMES = [{ id: 'blind', t: 'blind guessing' }]; // each one has a page called minigame-<id>, and its best streak is mini[id]
addPage('minigames', { tab: 'minigames', panel: () => `<ul>${GAMES.map(g => `<li><button class="item" data-go="#minigame-${g.id}">${g.t}<span>${mini[g.id] ? 'best streak ' + mini[g.id] : ''}</span></button></li>`).join('')}</ul>` });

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
