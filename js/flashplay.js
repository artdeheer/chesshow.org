// Reply (called flashplay in the code): you find the moves, the site plays the other side.
import { key, judge, pick, startAt } from './core.js';
import * as engine from './engine.js';
import { esc, sel, prog, saveProg } from './state.js';
import { addPage, here, go, show, draw, at, board, arrowOf, toolbar, keepSide } from './ui.js';
import { chooseLine, favouriteClicked, head, linesHtml, marksAt, noteAfter, studyButton, openAnalysis, openLines, setColour, setOption, showLikes, toggled } from './studies.js';

// { st, line, moves, ply, book, ... }: book is true as long as the position is in the line,
// wrong holds the half-moves you got wrong, free the ones you played after the line and can take back, wait is true while the other side is to move.
let Q = null;
export const reset = () => { clearTimeout(Q?.timer); Q = null; };
export const resumeOrStart = id => { if (Q && !Q.line) reset(); go('#play-' + id); }; // the card you were on, otherwise a new one
const card = (san, fen, st = Q.st) => st.checked ? key(fen) : key(fen) + '|' + san;
function deal(st, from) { // from: where in the line to start, otherwise at the first position that needs work
  engine.stop(); clearTimeout(Q?.timer); board.forget();
  const now = Date.now(), last = Q?.st === st ? Q : null, { lines, weak } = sel(st);
  const l = pick(prog, weak ? prog.shaky(lines) : lines, last?.line?.done, now);
  if (!l) { Q = { st, line: null, moves: [], ply: 0 }; return go('#play-' + st.id); }
  const i = from ?? startAt(prog, l, now, { weak, last: last?.line === l ? last.i : null });
  const start = l.cards.length ? i * 2 + (st.side === 'w' ? 0 : 1) : l.m.length;
  Q = { st, line: l, i, moves: l.m.slice(0, start), ply: Math.min(start, l.m.length), book: l.cards.length > 0, wrong: new Set(), free: [], tries: 0, wait: false, over: false, said: '', note: '', best: null };
  if (!Q.book) resume();
  go('#play-' + st.id);
}
const push = san => { Q.moves.push(san); Q.ply = Q.moves.length; };
function later(f, ms) { const q = Q; q.wait = true; q.timer = setTimeout(() => { if (Q === q) { q.wait = false; f(); } }, ms); }
function endBook() { prog.finish(Q.line, Date.now()); saveProg(); Q.book = false; }
function answer(m) {
  if (!Q || Q.wait) return; if (!Q.book) return answerFree(m);
  const fen = at(Q).fen(), want = Q.line.m[Q.ply], k = card(want, fen), now = Date.now(), p = Q.st.rep?.pos[key(fen)];
  if (m.san === want) {
    if (!Q.tries) prog.answer(k, true, now); // after a mistake or a hint it's already counted as wrong
    prog.reply(Q.st.id, Q.line.id, !Q.tries); saveProg(); Q.tries = 0; Q.said = ''; push(m.san); Q.note = noteAfter(Q.st, Q.moves, Q.ply);
    if (Q.ply >= Q.line.m.length) { endBook(); if (at(Q).isGameOver()) Q.over = true; else later(computer, 700); } else later(bookReply, 220);
    return show();
  }
  const other = !p && Q.st.moves[key(fen)]?.[m.san];
  if (other || (p && judge(p, m.san, Q.st.side) === 'also')) { Q.said = other ? `${m.san} belongs to ${other}. This one is ${Q.line.t}.` : `${m.san} is fine too, but this line has another move.`; return show(); }
  Q.tries++; Q.wrong.add(Q.ply); Q.said = `Not ${m.san}. The move is ${want}.`; Q.hint = Q.ply;
  if (Q.tries === 1) { prog.answer(k, false, now); saveProg(); }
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
  const q = Q, n = q.moves.length; q.wait = true; q.note = q.said = ''; q.free.push(n); push(m.san); show();
  try {
    const before = q.best || await q.pre; if (Q !== q || q.moves.length !== n + 1) return; const g = at(q);
    if (g.isGameOver()) { q.over = true; q.wait = false; q.note = g.isCheckmate() ? 'Checkmate. Well played.' : 'Draw.'; return show(); }
    const r = (await engine.analyse(g.fen(), { ms: 700, lines: 1 }))?.[0]; if (!r || Q !== q || q.moves.length !== n + 1) return;
    const loss = before && before[1][0] !== m.san ? (cap(before[0]) - cap(r[0])) / 100 * (q.st.side === 'w' ? 1 : -1) : 0;
    if (loss >= .8) { q.wrong.add(n); q.said = `${m.san} costs you about ${loss.toFixed(1)} pawns. Better was ${before[1][0]}.`; }
    else q.note = loss >= .35 ? `Playable. ${before[1][0]} was a bit better.` : 'Good move.';
    computer(r);
  } catch { lost(); }
}
function resume() { // after the analysis board, or when a card starts outside a line
  Q.ply = Q.moves.length; if (Q.over || !Q.line) return; const mine = at(Q).turn() === Q.st.side;
  if (mine) { if (!Q.book) think(); } else if (Q.book) later(bookReply, 400); else computer();
}
function playPanel() {
  const top = head(Q.st, 'play'); if (!Q.line) return `${top}<div id="card"><p>No lines you get wrong right now.</p></div><div id="view">${linesHtml(Q.st)}</div>`;
  const mine = !Q.over && !Q.wait && at(Q, Q.moves.length).turn() === Q.st.side;
  const text = Q.said || Q.note || (Q.over ? 'End of this position.' : mine ? 'Your move.' : '');
  return `${top}<div id="card"><p class="soft">${esc(Q.line.t)}</p><div class="words" aria-label="moves so far">${Q.moves.map((m, i) => `<span class="${Q.wrong.has(i) ? 'x' : (i % 2 === 0) === (Q.st.side === 'w') ? 'w' : ''}">${esc(m)}</span>`).join('')}${Q.over ? '' : '<span class="caret" aria-hidden="true"></span>'}</div>
  <p class="say ${Q.said ? 'err' : Q.note ? '' : 'soft'}" aria-live="polite">${esc(text)}</p></div><div id="view">${linesHtml(Q.st)}</div>`;
}
function tools() {
  const mine = Q.line && !Q.over && !Q.wait && at(Q, Q.moves.length).turn() === Q.st.side;
  return toolbar({ hint: mine ? '' : Q.over || !Q.line ? 'off' : 'wait', takeback: !Q.free?.length ? 'off' : Q.wait ? 'wait' : '' }, 'next');
}

