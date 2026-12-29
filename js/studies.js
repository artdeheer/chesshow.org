// The list of studies, and the page of one study: its lines and the analysis board. Flashcards (flashplay.js) is the other half of
// that page: the board stays, and the panel and what's under the board change.
import { key, setSide, numbered, evalText } from './core.js';
import * as remote from './remote.js';
import * as engine from './engine.js';
import { lineIndex, lineTree, percent, ratingsText, realistic, sharedStart } from './explore.js';
import { esc, many, study, studies, byId, withLines, sel, choose, cfg, saveCfg, prog, openingName } from './state.js';
import { $, addPage, here, go, show, at, board, setEval, navRow, moveList, keepSide, focused, icon, arrowOf, backButton, miniBoard, bar } from './ui.js';
import * as stats from './stats.js';
import * as branches from './branches.js';
import * as flashplay from './flashplay.js';

/* ---------- what the analysis board and the flashcards share ---------- */
const mainLines = st => st.lines.filter(l => !l.small);
// The top of the panel: the study, how much of it you know, and the switch.
export function head(st, mode) {
  const n = prog.share(mainLines(st));
  return `<div class="stack"><div class="title"><h2>${esc(st.t)}</h2><small class="soft">${Math.round(n * 100)}% learned</small></div>${bar(n)}
  <div class="switch modes" role="group" aria-label="mode">${[['analyze', 'analysis'], ['play', 'flashcards']].map(([v, t]) => `<button data-do="${v}" aria-pressed="${v === mode}">${t}</button>`).join('')}</div></div>`;
}

/* ---------- choosing lines ---------- */
const openSmall = new Set(); // studies with their smaller lines folded out
const lineName = (st, l) => `<span>${esc(l.t)}</span>${l.small && st.checked ? `<small>after ${esc(numbered(l.m.slice(Math.max(0, l.cut - 1), l.cut), Math.max(0, l.cut - 1)))}</small>` : ''}`;
const check = (what, on, text) => `<label class="check"><input type="checkbox" ${what}${on ? ' checked' : ''}>${text}</label>`;
// All lines, each with a tick for flashcards. The name puts it on the board.
function linesHtml(st) {
  const s = sel(st), small = st.lines.filter(l => l.small), main = mainLines(st), on = l => l.filter(x => s.lines.includes(x)).length;
  const row = l => `<li${A.line === l.id ? ' class="here"' : ''}><input type="checkbox" data-in="${l.id}" aria-label="use ${esc(l.t)} in flashcards"${s.lines.includes(l) ? ' checked' : ''}><button class="item" data-line="${l.id}"${A.line === l.id ? ' aria-current="true"' : ''}>${lineName(st, l)}${bar(prog.share([l]))}</button></li>`;
  const parts = st.rep ? st.rep.chapters.map((c, i) => [c.t, main.filter(l => l.ch === i)]).filter(c => c[1].length) : [['', main]];
  return `<p class="soft">tick the lines you want in your flashcards</p>${parts.map(([t, l]) => `${t ? `<h3>${esc(t)}</h3>` : ''}<ul>${l.map(row).join('')}</ul>`).join('')}
  ${small.length ? `<details data-small="${st.id}"${openSmall.has(st.id) ? ' open' : ''}><summary>smaller lines (${on(small)} of ${small.length} added)</summary>${check('data-all="small"', on(small) === small.length, 'add all smaller lines')}<ul>${small.map(row).join('')}</ul></details>` : ''}
  <details id="options"${openOptions ? ' open' : ''}><summary>options</summary>${st.checked ? '' : `<div class="pick" role="group" aria-label="your colour">${[['w', 'white'], ['b', 'black']].map(([v, t]) => `<button data-side="${v}" aria-pressed="${st.side === v}">${t}</button>`).join('')}</div>`}${main.length > 1 ? check('data-all="main"', on(main) === main.length, 'all main lines') : ''}${check('data-opt="any"', s.any, 'also play other sensible replies')}${check('data-opt="weak"', s.weak, 'only lines I get wrong')}</details>`;
}
function changed(e, st) { // a tick was changed
  const s = sel(st), d = e.dataset, pick = f => st.lines.filter(l => f(l) ? e.checked : s.lines.includes(l));
  if (d.in) { const lines = pick(l => l.id === d.in); if (lines.length) choose(st, { lines }); } // the last tick stays
  else if (d.all) choose(st, { lines: pick(l => !!l.small === (d.all === 'small')) });
  else if (d.opt) choose(st, { [d.opt]: e.checked });
  else return false;
  flashplay.reset(); return true;
}
function toggled(e) { const id = e.dataset.small; if (id) e.open ? openSmall.add(id) : openSmall.delete(id); }

