import { Board } from './board.js';
import { Chess, Repertoire, Progress, key, judge, analyse, pick, openingStudy, setSide, review, winPct, slug, numbered, evalText } from './core.js';
import * as remote from './remote.js';
import * as engine from './engine.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
const json = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };
const { read, save } = remote.store;
const top = $('#top'), under = $('#under'), panel = $('#panel');

/* ---------- data ---------- */
const [london, extra, names] = await Promise.all(['data/repertoire.json', 'data/replies.json', 'data/openings.json'].map(json));
extra.lines.forEach(l => { l.cut = 2 * parseInt(l.t) - 1; }); // where the line leaves the main one
const rep = new Repertoire({ ch: [...london.ch, { t: 'Smaller lines', lines: extra.lines }], pos: { ...extra.pos, ...london.pos } });
const studies = [{ id: 'london-system', t: 'London System', side: 'w', stem: ['d4', 'd5', 'Bf4'], checked: true, lines: rep.lines, n: 1e9 },
  ...names.filter(f => !f.t.startsWith('London System')).map(f => ({ id: slug(f.t), t: f.t, f, n: f.v.length }))].sort((a, b) => b.n - a.n);
const byId = Object.fromEntries(studies.map(s => [s.id, s]));
const cfg = { user: '', liUser: '', rating: 1500, months: 3, theme: 'dark', ...read('settings') };
cfg.sel ??= {}; cfg.side ??= {};
function study(id) { // the full study is built the first time you open it
  const s = byId[id]; if (!s) return null;
  if (!s.lines) { Object.assign(s, openingStudy(s.f)); setSide(s, cfg.side[id] || s.side); }
  return s;
}
const sel = st => cfg.sel[st.id] ??= { off: [], on: [], any: false, weak: false };
const isIn = (st, l) => l.small ? sel(st).on.includes(l.id) : !sel(st).off.includes(l.id);
const prog = new Progress(read('progress') || {});
let games = (read('games') || []).filter(g => g.side), reviews = read('reviews') || {}, report = null, message = '', confirmReset = false;
const saveProg = () => save('progress', prog.s), saveCfg = () => save('settings', cfg);
const refresh = () => { report = games.length ? analyse(rep, games) : null; };
refresh();
message = await remote.finishLogin().catch(e => 'Lichess login failed: ' + e.message) || '';
if (remote.auth() && !cfg.liUser) { cfg.liUser = remote.auth().name; saveCfg(); }

/* ---------- state ---------- */
let A = null;  // analysis: { id, moves, ply, line, back }
let Q = null;  // flashplay: { st, line, moves, ply, book, ... }
let R = null;  // game review: { g, moves, ply, evals, r }
let find = '', shownGames = 10, count = 0;
const parts = () => { const h = location.hash.slice(1), m = h.match(/^(study|play)-(.+)$/); return m && byId[m[2]] ? { v: m[1], id: m[2] } : { v: h === 'review' && R ? 'review' : ['games', 'settings'].includes(h) ? h : 'studies' }; };
const view = () => parts().v, cur = () => ({ study: A, play: Q, review: R }[view()]);
const go = h => { location.hash === h ? show() : location.hash = h; };
const at = (c, p = c.ply) => { const g = new Chess(); c.moves.slice(0, p).forEach(m => g.move(m)); return g; };
const arrowOf = (fen, san, color) => { const m = new Chess(fen).move(san); return { from: m.from, to: m.to, color }; };
const board = new Board($('#board'), m => ({ study: freeMove, play: answer, review: leaveGame }[view()])(m));