addPage('play', {
  tab: 'studies', path: true, quietSteps: true, cur: () => Q, side: st => st.side,
  marks: g => Q?.line ? marksAt(Q.st, g) : [],
  open(st) { if (!st.lines.length) { go('#edit-' + st.id); return true; } if (Q?.st !== st) { deal(st); return true; } },
  under: tools, panel: playPanel, move: answer, toggle: toggled,
  click(d, st) {
    if (d.fav) return favouriteClicked(d);
    if (studyButton(d)) return;
    if (d.line) { chooseLine(st, d.line); reset(); deal(st, d.line === '*' ? undefined : 0); } // a line you choose starts at its beginning
    else if (d.side) { setColour(st, d.side); reset(); deal(st); }
  },
  change(e, st) { if (e.dataset.opt) { setOption(st, e); if (!Q?.line) deal(st); else show(); } },
  soon: (g, live) => live && Q.wait && !Q.over && Q.line ? Q.st.side : null,
  mine: (g, live) => live && !Q.wait && !Q.over && !!Q.line && g.turn() === Q.st.side,
  arrows(g, live) {
    if (!this.mine(g, live)) return []; const fen = g.fen(), s = Q.line.m[Q.ply];
    if (Q.hint !== Q.ply) return []; // only after a wrong move or a hint
    return Q.book ? [arrowOf(fen, s)] : Q.best ? [arrowOf(fen, Q.best[1][0])] : [];
  },
  leave() { if (Q) { clearTimeout(Q.timer); Q.wait = false; Q.left = true; } engine.stop(); },
  enter() { showLikes(); if (Q?.left && Q.st.id === here().id) { Q.left = false; resume(); } },
  key(e) {
    if (e.key === 'Enter' && !e.repeat && !e.target.closest('button,a')) this.do.next();
    else if (e.key === 'a') this.do.analyze(); else if (e.key === 'h') this.do.hint();
  },
  do: {
    next() { deal(Q.st); },
    play() {}, analyze() { if (Q?.line) openAnalysis(Q.st.id, Q.moves, Q.ply); else this.lines(); },
    lines() { keepSide(); openLines(Q.st.id); },
    hint() {
      if (!Q?.line || Q.wait || Q.over || at(Q, Q.moves.length).turn() !== Q.st.side) return; Q.ply = Q.moves.length;
      if (Q.book) { const k = card(Q.line.m[Q.ply], at(Q).fen()); if (!Q.tries) { prog.answer(k, false, Date.now()); saveProg(); } Q.tries = Math.max(1, Q.tries); Q.wrong.add(Q.ply); }
      Q.hint = Q.ply; show();
    },
    takeback() { if (!Q?.free?.length || Q.wait) return; engine.stop(); Q.moves = Q.moves.slice(0, Q.free.pop()); Q.ply = Q.moves.length; Q.wait = Q.over = false; Q.said = Q.note = ''; think(); show(); },
  },
});