/* ---------- list ---------- */
let find = '';
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function card(x) {
  const st = withLines(x), n = prog.share(mainLines(st));
  return `<li><button class="card" data-open="${st.id}">${miniBoard(at({ moves: st.lines[0].m, ply: st.lines[0].m.length }), st.side === 'b')}<b>${esc(st.t)}</b>${bar(n)}<span>${Math.round(n * 100)}% learned</span></button></li>`;
}
function found() {
  const q = plain(find.trim()), hit = studies.filter(s => !q || plain(s.t).includes(q) || s.f?.v.some(v => plain(v[1]).includes(q) || v[0].toLowerCase() === q));
  return hit.length ? `<ul class="cards">${hit.map(card).join('')}</ul>` : '<p class="soft">Nothing found.</p>';
}

addPage('studies', {
  tab: 'studies', panel: () => `${studies.length > 8 ? `<input id="find" type="search" autocomplete="off" aria-label="search studies" value="${esc(find)}" placeholder="search studies">` : ''}<div id="found">${found()}</div>`,
  input(e) { if (e.id === 'find') { find = e.value; $('#found').innerHTML = found(); } },
  click(d) { if (d.open) openLines(d.open); },
});

/* ---------- one study ---------- */
let A = null; // { id, moves, ply, line, back }: back is the address of the game or puzzle you came from
let V = {}; // about the position on the board: { fen, list, stats, waiting, problem, engine }
let openMore = false, openOptions = false, view = 'lines';
export const openAnalysis = (id, moves, ply, back) => { A = { id, moves: [...moves], ply, line: null, back }; if (back !== '#games') keepSide(); if (!back) view = 'moves'; go('#study-' + id); };
export const openLines = id => { A = null; view = 'lines'; go('#study-' + id); };
function openLine(st, l, ply = l.m.length) { A = { id: st.id, moves: [...l.m], ply, line: l.id }; }
function freeMove(m) {
  if (A.moves[A.ply] !== m.san) { A.moves = [...A.moves.slice(0, A.ply), m.san]; if (!A.back) A.line = null; } // the next move of the line keeps the rest of it
  A.ply++; show();
}
const backTo = () => A?.back ? backButton(`back to ${A.back === '#review' ? 'the game' : A.back === '#puzzles' ? 'the puzzle' : 'games'}`, 'data-do="back"') : '';
const isPuzzle = () => A.back === '#puzzles';

