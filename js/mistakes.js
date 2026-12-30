// Puzzles from your own games: the moments where there was one good move, and you played something else.
// They come from the games that were reviewed. When there are few left, more of your games are gone through while you're here.
import { missed } from './core.js';
import { goThrough, keepReview, reviewed } from './reviewing.js';
import { LONDON, db, esc, read, save } from './state.js';
import { openAnalysis } from './studies.js';
import { $, addPage, here, show, at, board, arrowOf, toolbar, icon, puzzleModes, CHECK } from './ui.js';
import { play } from './sound.js';

// { id, g, moves, ply, start, side, best, was, said, hint, clean, done }: was is what you played, clean means solved without a mistake or the whole move given away.
let P = null, busy = null, failed = false; // busy: the game being gone through, { g, n, stop }
const EMPTY = { moves: [], ply: 0 }, ENOUGH = 5, IN_VAIN = 8; // so many puzzles waiting is enough; after so many games without a new one it stops
const kept = () => { const m = read('missed'); return { done: Array.isArray(m?.done) ? m.done : [], n: m?.n || 0 }; }; // the ones you solved, and how many in total
const found = {}, tried = new Set();
const ofGame = g => found[g.id] ??= missed(g.moves, db.reviews[g.id], g.side).map(m => ({ ...m, id: g.id + '#' + m.ply, g }));
const every = () => db.games.filter(reviewed).flatMap(ofGame);
const left = () => { const done = new Set(kept().done); return every().filter(m => !done.has(m.id)); };
const redraw = () => { if (here().name === 'mistakes') show(); };

function next() {
  let l = left(); if (!l.length && !busy && every().length) { save('missed', { ...kept(), done: [] }); l = every(); } // all solved: start again
  if (l.length > 1) l = l.filter(m => m.id !== P?.id);
  const m = l[Math.floor(Math.random() * Math.min(l.length, 8))]; board.forget(); // from your latest games
  P = m ? { id: m.id, g: m.g, moves: m.g.moves.slice(0, m.ply), ply: m.ply, start: m.ply, side: m.g.side, best: m.best, was: m.san, said: '', hint: 0, clean: true } : null;
  if (P && here().name === 'mistakes') board.orient(P.side === 'b');
  redraw();
}
async function search() {
  let vain = 0;
  while (!busy && !failed && here().name === 'mistakes' && left().length < ENOUGH && vain < IN_VAIN) {
    const g = db.games.find(g => !reviewed(g) && !tried.has(g.id) && g.moves.length > 9); if (!g) break;
    const q = busy = { g, n: 0, stop: new AbortController() }, evals = []; redraw();
    let ok = false; try { ok = await goThrough(g.moves, evals, q.stop.signal, n => { q.n = n; const b = $('#prog'); if (b) b.value = n; }); } catch { failed = true; }
    if (busy === q) busy = null; if (!ok) break;
    tried.add(g.id); keepReview(g, evals); vain = ofGame(g).length ? 0 : vain + 1; if (!P) next(); else if (!P.done) redraw();
  }
  if (!P && here().name === 'mistakes') next();
}
const mine = live => !!P && live && !P.done;
function answer(m) {
  if (m.san !== P.best && !m.san.endsWith('#')) { P.clean = false; P.said = m.san; show(); return board.bad(m.to); }
  P.moves.push(m.san); P.ply = P.moves.length; P.done = true; P.said = ''; play('solved'); board.celebrate(m.to);
  if (P.clean) { const k = kept(); save('missed', { done: [...new Set([...k.done, P.id])].slice(-1000), n: k.n + 1 }); }
  show(); search();
}
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const wanted = () => { const g = at(P, P.start), m = g.move(P.best); return { from: m.from, piece: NAMES[m.piece] }; };
const steps = () => ({ left: P.ply > Math.max(0, P.start - 4) ? '' : 'off', right: P.ply < P.moves.length ? '' : 'off' });
const waiting = () => {
  if (busy) return `<div class="stack"><p>looking for moves you missed</p><progress id="prog" max="${busy.g.moves.length + 1}" value="${busy.n}"></progress><p class="soft">game against ${esc(busy.g.opp)}</p></div>`;
  if (!db.games.length) return '<div class="stack"><p>these puzzles come from your own games, so import those first.</p><button class="go" data-go="#games">go to games</button></div>';
  return `<div class="stack"><p>${failed ? 'the engine couldn\'t start in this browser.' : 'no missed moves found in your latest games.'}</p></div>`;
};

addPage('mistakes', {
  tab: 'puzzles', cur: () => P || EMPTY, side: () => P?.side || 'w', move: answer, mine: (g, live) => mine(live),
  arrows: (g, live) => mine(live) && P.hint === 2 ? [arrowOf(g.fen(), P.best)] : [],
  tip: (g, live) => mine(live) && P.hint === 1 ? wanted().from : null,
  badge: () => P?.done && P.ply === P.moves.length ? { sq: at(P).history({ verbose: true }).at(-1).to, cls: 'sign best solved', html: CHECK } : null,
  enter(from) { if (P && !db.games.includes(P.g)) P = null; if (!P || P.done && from !== 'study') next(); search(); },
  leave() { busy?.stop.abort(); busy = null; $('#play').hidden = false; },
  above() { // two lines, always, so that the board stays where it is
    if (!P) return '';
    const [text, cls] = P.done ? ['solved', 'good'] : P.said ? [`not ${P.said}, try again`, 'err'] : P.hint ? [P.hint === 2 ? `play ${P.best}` : `move the ${wanted().piece}`, ''] : ['what did you miss?', ''];
    const below = P.done ? `you played ${P.was} against ${esc(P.g.opp)}` : P.said === P.was ? 'that\'s what you played in the game' : `${P.side === 'w' ? 'white' : 'black'} to move`;
    return `<div><p class="say ${cls}" aria-live="polite">${text}</p><p class="soft">${below}</p></div><div class="rating"><p class="streak"><span class="score" role="img" aria-label="${kept().n} solved" title="solved">${icon('check')}${kept().n}</span></p><p><small>left</small><b>${left().length}</b></p></div>`;
  },
  under: () => !P ? '' : P.done ? toolbar({ analyze: '', ...steps() }, 'next') : toolbar({ hint: P.hint === 2 ? 'off' : '', ...steps() }),
  panel: () => `${P ? '' : waiting()}${puzzleModes('mistakes')}`,
  after() { $('#play').hidden = !P; },
  key(e) { if (e.key === 'Enter' && !e.repeat && !e.target.closest('button,a')) this.do.next(); else if (e.key === 'a') this.do.analyze(); else if (e.key === 'h') this.do.hint(); },
  do: {
    next() { if (!P || P.done) { next(); search(); } }, analyze() { if (P?.done) openAnalysis(LONDON, P.moves, P.ply, '#mistakes'); },
    hint() { if (P && !P.done && P.hint < 2) { P.ply = P.moves.length; if (++P.hint === 2) P.clean = false; P.said = ''; show(); } },
  },
});