function draw() {
  const c = cur(); if (!c) return; const v = view(), g = at(c), fen = g.fen(), h = g.history({ verbose: true }), live = c.ply === c.moves.length;
  const mine = v === 'play' && live && !c.wait && !c.over && g.turn() === c.st.side; let arrows = [];
  if (mine && c.book) { const s = c.line.m[c.ply]; if (!prog.card(card(s, fen)) || c.hint === c.ply) arrows = [arrowOf(fen, s)]; }
  else if (mine && c.hint === c.ply && c.best) arrows = [arrowOf(fen, c.best[1][0])];
  if (v === 'review' && c.r && c.ply) { const m = c.r.moves[c.ply - 1]; if (m.loss >= 5) arrows = [arrowOf(at(c, c.ply - 1).fen(), m.best)]; }
  board.set(g, { last: h.at(-1), movable: v !== 'play' || mine, arrows });
}
function setEval(cp) {
  const e = $('#eval'), p = winPct(cp); e.classList.toggle('flip', board.flipped); $('i', e).style.height = p + '%';
  const t = Math.abs(cp) < 30 ? 'about equal' : `${cp > 0 ? 'White' : 'Black'} is ahead, ${evalText(cp)}`; e.setAttribute('aria-label', t); e.title = t;
}
const navRow = () => `<div class="nav"><p id="cp"></p><div><button data-step="-99" aria-label="first move">«</button><button data-step="-1" aria-label="previous move">‹</button><button data-step="1" aria-label="next move">›</button><button data-step="99" aria-label="last move">»</button><button data-do="flip" aria-label="turn the board" title="turn the board">⇅</button></div></div>`;
const moveList = (c, cls = () => '') => `<div class="moves">${c.moves.map((m, i) => `${i % 2 ? '' : `<span>${i / 2 + 1}.</span>`}<button class="${cls(i)}" data-ply="${i + 1}"${i + 1 === c.ply ? ' aria-current="step"' : ''}>${esc(m)}</button>`).join('')}</div>`;

/* ---------- studies ---------- */
const learned = s => { const k = Object.keys(prog.s.done); return s.checked ? s.lines.filter(l => prog.learned(l)).length : k.filter(x => x.startsWith(s.id + '/')).length; };
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function found() {
  const q = plain(find.trim()), hit = studies.filter(s => !q || plain(s.t).includes(q) || s.f?.v.some(v => plain(v[1]).includes(q) || v[0].toLowerCase() === q));
  const order = q ? hit : [...hit].sort((a, b) => !!learned(b) - !!learned(a));
  return order.length ? `<ul>${order.map(s => { const n = learned(s); return `<li><button class="item" data-go="#study-${s.id}">${esc(s.t)}<span>${n ? many(n, 'line') + ' learned' : ''}</span></button></li>`; }).join('')}</ul>` : '<p class="soft">Nothing found.</p>';
}
const studiesView = () => `<input id="find" type="search" autocomplete="off" aria-label="search studies" value="${esc(find)}" placeholder="search studies"><div id="found">${found()}</div>`;