const maps = new WeakMap();
const mapOf = st => { if (!maps.has(st)) maps.set(st, { through: lineIndex(st.lines), tree: lineTree(st.lines), start: sharedStart(st.lines) }); return maps.get(st); };
// The names of lines: a selected one first, then main ones, and how many more main lines there are.
function lineNames(st, lines) {
  const chosen = sel(st).lines, main = lines.filter(l => !l.small || chosen.includes(l)), first = main.find(l => chosen.includes(l)) || main[0];
  return first ? { t: first.t, more: main.length - 1 } : null;
}
const nameText = n => esc(n.t) + (n.more > 0 ? ` <small>+${n.more}</small>` : '');
const openingText = (o, family) => !o ? '' : !o.v ? o.t : o.t === family ? o.v : `${o.t}: ${o.v}`;
// Where a move leads: the study's own line, otherwise the name of the opening.
function leadsTo(st, x) {
  const n = x.lines.length ? lineNames(st, x.lines) : null, o = openingName([...A.moves.slice(0, A.ply), x.san]), opening = openingText(o, st.t);
  if (n && (st.checked || x.sel || !o?.exact)) return n;
  return { t: o?.exact || !x.lines.length ? opening : 'a smaller line' };
}
function whereHtml(st) {
  const g = at(A), lines = isPuzzle() ? null : mapOf(st).through.get(key(g.fen())), n = lines && lineNames(st, lines), o = openingText(openingName(A.moves.slice(0, A.ply)));
  if (n && lines.length < st.lines.length) return `<p class="where">${nameText(n)}</p>`;
  return `<p class="where">${esc(o || (A.ply ? '' : 'the start'))}${lines || isPuzzle() ? '' : ' <small>not in this study</small>'}</p>`;
}
// What to show for the position on the board. The engine's moves only count where nothing else is known.
function look(st) {
  const g = at(A), fen = g.fen(); if (V.fen !== fen) V = { fen };
  V.over = g.isGameOver(); V.stats = stats.known(fen); V.waiting = !V.over && !V.problem && stats.waiting(fen);
  V.list = V.over ? [] : realistic(g, { ...(isPuzzle() ? {} : { through: mapOf(st).through, selected: sel(st).lines }), stats: V.stats, side: st.side });
}
function arrowsHere() {
  if (V.list?.length) return V.list.map(x => ({ from: x.from, to: x.to, san: x.san, ...(V.stats?.all ? { w: .09 + .14 * Math.sqrt(x.share || 0), o: .45 + .55 * Math.min(1, (x.share || 0) / .4) } : { w: .15, o: x.sel || x.must ? 1 : .6 }) }))
    .sort((a, b) => a.w - b.w);
  return V.waiting ? [] : (V.engine || []).map(([, [san]], i) => ({ ...arrowOf(V.fen, san), san, cls: 'eng', w: i ? .11 : .16, o: i ? .6 : 1 }));
}
function movesHtml(st) {
  const line = (san, pc, to, said) => `<li><button class="mv" data-san="${esc(san)}" aria-label="${esc([san, ...said].filter(Boolean).join(', '))}"><b>${esc(san)}</b><span class="often">${esc(pc)}</span><span class="to">${to}</span></button></li>`;
  let list = '', foot = '';
  if (V.over) list = `<p class="soft">${at(A).isCheckmate() ? 'checkmate' : 'draw'}</p>`;
  else if (V.list.length) list = `<ul${V.stats?.all ? '' : ' class="plain"'}>${V.list.map(x => { const pc = percent(V.stats, x.san), name = leadsTo(st, x);
    return line(x.san, pc, nameText(name) + (x.sel ? '<i class="tick" title="in your selected lines">✓</i>' : ''), [pc && `played ${pc}`, name.t + (name.more > 0 ? ` and ${many(name.more, 'more line')}` : ''), x.sel && 'in your selected lines']); }).join('')}</ul>`;
  else if (V.engine && !V.waiting) list = `<ul>${V.engine.map(([v, [san]]) => line(san, evalText(v), '<em>engine</em>', ['engine', evalText(v)])).join('')}</ul>`;
  else list = '<p class="soft">looking for moves</p>';
  if (V.over) foot = ''; else if (V.stats) foot = V.stats.all ? `<p class="soft">${V.stats.all.toLocaleString('en')} Lichess games, ${ratingsText(V.stats.group)}</p>` : '<p class="soft">no Lichess games with this position</p>';
  else if (V.problem) foot = `<p class="soft">${esc(V.problem)}</p>`;
  else if (!V.waiting) foot = '<div class="login"><p class="soft">a Lichess login shows how often moves are played</p><button data-do="peopleLogin">log in</button></div>';
  return whereHtml(st) + list + foot;
}
const viewHtml = st => view === 'lines' && !A.back ? linesHtml(st) : movesHtml(st);
function studyPanel(st) {
  look(st);
  if (A.back) return `<h2>analysis</h2><div id="view">${movesHtml(st)}</div>`; // a game or a puzzle, not this study
  return `${head(st, 'analyze')}<div class="row"><div class="switch" role="group" aria-label="what to show">${['lines', 'moves'].map(v => `<button data-view="${v}" aria-pressed="${view === v}">${v}</button>`).join('')}</div><button class="press" data-do="branches">${icon('tree')}branches</button></div>
  <div id="view">${viewHtml(st)}</div>`;
}
function studyUnder() {
  const g = at(A), prev = A.ply ? byId[A.id].rep?.pos[key(at(A, A.ply - 1).fen())] : null, note = prev && prev.m === A.moves[A.ply - 1] ? prev.n : '';
  return `${navRow()}${A.moves.length ? moveList(A) : ''}${note ? `<p>${esc(note)}</p>` : ''}
  <details id="more"${openMore ? ' open' : ''}><summary>more</summary><div id="pvs"></div><a href="https://lichess.org/analysis/standard/${esc(g.fen().replace(/ /g, '_'))}" target="_blank" rel="noopener">open on Lichess</a></details>`;
}
let token = 0, timer = 0;
// New statistics or engine moves for the same position: only the list and the arrows change, so nothing you're doing is interrupted.
function refresh(st) {
  look(st); board.point(arrowsHere()); const e = $('#view'), same = focused(), h = view === 'moves' || A.back ? movesHtml(st) : null;
  if (e && h != null && e.dataset.was !== h) { e.innerHTML = h; e.dataset.was = h; if (same) (e.querySelector(same) || (same.startsWith('[data-san') ? e.querySelector('[data-san]') : null))?.focus({ preventScroll: true }); }
}
function analyseHere(st) {
  const g = at(A), fen = g.fen(), id = ++token, start = A.ply, now = () => id === token && here().name === 'study'; clearTimeout(timer);
  if (V.over) { engine.stop(); return setEval(g.isCheckmate() ? (g.turn() === 'w' ? -9999 : 9999) : 0, g.isCheckmate() ? 'mate' : 'draw'); }
  stats.load().then(() => {
    if (!now()) return; refresh(st); if (!V.waiting) return;
    timer = setTimeout(async () => { // stepping quickly through a line asks only for the position you stop at
      try { await stats.ask(fen); } catch (x) { if (V.fen === fen && remote.auth()) V.problem = x instanceof TypeError ? 'Couldn\'t reach Lichess. Try again later.' : x.message; }
      if (now()) refresh(st);
    }, 250);
  });
  const began = Date.now(), engineMoves = t => { V.engine = t.filter(x => x[1].length).slice(0, 3); refresh(st); };
  const put = t => { if (!now() || !t.length) return; setEval(t[0][0]); $('#eng').textContent = 'best: ' + numbered(t[0][1], start);
    $('#pvs').innerHTML = t.map(([v, s]) => `<button class="pv" data-pv="${esc(s.join(' '))}"><b>${evalText(v)}</b><span>${esc(numbered(s, start))}</span></button>`).join('');
    if (!V.engine && Date.now() - began > 500) engineMoves(t); }; // not with every new depth, or you couldn't click them
  engine.analyse(fen, { show: put }).then(t => { if (t?.length && now()) engineMoves(t); }).catch(() => { const e = $('#eng'); if (e) e.textContent = 'The engine couldn\'t start in this browser.'; });
}
// Pointing at a move in the list, with the mouse or the keyboard, brings out its arrow.
const point = e => { const san = here().name === 'study' && e.type !== 'pointerleave' && e.type !== 'focusout' && e.target.closest('[data-san]')?.dataset.san; for (const a of document.querySelectorAll('#arrows g')) a.classList.toggle('on', a.dataset.arrow === san); };
for (const t of ['pointerover', 'pointerleave', 'focusin', 'focusout']) $('#panel').addEventListener(t, point);

