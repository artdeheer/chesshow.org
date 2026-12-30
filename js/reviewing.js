// Letting Stockfish go through a whole game, for the game review and for the puzzles from your own mistakes.
import { Chess } from './core.js';
import * as engine from './engine.js';
import { db, save } from './state.js';

export const reviewed = g => db.reviews[g.id]?.length > g.moves.length;
export function keepReview(g, evals) { db.reviews[g.id] = evals; for (const k of Object.keys(db.reviews).slice(0, -150)) delete db.reviews[k]; save('reviews', db.reviews); }
// One short search per position, on a few engines at once. evals is filled in order, so what you stop halfway goes on where it was;
// see review() in core.js for what's in it. progress(n) gets how many positions are done. True when it's complete.
export async function goThrough(moves, evals, signal, progress) {
  const g = new Chess(), fens = [g.fen()], ready = {}; moves.forEach(m => { g.move(m); fens.push(g.fen()); });
  if (g.isGameOver()) ready[fens.length - 1] = [g.isCheckmate() ? (g.turn() === 'w' ? -10000 : 10000) : 0, null];
  const first = evals.length, todo = fens.slice(first, ready[fens.length - 1] ? -1 : undefined);
  const count = () => { while (ready[evals.length]) evals.push(ready[evals.length]); progress(first + Object.keys(ready).length); };
  await engine.all(todo, { ms: 300, lines: 2, depth: 18, signal, found(i, t) { ready[first + i] = [t[0][0], t[0][1][0], t[1]?.[0] ?? null]; count(); } });
  if (signal.aborted) return false; count(); return true;
}
