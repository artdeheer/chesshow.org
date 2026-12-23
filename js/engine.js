// Stockfish in a web worker. One search at a time; a newer request cancels the older one.
import { Chess } from './core.js';
let w, job = 0, busy = null;

export const stop = () => { job++; w?.postMessage('stop'); };

// Resolves to [[centipawns from White's side, moves], ...], best first, or null if another search took over.
export async function analyse(fen, { ms = 2500, lines = 3, show = () => {} } = {}) {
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
  w.postMessage('setoption name MultiPV value ' + lines); w.postMessage('position fen ' + fen); w.postMessage('go movetime ' + ms);
  await busy;
  return id === job ? Object.values(best) : null;
}