addPage('study', {
  tab: 'studies', path: true, cur: () => A, side: st => st.side,
  open(st) { if (A?.id !== st.id) openLine(st, sel(st).lines[0], mapOf(st).start); }, // where the study's lines begin to differ
  top: backTo, under: studyUnder, panel: studyPanel, after: analyseHere, move: freeMove, arrows: arrowsHere,
  leave() { branches.close(); token++; clearTimeout(timer); engine.stop(); },
  key(e) { if (e.key === 'Escape' && A.back) this.do.back(); },
  do: {
    play() { keepSide(); flashplay.resumeOrStart(A.id); }, analyze() {}, branches() { const st = study(A.id); branches.open(st, mapOf(st).tree, A); }, peopleLogin() { remote.login().catch(() => {}); },
    back() { const b = A.back; A = null; if (b !== '#games') keepSide(); go(b); },
  },
  click(d, st) {
    if (d.line) openLine(st, st.lines.find(l => l.id === d.line));
    else if (d.side) { cfg.side[st.id] = d.side; saveCfg(); setSide(st, d.side); flashplay.reset(); board.orient(d.side === 'b'); }
    else if (d.san) return freeMove(d);
    else if (d.view) view = d.view;
    else if (d.node) { const t = branches.target(d.node); if (!t) return; branches.close(); Object.assign(A, t); view = 'moves'; }
    else if (d.pv) { A.moves = [...A.moves.slice(0, A.ply), ...d.pv.split(' ')]; A.ply++; }
    else return;
    show();
  },
  toggle(e) { toggled(e); if (e.id === 'more') openMore = e.open; if (e.id === 'options') openOptions = e.open; },
  change(e, st) { if (changed(e, st)) show(); },
});
