// The minigame "crazy puzzles": absurd positions with a forced mate, from data/crazy.json (made by tools/build_crazy.py).
// Every puzzle has one solution: until the last move only one move keeps the mate in time, and at the end any mate is right.
import { PIECES } from './pieces.js';
import { esc, dataFile, mini, saveMini } from './state.js';
import { addPage, here, show, at, board, toolbar, backButton, CHECK } from './ui.js';
import { play } from './sound.js';

let all = null, failed = false;
let P = null; // the puzzle: { id, t, fen, n, m, side, moves, ply, said, hint, pick, wait, done }: m has the solution as e2e4, pick is a pawn move that still needs a piece
const clear = () => board.set({ board: () => [] });
const NAMES = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };
// Saved: { total, done }. done has the ids solved in this round; it starts again when all of them are.
const saved = () => { const s = mini.crazy; return { total: +s?.total || 0, done: Array.isArray(s?.done) ? s.done : [] }; };
const redraw = () => { if (here().name === 'minigame-crazy') show(); };

async function next() {
  if (!all) {
    failed = false; redraw();
    try { const r = await fetch(dataFile('crazy.json')); if (!r.ok) throw 0; all = await r.json(); } catch { failed = true; return redraw(); }
  }
  const s = saved(); let left = all.filter(p => !s.done.includes(p.id));
  if (!left.length) { mini.crazy = { ...s, done: [] }; saveMini(); left = all; }
  const i = all.findIndex(p => p.id === P?.id), p = left.find(p => all.indexOf(p) > i) || left[0]; // from easy to hard
  P = { ...p, side: p.fen.split(' ')[1], moves: [], ply: 0, said: '' };
  if (here().name === 'minigame-crazy') { clear(); board.forget(); board.orient(P.side === 'b'); }
  redraw();
}
const want = () => P.m[P.moves.length];
const uci = m => m.from + m.to + (m.promotion || '');
const push = san => { P.moves.push(san); P.ply = P.moves.length; };
const hinted = () => P?.hint?.ply === P?.moves.length ? P?.hint?.n || 0 : 0;
const mine = live => !!P && live && !P.done && !P.wait;

function answer(m) {
  P.pick = null;
  if (uci(m) !== want() && !m.san.endsWith('#')) { P.said = m.san; show(); return board.bad(m.to); }
  P.said = ''; push(m.san);
  if (m.san.endsWith('#')) {
    const s = saved(); P.done = true; mini.crazy = { total: s.total + 1, done: [...new Set([...s.done, P.id])] }; saveMini();
    play('solved'); board.celebrate(m.to);
  } else {
    const p = P; p.wait = true;
    setTimeout(() => { p.wait = false; if (P === p) { push(at(p).move(want()).san); redraw(); } }, 300);
  }
  show();
}
const choice = () => `<div class="toolbar">${Object.keys(NAMES).map(t => `<button class="press piece" data-promo="${t}" aria-label="${NAMES[t]}"><svg viewBox="0 0 45 45" aria-hidden="true">${PIECES[P.side + t]}</svg></button>`).join('')}</div>`;
function words() {
  if (!P) return failed ? 'no puzzles right now' : 'loading';
  if (P.done) return 'checkmate'; if (P.said) return `not <span class="san">${esc(P.said)}</span>, try again`; if (P.pick) return 'which piece?';
  return P.wait ? '&nbsp;' : P.moves.length ? `right, now mate in ${P.n - P.moves.length / 2}` : `${P.side === 'w' ? 'white' : 'black'} to move, mate in ${P.n}`;
}

addPage('minigame-crazy', {
  tab: 'minigames', quietSteps: true, cur: () => P, side: () => P?.side || 'w',
  mine: (g, live) => mine(live), soon: (g, live) => P?.wait && live && !P.done ? P.side : null,
  arrows: (g, live) => !mine(live) ? [] : P.pick ? [P.pick] : hinted() === 2 ? [{ from: want().slice(0, 2), to: want().slice(2, 4) }] : [], // only after a second hint
  tip: (g, live) => mine(live) && !P.pick && hinted() === 1 ? want().slice(0, 2) : null, // the first one shows the piece
  badge: () => P?.done && P.ply === P.moves.length ? { sq: at(P).history({ verbose: true }).at(-1).to, cls: 'sign best solved', html: CHECK } : null,
  move(m) { if (m.promotion) { P.pick = { from: m.from, to: m.to }; P.said = ''; show(); } else answer(m); }, // the board always takes a queen, here you choose
  enter() { if (!P) next(); },
  after() { if (!P) clear(); },
  top: () => `<div class="crumbs">${backButton('minigames', 'data-go="#minigames"')}<span class="soft">${saved().total} solved</span></div>`,
  above: () => `<p><b>${esc(P?.t) || '&nbsp;'}</b></p><p class="say ${P?.done ? 'good' : P?.said ? 'err' : 'soft'}" aria-live="polite">${words()}</p>`, // two lines, always, so that the board stays where it is
  under: () => P?.pick ? choice() : toolbar({ hint: !P || P.done || hinted() === 2 ? 'off' : P.wait ? 'wait' : '', left: P?.moves.length ? '' : 'off', right: P?.moves.length ? '' : 'off' }, 'next puzzle'),
  panel: () => '',
  click(d) { if (d.promo && P?.pick) answer(at(P).move({ ...P.pick, promotion: d.promo })); },
  key(e) { if (e.key === 'Enter' && !e.repeat && !e.target.closest('button,a')) next(); else if (e.key === 'h') this.do.hint(); },
  do: { next, hint() { if (!mine(true)) return; P.pick = null; P.said = ''; P.ply = P.moves.length; P.hint = { ply: P.ply, n: Math.min(2, hinted() + 1) }; show(); } },
});
