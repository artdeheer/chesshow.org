// Flashplay: you find the moves, the site plays the other side.
import { key, judge, pick } from './core.js';
import * as engine from './engine.js';
import { esc, rep, sel, isIn, prog, saveProg } from './state.js';
import { addPage, here, go, show, draw, at, board, arrowOf } from './ui.js';
import { openAnalysis, openLines } from './studies.js';

// { st, line, moves, ply, book, ... }: book is true as long as the position is in the line,
// wrong holds the half-moves you got wrong, wait is true while the other side is to move.
let Q = null;
export const reset = () => { clearTimeout(Q?.timer); Q = null; };
export const start = id => { reset(); go('#play-' + id); };
const card = (san, fen, st = Q.st) => st.checked ? key(fen) : key(fen) + '|' + san;
export function deal(st, line, from) {
  engine.stop(); clearTimeout(Q?.timer);
  const now = Date.now(), last = Q?.st === st ? Q.line?.done : null;
  let pool = st.lines.filter(l => isIn(st, l)); if (sel(st).weak) pool = prog.shaky(pool);
  const l = line || pick(prog, pool, last, now);
  if (!l) { Q = { st, line: null, moves: [], ply: 0 }; return go('#play-' + st.id); }
  // Start at the first position that needs work instead of replaying the whole opening every time.
  let i = from ?? l.cards.findIndex(k => prog.learned(l) ? prog.due(k, now) : !prog.card(k)); if (i < 0) i = 0;
  if (sel(st).weak && from == null) { const w = l.cards.findIndex(k => { const c = prog.card(k); return c && c.miss && c.box < 3; }); if (w >= 0) i = w; }
  const start = l.cards.length ? i * 2 + (st.side === 'w' ? 0 : 1) : l.m.length;
  Q = { st, line: l, moves: l.m.slice(0, start), ply: Math.min(start, l.m.length), book: l.cards.length > 0, wrong: new Set(), tries: 0, wait: false, over: false, said: '', note: '', best: null };
  if (!Q.book) resume();
  go('#play-' + st.id);
}
const push = san => { Q.moves.push(san); Q.ply = Q.moves.length; };
function later(f, ms) { const q = Q; q.wait = true; q.timer = setTimeout(() => { if (Q === q) { q.wait = false; f(); } }, ms); }
function endBook() { prog.finish(Q.line, Date.now()); saveProg(); Q.book = false; }
function answer(m) {
  if (!Q || Q.wait) return; if (!Q.book) return answerFree(m);
  const fen = at(Q).fen(), want = Q.line.m[Q.ply], k = card(want, fen), now = Date.now(), shown = !prog.card(k) || Q.hint === Q.ply, p = Q.st.checked && rep.pos[key(fen)];
  if (m.san === want) {
    if (!prog.card(k)) prog.see(k, now); else if (!Q.tries && !shown) prog.answer(k, true, now);
    saveProg(); Q.tries = 0; Q.said = ''; Q.note = p ? p.n : ''; push(m.san);
    if (Q.ply >= Q.line.m.length) { endBook(); if (at(Q).isGameOver()) Q.over = true; else later(computer, 900); } else later(bookReply, 400);
    return show();
  }
  const other = !p && Q.st.moves[key(fen)]?.[m.san];
  if (other || (p && judge(p, m.san) === 'also')) { Q.said = other ? `${m.san} belongs to ${other}. This one is ${Q.line.t}.` : `${m.san} is fine too, but this line has another move.`; return show(); }
  Q.tries++; Q.wrong.add(Q.ply); Q.said = shown || Q.tries > 1 ? 'Follow the arrow.' : `Not ${m.san}. Try again.`;
  if (!shown && Q.tries === 1) { prog.answer(k, false, now); saveProg(); }
  if (Q.tries > 1) Q.hint = Q.ply;
  show(); board.bad(m.to);
}
async function bookReply() {
  const q = Q, book = q.line.m[q.ply];
  if (sel(q.st).any && q.ply > 1 && Math.random() < .3) { // leave the line with a different but sensible move
    q.wait = true;
    try {
      const n = q.moves.length, t = await engine.analyse(at(q).fen(), { ms: 600, lines: 5 }), sign = q.st.side === 'w' ? -1 : 1;
      if (Q !== q || q.moves.length !== n || q.left) return;
      const ok = (t || []).filter(x => x[1][0] !== book && (t[0][0] - x[0]) * sign <= 90); q.wait = false;
      if (ok.length) { push(ok[Math.floor(Math.random() * ok.length)][1][0]); q.book = false; q.note = 'That\'s not in your lines. Find your own answer.'; at(q).isGameOver() ? q.over = true : think(); return show(); }
    } catch { q.wait = false; }
  }
  push(book); if (q.ply >= q.line.m.length) { endBook(); at(q).isGameOver() ? q.over = true : think(); } show();
}
// After the line, Stockfish plays on until you go to the next position.
const cap = v => Math.max(-1500, Math.min(1500, v));
const lost = () => { if (Q) { Q.wait = false; Q.over = true; Q.said = 'Stockfish couldn\'t start in this browser, so this position ends here.'; show(); } };
async function computer(known) {
  const q = Q, n = q.moves.length; q.wait = true; show();
  try {
    const r = known || (await engine.analyse(at(q).fen(), { ms: 700, lines: 1 }))?.[0]; if (Q !== q || q.moves.length !== n || !r) return;
    push(r[1][0]); q.wait = false; at(q).isGameOver() ? q.over = true : think(); show();
  } catch { lost(); }
}
function think() { const q = Q, n = q.moves.length; q.best = null; q.pre = engine.analyse(at(q).fen(), { ms: 900, lines: 1 }).then(r => { if (r && Q === q && q.moves.length === n) { q.best = r[0]; if (q.hint === n && here().name === 'play') draw(); } return r?.[0]; }); q.pre.catch(lost); }
async function answerFree(m) {
  const q = Q, n = q.moves.length; q.wait = true; q.note = q.said = ''; q.can = null; push(m.san); show();
  try {
    const before = q.best || await q.pre; if (Q !== q || q.moves.length !== n + 1) return; const g = at(q);
    if (g.isGameOver()) { q.over = true; q.wait = false; q.note = g.isCheckmate() ? 'Checkmate. Well played.' : 'Draw.'; return show(); }
    const r = (await engine.analyse(g.fen(), { ms: 700, lines: 1 }))?.[0]; if (!r || Q !== q || q.moves.length !== n + 1) return;
    const loss = before && before[1][0] !== m.san ? (cap(before[0]) - cap(r[0])) / 100 * (q.st.side === 'w' ? 1 : -1) : 0;
    if (loss >= .8) { q.wrong.add(n); q.said = `${m.san} costs you about ${loss.toFixed(1)} pawns. Better was ${before[1][0]}.`; q.can = n; }
    else q.note = loss >= .35 ? `Playable. ${before[1][0]} was a bit better.` : 'Good move.';
    computer(r);
  } catch { lost(); }
}
function resume() { // after the analysis board, or when a card starts outside a line
  Q.ply = Q.moves.length; if (Q.over || !Q.line) return; const mine = at(Q).turn() === Q.st.side;
  if (mine) { if (!Q.book) think(); } else if (Q.book) later(bookReply, 400); else computer();
}
function playPanel() {
  if (!Q.line) return `<p>${sel(Q.st).weak ? 'No lines you get wrong right now.' : 'No lines are ticked for this study.'}</p><button data-do="lines">choose lines</button>`;
  const mine = !Q.over && !Q.wait && at(Q, Q.moves.length).turn() === Q.st.side, fen = mine && Q.book ? at(Q, Q.moves.length).fen() : '';
  const fresh = fen && !prog.card(card(Q.line.m[Q.moves.length], fen));
  const text = Q.said || Q.note || (Q.over ? 'End of this position.' : fresh ? 'New move. Follow the arrow.' : mine ? 'Your move.' : '');
  return `<div class="words" aria-label="moves so far">${Q.moves.map((m, i) => `<span class="${Q.wrong.has(i) ? 'x' : (i % 2 === 0) === (Q.st.side === 'w') ? 'w' : ''}">${esc(m)}</span>`).join('')}${Q.over ? '' : '<span class="caret" aria-hidden="true"></span>'}</div>
  <p class="say ${Q.said ? 'err' : Q.note ? '' : 'soft'}" aria-live="polite">${esc(text)}</p>
  <div class="row mid"><button class="go" data-do="next" title="enter">next position</button><button data-do="analyze" title="a">analyze</button>${Q.can != null && mine ? '<button data-do="takeback">take back</button>' : mine ? '<button class="bare" data-do="hint" title="h">hint</button>' : ''}</div>`;
}