/* ---------- one study: lines and analysis ---------- */
function openLine(st, l) { A = { id: st.id, moves: [...l.m], ply: l.m.length, line: l.id }; }
function freeMove(m) { A.moves = [...A.moves.slice(0, A.ply), m.san]; A.ply = A.moves.length; if (!A.back) A.line = null; show(); }
const backTo = () => A?.back ? `<button class="bare" data-do="back">‹ back to ${A.back.startsWith('#play') ? 'flashplay' : A.back === '#review' ? 'the game' : 'games'}</button>` : '';
function studyPanel(st) {
  const s = sel(st), small = st.lines.filter(l => l.small), main = st.lines.filter(l => !l.small), on = small.filter(l => isIn(st, l)).length;
  const row = l => `<li><button class="item" data-line="${l.id}"${A.line === l.id ? ' aria-current="true"' : ''}>${esc(l.t)}${l.small && st.checked ? `<span>after ${esc(numbered(l.m.slice(Math.max(0, l.cut - 1), l.cut), Math.max(0, l.cut - 1)))}</span>` : ''}</button><input type="checkbox" id="in-${l.id}" data-in="${l.id}" aria-label="use ${esc(l.t)} in flashplay"${isIn(st, l) ? ' checked' : ''}></li>`;
  return `<div class="stack"><h2>${esc(st.t)}</h2><div class="row"><button class="go" data-do="play">flashplay</button>${st.checked ? '' : `<div class="pick" role="group" aria-label="your colour">${[['w', 'white'], ['b', 'black']].map(([v, t]) => `<button data-side="${v}" aria-pressed="${st.side === v}">${t}</button>`).join('')}</div>`}</div></div>
  <div><h3>lines <span class="soft">(ticked ones are in flashplay)</span></h3><ul>${main.map(row).join('')}</ul></div>
  <div>${small.length ? `<details id="small"${openSmall ? ' open' : ''}><summary>smaller lines (${on} of ${small.length} added)</summary><label class="check"><input type="checkbox" id="allsmall"${on === small.length ? ' checked' : ''}>add all smaller lines</label><ul>${small.map(row).join('')}</ul></details>` : ''}
  <label class="check"><input type="checkbox" id="any"${s.any ? ' checked' : ''}>also play other sensible replies</label>
  <label class="check"><input type="checkbox" id="weak"${s.weak ? ' checked' : ''}>only lines I get wrong</label></div>`;
}
let openSmall = false, openMore = false;
function studyUnder() {
  const g = at(A), k = key(g.fen()), p = byId[A.id].checked && rep.pos[k], prev = A.ply % 2 ? rep.pos[key(at(A, A.ply - 1).fen())] : null, note = byId[A.id].checked && prev && prev.m === A.moves[A.ply - 1] ? prev.n : '';
  return `${navRow()}${A.moves.length ? moveList(A) : ''}${note ? `<p>${esc(note)}</p>` : ''}<p class="eng" id="eng"></p>
  <details id="more"${openMore ? ' open' : ''}><summary>more</summary><div id="pvs"></div><div id="exp" class="soft">${remote.auth() ? '' : `Log in with Lichess under <a href="#games">games</a> to see what people around ${esc(cfg.rating)} play here.`}</div><a href="https://lichess.org/analysis/standard/${esc(g.fen().replace(/ /g, '_'))}" target="_blank" rel="noopener">open on Lichess</a></details>`;
}
let token = 0;
function analyseHere() {
  const g = at(A), fen = g.fen(), id = ++token, start = A.ply;
  if (g.isGameOver()) { engine.stop(); $('#cp').textContent = g.isCheckmate() ? 'mate' : 'draw'; return setEval(g.isCheckmate() ? (g.turn() === 'w' ? -9999 : 9999) : 0); }
  const put = t => { if (id !== token || view() !== 'study' || !t.length) return; setEval(t[0][0]); $('#cp').textContent = evalText(t[0][0]); $('#eng').textContent = 'best: ' + numbered(t[0][1], start);
    $('#pvs').innerHTML = t.map(([v, s]) => `<button class="pv" data-pv="${esc(s.join(' '))}"><b>${evalText(v)}</b><span>${esc(numbered(s, start))}</span></button>`).join(''); };
  engine.analyse(fen, { show: put }).catch(() => { const e = $('#eng'); if (e) e.textContent = 'The engine couldn\'t start in this browser.'; });
  if (remote.auth() && openMore) remote.explorer(fen, cfg.rating).then(d => {
    const e = $('#exp'); if (id !== token || !e || !d) return; const sum = d.white + d.draws + d.black;
    e.innerHTML = d.moves.length ? `<p>played around ${esc(cfg.rating)} on Lichess</p>` + d.moves.map(m => { const n = m.white + m.draws + m.black, pc = x => Math.round(x / n * 100), sh = Math.round(n / sum * 100); return `<button class="ex" data-san="${esc(m.san)}" aria-label="${esc(m.san)}, played ${sh}%, White wins ${pc(m.white)}%"><span>${esc(m.san)}</span><span>${sh}%</span><span class="wdl"><i class="w" style="width:${pc(m.white)}%"></i><i class="q" style="width:${pc(m.draws)}%"></i><i class="b" style="width:${pc(m.black)}%"></i></span></button>`; }).join('') : 'No games with this position.';
  }).catch(x => { const e = $('#exp'); if (id === token && e) e.textContent = x.message; });
}

