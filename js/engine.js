// Stockfish in web workers. For what's on the board there's one, with one search at a time: a newer request cancels the older one.
// A whole game is divided over a few of them, see all().
import { Chess } from './core.js';

function make() {
  let w, job = 0, busy = null;
  const stop = () => { job++; w?.postMessage('stop'); };
  // Resolves to [[centipawns from White's side, moves], ...], best first, or null if another search took over.
  async function analyse(fen, { ms = 2500, lines = 3, depth = 0, show = () => {} } = {}) {
    if (!w) { w = new Worker('vendor/stockfish/stockfish-19-lite-single.js'); w.postMessage('uci'); }
    const id = ++job;
    w.postMessage('stop'); while (busy) await busy;
    if (id !== job) return null;
    const best = {}, sign = fen.split(' ')[1] === 'w' ? 1 : -1;
    busy = new Promise((done, fail) => {
      w.onerror = () => { w = null; busy = null; fail(new Error('engine')); };
      w.onmessage = e => {
        const l = String(e.data), m = l.match(/multipv (\d+) score (cp|mate) (-?\d+)(?!.*bound).* pv (.+)/);
        if (m) {
          const v = m[2] === 'cp' ? +m[3] : (m[3] > 0 ? 1 : -1) * (10000 - Math.abs(m[3]));
          const g = new Chess(fen), sans = [];
          for (const u of m[4].split(' ').slice(0, 7)) { try { sans.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } }
          best[m[1]] = [v * sign, sans];
          if (id === job) show(Object.values(best));
        }
        if (l.startsWith('bestmove')) { busy = null; done(); }
      };
    });
    w.postMessage('setoption name MultiPV value ' + lines); w.postMessage('position fen ' + fen); w.postMessage(`go ${depth ? `depth ${depth} ` : ''}movetime ${ms}`);
    await busy;
    return id === job ? Object.values(best) : null;
  }
  return { analyse, stop, quit() { job++; w?.terminate(); w = null; } };
}
export const { analyse, stop } = make();

// Many positions, on two to four engines at once, depending on the device. found(i, result) comes in any order.
// Stops when signal is aborted; fails only if no engine works.
export async function all(fens, { ms, lines, depth, found, signal }) {
  const todo = fens.map((f, i) => i), n = Math.min(todo.length, 4, Math.max(2, (navigator.hardwareConcurrency || 2) - 1)); let broken = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    const e = make(), quit = () => { e.stop(); e.quit(); }; signal.addEventListener('abort', quit);
    while (todo.length && !signal.aborted) {
      const i = todo.shift(), t = await Promise.race([e.analyse(fens[i], { ms, lines, depth }).catch(() => 'broken'), new Promise(r => signal.addEventListener('abort', () => r(null), { once: true }))]);
      if (t === 'broken') { todo.unshift(i); broken++; break; }
      if (t && !signal.aborted) found(i, t);
    }
    signal.removeEventListener('abort', quit); e.quit();
  }));
  if (todo.length && !signal.aborted) throw new Error('engine');
}