addPage('play', {
  tab: 'studies', path: true, quietSteps: true, cur: () => Q, side: st => st.side,
  open(st) { if (Q?.st.id !== st.id) { deal(st); return true; } },
  top: st => `<div class="nav"><button class="bare" data-do="lines">‹ ${esc(st.t)}</button><span class="soft">${Q.line ? esc(Q.line.t) : ''}</span></div>`,
  panel: playPanel, move: answer,
  mine: (g, live) => live && !Q.wait && !Q.over && !!Q.line && g.turn() === Q.st.side,
  arrows(g, live) {
    if (!this.mine(g, live)) return []; const fen = g.fen(), s = Q.line.m[Q.ply];
    if (Q.book) return !prog.card(card(s, fen)) || Q.hint === Q.ply ? [arrowOf(fen, s)] : [];
    return Q.hint === Q.ply && Q.best ? [arrowOf(fen, Q.best[1][0])] : [];
  },
  leave() { if (Q) { clearTimeout(Q.timer); Q.wait = false; Q.left = true; } engine.stop(); },
  enter() { if (Q?.left && Q.st.id === here().id) { Q.left = false; resume(); } },
  key(e) {
    if (e.key === 'Enter' && !e.repeat && !e.target.closest('button,a')) this.do.next();
    else if (e.key === 'a') this.do.analyze(); else if (e.key === 'h') this.do.hint();
  },
  do: {
    next() { deal(Q.st); },
    analyze() { if (Q?.line) openAnalysis(Q.st.id, Q.moves, Q.ply, '#play-' + Q.st.id); },
    lines() { openLines(Q.st.id); },
    hint() {
      if (!Q?.line || Q.wait || Q.over || at(Q, Q.moves.length).turn() !== Q.st.side) return; Q.ply = Q.moves.length;
      if (Q.book) { const k = card(Q.line.m[Q.ply], at(Q).fen()); if (prog.card(k) && !Q.tries) { prog.answer(k, false, Date.now()); saveProg(); } Q.tries = Math.max(1, Q.tries); Q.wrong.add(Q.ply); }
      Q.hint = Q.ply; show();
    },
    takeback() { engine.stop(); Q.moves = Q.moves.slice(0, Q.can); Q.ply = Q.moves.length; Q.wait = Q.over = false; Q.said = Q.note = ''; Q.can = null; think(); show(); },
  },
});