/* ---------- flashplay ---------- */
const card = (san, fen, st = Q.st) => st.checked ? key(fen) : key(fen) + '|' + san;
function deal(st, line, from) {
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
function think() { const q = Q, n = q.moves.length; q.best = null; q.pre = engine.analyse(at(q).fen(), { ms: 900, lines: 1 }).then(r => { if (r && Q === q && q.moves.length === n) { q.best = r[0]; if (q.hint === n && view() === 'play') draw(); } return r?.[0]; }); q.pre.catch(lost); }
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

/* ---------- games ---------- */
const resultOf = g => g.score === 1 ? 'won' : g.score === 0 ? 'lost' : 'draw';
const date = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function gamesView() {
  const a = remote.auth(), r = report;
  const row = (x, i, w) => `<li class="long"><button class="item" data-${w}="${i}">${x.by === 'you' ? `You played ${esc(x.san)}, the line is ${esc(rep.pos[x.k].m)}` : `Black played ${esc(x.san)}`}<span>after ${esc(numbered(x.moves.slice(-3), Math.max(0, x.moves.length - 3)))} in ${many(x.n, 'game')}, ${Math.round(x.pts / x.n * 100)}% score</span></button></li>`;
  const form = `<form id="imp"><div class="two"><label>chess.com username<input id="u1" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(cfg.user)}"></label><label>lichess username<input id="u2" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(cfg.liUser)}"></label></div>
    <label>period<select id="mo">${[[1, 'last month'], [3, 'last 3 months'], [6, 'last 6 months'], [12, 'last 12 months']].map(([v, t]) => `<option value="${v}"${v === cfg.months ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <div class="row"><button class="go" id="run">import games</button>${a ? `<button type="button" class="bare" data-do="logout">log out ${esc(a.name)}</button>` : '<button type="button" class="bare" data-do="login">log in with lichess</button>'}</div></form>`;
  const paste = `<details><summary>paste a PGN</summary><label>one or more games<textarea id="pgn" rows="6"></textarea></label><label>your name in those games<input id="pu" value="${esc(cfg.user)}"></label><button data-do="pgn">add</button></details>`;
  return `<h2>${games.length ? 'games' : 'import your games'}</h2><p id="msg" role="status" class="err"${message ? '' : ' hidden'}>${esc(message)}</p>
  ${games.length ? `<div><h3>pick a game to analyze</h3><ul>${games.slice(0, shownGames).map((g, i) => `<li><button class="item" data-game="${i}">${esc(g.opp)}${g.elo ? ` (${esc(g.elo)})` : ''}<span>${g.side === 'w' ? 'white' : 'black'}, ${resultOf(g)}, ${date(g.t)}</span></button></li>`).join('')}</ul>${games.length > shownGames ? '<button class="bare" data-do="more">show more</button>' : ''}</div>
  ${r?.yours.length ? `<div><h3>where you leave the London</h3><ul>${r.yours.slice(0, 8).map((x, i) => row(x, i, 'yours')).join('')}</ul></div>` : ''}
  ${r?.theirs.length ? `<div><h3>replies the London study doesn't have</h3><ul>${r.theirs.slice(0, 8).map((x, i) => row(x, i, 'theirs')).join('')}</ul></div>` : ''}
  <details id="again"><summary>import more games</summary>${form}</details>${paste}<button class="bare" data-do="forget" style="width:fit-content">remove all games</button>` : form + paste}`;
}
function openGame(g) { engine.stop(); R = { g, moves: g.moves, ply: g.moves.length, evals: reviews[g.id] || [], r: null, run: 0 }; if (R.evals.length > g.moves.length) { R.r = review(R.evals, R.moves); R.ply = 0; } go('#review'); runReview(); }
// One short search per position, so a normal game takes about half a minute.
async function runReview() {
  const q = R, id = ++q.run; if (q.r) return;
  const g = new Chess(), fens = [g.fen()]; q.moves.forEach(m => { g.move(m); fens.push(g.fen()); });
  try {
    for (let i = q.evals.length; i < fens.length; i++) {
      const p = new Chess(fens[i]);
      if (p.isGameOver()) q.evals[i] = [p.isCheckmate() ? (p.turn() === 'w' ? -10000 : 10000) : 0, null];
      else { const t = await engine.analyse(fens[i], { ms: 300, lines: 1 }); if (R !== q || q.run !== id || !t) return; q.evals[i] = [t[0][0], t[0][1][0]]; }
      const b = $('#prog'); if (b) { b.value = i + 1; $('#pn').textContent = `move ${Math.ceil(i / 2)} of ${Math.ceil(q.moves.length / 2)}`; }
    }
  } catch { q.fail = true; return show(); }
  q.r = review(q.evals, q.moves); q.ply = 0; reviews[q.g.id] = q.evals; for (const k of Object.keys(reviews).slice(0, -40)) delete reviews[k]; save('reviews', reviews);
  if (view() === 'review') show();
}
function leaveGame(m) { A = { id: 'london-system', moves: [...R.moves.slice(0, R.ply), m.san], ply: R.ply + 1, line: null, back: '#review' }; go('#study-london-system'); }
function reviewPanel() {
  const { g, r } = R, me = g.side, you = me === 'w' ? 'you' : g.opp, they = me === 'w' ? g.opp : 'you';
  const head = `<div class="stack"><h2>${esc(g.opp)}</h2><p class="soft">you were ${me === 'w' ? 'white' : 'black'} and ${g.score === .5 ? 'drew' : resultOf(g)}${/^https:/.test(g.url) ? `. <a href="${esc(g.url)}" target="_blank" rel="noopener">original game</a>` : ''}</p></div>`;
  if (R.fail) return head + '<p class="err">The engine couldn\'t start in this browser.</p>';
  if (!r) return `${head}<div class="stack"><progress id="prog" max="${R.moves.length + 1}" value="${R.evals.length}"></progress><p class="soft" id="pn">analyzing</p></div>`;
  const m = R.ply ? r.moves[R.ply - 1] : null, line = (n, k) => `<span>${n}</span><span>${r.w[k]}</span><span>${r.b[k]}</span>`;
  return `${head}<svg id="graph" role="img" aria-label="evaluation during the game"></svg>
  <p style="min-height:3.1em">${m ? `<b class="${m.loss >= 5 ? 'err' : 'good'}">${esc(numbered([m.san], R.ply - 1))}</b> ${m.kind === 'best' ? 'is the best move.' : m.kind === 'good' ? `is good. ${esc(m.best)} was the engine's choice.` : `is ${m.kind === 'inaccuracy' ? 'an' : 'a'} ${m.kind}. Best was ${esc(m.best)}.`}` : '<span class="soft">Step through the game, or jump to the mistakes.</span>'}</p>
  <div class="row"><button class="go" data-do="mistake">next mistake</button><button data-do="explore">analyze</button></div>
  <div class="acc"><span></span><span>${esc(you)}</span><span>${esc(they)}</span><span>accuracy</span><strong>${r.w.acc?.toFixed(0) ?? '-'}</strong><strong>${r.b.acc?.toFixed(0) ?? '-'}</strong>${line('best moves', 'best')}${line('inaccuracies', 'inaccuracy')}${line('mistakes', 'mistake')}${line('blunders', 'blunder')}</div>`;
}
function graph() {
  const s = $('#graph'); if (!s || !R.r) return; const w = s.clientWidth, h = 90, n = R.evals.length - 1, x = i => i / n * w, y = i => h - winPct(R.evals[i][0]) / 100 * h; s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.innerHTML = `<path d="M0 ${h}${R.evals.map((_, i) => `L${x(i).toFixed(1)} ${y(i).toFixed(1)}`).join('')}L${w} ${h}Z" fill="#d1d0c5"/><line x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}" stroke="#84868b" stroke-width="1"/>${R.r.moves.map((m, i) => m.loss >= 10 ? `<circle cx="${x(i + 1)}" cy="${Math.max(5, Math.min(h - 5, y(i + 1)))}" r="4" fill="${m.kind === 'blunder' ? '#ca4754' : '#e8995a'}"/>` : '').join('')}<line x1="${x(R.ply)}" x2="${x(R.ply)}" y1="0" y2="${h}" stroke="#e2b714" stroke-width="2"/>`;
  s.onclick = e => step((e.clientX - s.getBoundingClientRect().left) / w * n + .5 | 0);
}
new ResizeObserver(() => { if (view() === 'review') graph(); }).observe(panel);

/* ---------- settings ---------- */
const settingsView = () => `<h2>settings</h2>
  <div><h3>theme</h3><div class="pick" style="margin-left:-12px">${['dark', 'light'].map(t => `<button data-theme-set="${t}" aria-pressed="${cfg.theme === t}">${t}</button>`).join('')}</div></div>
  <label>your rating, for the lichess statistics<input id="rt" type="number" inputmode="numeric" min="600" max="3000" step="50" value="${esc(cfg.rating)}"></label>
  <div class="stack"><h3>your progress is saved in this browser</h3><div class="row"><button data-do="export">export</button><button data-do="import">import</button><input type="file" id="file" accept=".json" hidden><button class="bare" data-do="reset">${confirmReset ? 'click again to erase everything' : 'erase'}</button></div><p id="msg" role="status"${message ? '' : ' hidden'}>${esc(message)}</p></div>
  <p class="soft">The London lines were chosen with help from Claude and checked with Stockfish 19. Other studies use the names and moves from the public-domain Lichess openings list, and those moves aren't all good ones. Stockfish is <a href="https://github.com/nmrugg/stockfish.js">free software under the GPL</a>.</p>`;

/* ---------- drawing the page ---------- */
let shown = '';
function show() {
  const { v, id } = parts(), h = location.hash; document.body.dataset.view = v;
  const tab = { games: 'games', review: 'games', settings: 'settings' }[v] || 'studies';
  document.querySelectorAll('nav a').forEach(a => a.hash.slice(1) === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const st = id && study(id);
  if (v === 'study' && A?.id !== id) openLine(st, st.lines[0]);
  if (v === 'play' && Q?.st.id !== id) return deal(st);
  const f = document.activeElement, sel1 = f?.closest?.('main') && (f.id ? '#' + CSS.escape(f.id) : ['do', 'step', 'ply', 'line', 'side', 'themeSet'].map(x => f.dataset[x] != null && `[data-${x.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${f.dataset[x]}"]`).find(Boolean));
  top.innerHTML = v === 'study' ? backTo() : v === 'review' ? '<button class="bare" data-go="#games">‹ games</button>' : v === 'play' ? `<div class="nav"><button class="bare" style="font-size:16px" data-do="lines">‹ ${esc(st.t)}</button><span class="soft">${Q.line ? esc(Q.line.t) : ''}</span></div>` : '';
  under.innerHTML = v === 'study' ? studyUnder() : v === 'review' ? navRow() + moveList(R, i => R.r?.moves[i].kind || '') : '';
  panel.innerHTML = { studies: studiesView, study: () => studyPanel(st), play: playPanel, games: gamesView, review: reviewPanel, settings: settingsView }[v]();
  if (sel1 && shown === h) $('main ' + sel1)?.focus({ preventScroll: true });
  if (shown !== h) { const side = { study: () => st.side, play: () => st.side, review: () => R.g.side }[v]?.(); if (side) board.orient(side === 'b'); scrollTo(0, 0); shown = h; }
  draw(); if (v === 'study') analyseHere();
  if (v === 'review') { graph(); const e = R.evals[R.ply]; if (e) { setEval(e[0]); $('#cp').textContent = evalText(e[0]); } }
}
let was = '';
function navigated() {
  const v = view(); if (v !== 'games') message = ''; confirmReset = false;
  if (was === 'play' && v !== 'play' && Q) { clearTimeout(Q.timer); Q.wait = false; Q.left = true; }
  if (v !== 'study' && v !== was) { token++; if (v !== 'review' || R.r) engine.stop(); }
  if (v === 'play' && was !== 'play' && Q?.left && Q.st.id === parts().id) { Q.left = false; resume(); }
  if (v === 'review' && was && was !== 'review' && !R.r) runReview();
  was = v; show();
}
const step = p => { const c = cur(); if (!c) return; c.ply = Math.max(0, Math.min(c.moves.length, p)); view() === 'play' ? draw() : show(); };
addEventListener('hashchange', navigated);
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox' || e.ctrlKey || e.metaKey || e.altKey) return;
  const v = view(), c = cur(); if (!c) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(c.ply + (e.key === 'ArrowLeft' ? -1 : 1)); }
  else if (v === 'play' && e.key === 'Enter' && !e.repeat && !e.target.closest('button,a')) actions.next();
  else if (v === 'play' && e.key === 'a') actions.analyze(); else if (v === 'play' && e.key === 'h') actions.hint();
  else if (v === 'study' && e.key === 'Escape' && A.back) actions.back();
});

const actions = {
  play() { const id = A.id; Q = null; A = { ...A, back: null }; go('#play-' + id); }, next() { deal(Q.st); },
  analyze() { if (Q?.line) { A = { id: Q.st.id, moves: [...Q.moves], ply: Q.ply, line: null, back: '#play-' + Q.st.id }; go('#study-' + Q.st.id); } },
  lines() { A = null; go('#study-' + Q.st.id); }, back() { const b = A.back; A = null; go(b); }, flip() { board.flip(); show(); },
  hint() { if (!Q?.line || Q.wait || Q.over || at(Q, Q.moves.length).turn() !== Q.st.side) return; Q.ply = Q.moves.length;
    if (Q.book) { const k = card(Q.line.m[Q.ply], at(Q).fen()); if (prog.card(k) && !Q.tries) { prog.answer(k, false, Date.now()); saveProg(); } Q.tries = Math.max(1, Q.tries); Q.wrong.add(Q.ply); }
    Q.hint = Q.ply; show(); },
  takeback() { engine.stop(); Q.moves = Q.moves.slice(0, Q.can); Q.ply = Q.moves.length; Q.wait = Q.over = false; Q.said = Q.note = ''; Q.can = null; think(); show(); },
  mistake() { const m = R.r.moves, own = R.g.side === 'w' ? 0 : 1, bad = m.map((x, i) => x.loss >= 5 && i % 2 === own ? i + 1 : 0).filter(Boolean); if (bad.length) step(bad.find(p => p > R.ply) || bad[0]); },
  explore() { A = { id: 'london-system', moves: [...R.moves], ply: R.ply, line: null, back: '#review' }; go('#study-london-system'); },
  more() { shownGames += 20; show(); },
  async login() { try { await remote.login(); } catch { say('Login only works over https or on localhost.'); } }, async logout() { await remote.logout(); show(); },
  forget() { games = []; reviews = {}; save('games', null); save('reviews', null); refresh(); show(); },
  pgn() { const g = remote.fromPgn($('#pgn').value, $('#pu').value); g.length ? add(g) : say('No games found in that text.'); },
  export() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ progress: prog.s, settings: cfg })], { type: 'application/json' })); a.download = 'chesshow-progress.json'; a.click(); },
  import() { $('#file').click(); },
  reset() { if (!confirmReset) { confirmReset = true; return show(); } prog.s = { cards: {}, done: {} }; Q = null; saveProg(); confirmReset = false; message = 'Progress erased.'; show(); },
};
function say(t) { message = t; const m = $('#msg'); if (m) { m.textContent = t; m.hidden = !t; } }
function add(list) { const by = new Map(games.map(g => [g.id, g])); list.forEach(g => by.set(g.id, g)); games = [...by.values()].sort((a, b) => b.t - a.t).slice(0, 2000); save('games', games); refresh(); message = ''; if (view() === 'games') show(); }

$('main').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, st = parts().id && study(parts().id);
  if (d.do) return actions[d.do](); if (d.go) return go(d.go);
  if (d.step) return step(cur().ply + +d.step * (Math.abs(d.step) > 1 ? 99 : 1)); if (d.ply) return step(+d.ply);
  if (d.line) { openLine(st, st.lines.find(l => l.id === d.line)); return show(); }
  if (d.side) { cfg.side[st.id] = d.side; saveCfg(); setSide(st, d.side); Q = null; board.orient(d.side === 'b'); return show(); }
  if (d.san) { A.moves = [...A.moves.slice(0, A.ply), d.san]; A.ply = A.moves.length; return show(); }
  if (d.pv) { A.moves = [...A.moves.slice(0, A.ply), ...d.pv.split(' ')]; A.ply++; return show(); }
  if (d.game) return openGame(games[+d.game]);
  if (d.yours) { const k = report.yours[+d.yours].k, l = rep.byId[rep.at[k][0]]; return deal(study('london-system'), l, l.keys.indexOf(k)); }
  if (d.theirs) { const x = report.theirs[+d.theirs]; A = { id: 'london-system', moves: [...x.moves, x.san], ply: x.moves.length + 1, line: null, back: '#games' }; return go('#study-london-system'); }
  if (d.themeSet) { cfg.theme = d.themeSet; document.documentElement.dataset.theme = cfg.theme; saveCfg(); return show(); }
});
$('main').addEventListener('toggle', e => { if (e.target.id === 'small') openSmall = e.target.open; if (e.target.id === 'more' && openMore !== e.target.open) { openMore = e.target.open; if (openMore) analyseHere(); } }, true);
panel.addEventListener('input', e => { if (e.target.id === 'find') { find = e.target.value; $('#found').innerHTML = found(); } });
panel.addEventListener('submit', async e => {
  e.preventDefault(); if (e.target.id !== 'imp') return;
  cfg.user = $('#u1').value.trim(); cfg.liUser = $('#u2').value.trim(); cfg.months = +$('#mo').value; saveCfg();
  if (!cfg.user && !cfg.liUser) return say('Fill in at least one username.');
  $('#run').disabled = true; const got = [], bad = [];
  for (const [u, f, n] of [[cfg.user, remote.chessCom, 'Chess.com'], [cfg.liUser, remote.lichess, 'Lichess']]) if (u) {
    try { got.push(...await f(u, cfg.months, say)); } catch (x) { bad.push(x instanceof TypeError ? `Couldn't reach ${n}. Check your connection and try again.` : x.message); }
  }
  if (got.length) add(got); else if (!bad.length) bad.push('No games in that period.');
  say(bad.join(' ')); const r = $('#run'); if (r) r.disabled = false;
});
panel.addEventListener('change', async e => {
  const t = e.target, st = parts().id && study(parts().id);
  if (t.dataset.in) { const l = st.lines.find(l => l.id === t.dataset.in), s = sel(st), key = l.small ? 'on' : 'off', put = l.small === t.checked || (!l.small && !t.checked); s[key] = s[key].filter(x => x !== l.id); if (put) s[key].push(l.id); }
  else if (t.id === 'allsmall') sel(st).on = t.checked ? st.lines.filter(l => l.small).map(l => l.id) : [];
  else if (t.id === 'any' || t.id === 'weak') sel(st)[t.id] = t.checked;
  else if (t.id === 'rt') { cfg.rating = +t.value || 1500; return saveCfg(); }
  else if (t.id === 'file') { try { const d = JSON.parse(await t.files[0].text()); if (!d.progress?.cards || !d.progress?.done) throw 0; prog.s = d.progress; saveProg(); Object.assign(cfg, d.settings); saveCfg(); document.documentElement.dataset.theme = cfg.theme; message = 'Progress imported.'; show(); } catch { say('That file isn\'t an export from this site.'); } return; }
  else return;
  saveCfg(); Q = null; show();
});
navigated();
