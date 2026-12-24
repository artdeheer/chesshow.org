// The list of studies, and the page of one study: its lines and the analysis board.
import { key, setSide, numbered, evalText } from './core.js';
import * as remote from './remote.js';
import * as engine from './engine.js';
import { lineIndex, lineTree, percent, ratingsText, realistic, sharedStart } from './explore.js';
import { esc, many, studies, byId, withLines, sel, choose, cfg, saveCfg, prog, openingName } from './state.js';
import { $, addPage, here, go, show, at, board, setEval, navRow, moveList, keepSide, focused, icon, arrowOf, backButton } from './ui.js';
import * as stats from './stats.js';
import { branchesHtml, showEvery, target, twist } from './branches.js';
import * as flashplay from './flashplay.js';

/* ---------- choosing lines, the same in the list and on the page of a study ---------- */
const openSmall = new Set(); // studies with their smaller lines folded out
const lineName = (st, l) => `<span>${esc(l.t)}</span>${l.small && st.checked ? `<span class="soft">after ${esc(numbered(l.m.slice(Math.max(0, l.cut - 1), l.cut), Math.max(0, l.cut - 1)))}</span>` : ''}`;
const tick = (l, on) => `<input type="checkbox" data-in="${l.id}" aria-label="use ${esc(l.t)} in flashplay"${on ? ' checked' : ''}>`;
const check = (what, on, text) => `<label class="check"><input type="checkbox" ${what}${on ? ' checked' : ''}>${text}</label>`;
// Two parts: the options, and the lines with a tick, the smaller ones folded in.
function options(st, s, row) {
  const small = st.lines.filter(l => l.small), main = st.lines.filter(l => !l.small), on = l => l.filter(x => s.lines.includes(x)).length;
  return [`<div>${check('data-opt="any"', s.any, 'also play other sensible replies')}${check('data-opt="weak"', s.weak, 'only lines I get wrong')}${main.length > 1 ? check('data-all="main"', on(main) === main.length, 'all main lines') : ''}</div>`,
  `<ul>${main.map(row).join('')}</ul>${small.length ? `<details data-small="${st.id}"${openSmall.has(st.id) ? ' open' : ''}><summary>smaller lines (${on(small)} of ${small.length} added)</summary>${check('data-all="small"', on(small) === small.length, 'add all smaller lines')}<ul>${small.map(row).join('')}</ul></details>` : ''}`];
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
const unfolded = new Set(), withOptions = new Set(); // studies that are folded out, and those with the further options open
const learned = s => s.checked ? s.lines.filter(l => prog.learned(l)).length : Object.keys(prog.s.done).filter(x => x.startsWith(s.id + '/')).length;
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function linesOf(st, s) {
  const more = withOptions.has(st.id), n = learned(st), ticked = l => `<li><label class="item">${lineName(st, l)}${tick(l, s.lines.includes(l))}</label></li>`;
  const one = l => `<li><button class="item" data-only="${l.id}" data-of="${st.id}" aria-pressed="${s.lines.includes(l)}">${lineName(st, l)}</button></li>`;
  return `<div class="lines"><div class="row"><button class="bare" data-analyze="${st.id}">analyze</button><button class="bare" data-options="${st.id}" aria-expanded="${more}">further options</button>${n ? `<small class="soft">${n} learned</small>` : ''}</div>
  ${more ? options(st, s, ticked).join('') : `<ul>${st.lines.filter(l => !l.small || s.lines.includes(l)).map(one).join('')}</ul>`}</div>`;
}
function row(x) {
  const st = withLines(x), s = sel(st), open = unfolded.has(st.id), n = s.lines.length - 1;
  return `<button class="item" data-fold="${st.id}" aria-expanded="${open}">${icon('right')}<span class="both"><b>${esc(st.t)}</b><span class="chosen"><span>${esc(s.lines[0].t)}</span>${n ? `<small>+${n}</small>` : ''}</span></span></button><button class="flash" data-flash="${st.id}" aria-label="flashplay ${esc(st.t)}">${icon('play')}flashplay</button>${open ? linesOf(st, s) : ''}`;
}
function redraw(id) { // only this study, the rest of the list stays
  const li = $(`#found [data-study="${id}"]`), same = focused(); li.innerHTML = row(byId[id]); if (same) li.querySelector(same)?.focus({ preventScroll: true });
}
function found() {
  const q = plain(find.trim()), hit = studies.filter(s => !q || plain(s.t).includes(q) || s.f?.v.some(v => plain(v[1]).includes(q) || v[0].toLowerCase() === q));
  const order = q ? hit : [...hit].sort((a, b) => !!learned(b) - !!learned(a));
  return order.length ? `<ul>${order.map(s => `<li class="study" data-study="${s.id}">${row(s)}</li>`).join('')}</ul>` : '<p class="soft">Nothing found.</p>';
}
const listPanel = () => `<input id="find" type="search" autocomplete="off" aria-label="search studies" value="${esc(find)}" placeholder="search studies"><div id="found">${found()}</div>`;
const flip = (set, id) => { if (!set.delete(id)) set.add(id); redraw(id); };

addPage('studies', {
  tab: 'studies', panel: listPanel, toggle: toggled,
  input(e) { if (e.id === 'find') { find = e.value; $('#found').innerHTML = found(); } },
  click(d) {
    if (d.fold) flip(unfolded, d.fold);
    else if (d.options) flip(withOptions, d.options);
    else if (d.flash) flashplay.start(d.flash);
    else if (d.analyze) openLines(d.analyze);
    else if (d.only) { const st = byId[d.of]; choose(st, { lines: st.lines.filter(l => l.id === d.only) }); flashplay.reset(); redraw(d.of); }
  },
  change(e) { const id = e.closest('[data-study]')?.dataset.study; if (id && changed(e, byId[id])) redraw(id); },
});

/* ---------- one study ---------- */
let A = null; // { id, moves, ply, line, back, asked }: back is the address of the page you came from, asked: you want to see the moves of a puzzle
let V = {}; // about the position on the board: { fen, list, stats, waiting, problem, engine }
let openMore = false, openChoose = false, view = 'moves';
export const openAnalysis = (id, moves, ply, back) => { A = { id, moves: [...moves], ply, line: null, back }; if (back !== '#games') keepSide(); go('#study-' + id); };
export const openLines = id => { A = null; go('#study-' + id); };
function openLine(st, l, ply = l.m.length) { A = { id: st.id, moves: [...l.m], ply, line: l.id }; }
function freeMove(m) {
  if (A.moves[A.ply] !== m.san) { A.moves = [...A.moves.slice(0, A.ply), m.san]; if (!A.back) A.line = null; } // the next move of the line keeps the rest of it
  A.ply++; show();
}
const backTo = () => A?.back ? backButton(`back to ${A.back.startsWith('#play') ? 'flashplay' : A.back === '#review' ? 'the game' : A.back === '#puzzles' ? 'the puzzle' : 'games'}`, 'data-do="back"') : '';
const isPuzzle = () => A.back === '#puzzles', secret = () => isPuzzle() && !A.asked; // the moves would give the answer away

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
  V.over = g.isGameOver(); V.stats = secret() ? null : stats.known(fen); V.waiting = !V.over && !V.problem && stats.waiting(fen);
  V.list = secret() || V.over ? [] : realistic(g, { ...(isPuzzle() ? {} : { through: mapOf(st).through, selected: sel(st).lines }), stats: V.stats, side: st.side });
}
function arrowsHere() {
  if (V.list?.length) return V.list.map(x => ({ from: x.from, to: x.to, san: x.san, ...(V.stats?.all ? { w: .09 + .14 * Math.sqrt(x.share || 0), o: .45 + .55 * Math.min(1, (x.share || 0) / .4) } : { w: .15, o: x.sel || x.must ? 1 : .6 }) }))
    .sort((a, b) => a.w - b.w);
  return secret() || V.waiting ? [] : (V.engine || []).map(([, [san]], i) => ({ ...arrowOf(V.fen, san), san, cls: 'eng', w: i ? .11 : .16, o: i ? .6 : 1 }));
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
const viewHtml = st => view === 'branches' && !isPuzzle() ? branchesHtml(st, mapOf(st).tree, mapOf(st).through, A, l => { const n = lineNames(st, l); return n ? n.t : 'a smaller line'; }) : movesHtml(st);
function studyPanel(st) {
  look(st);
  if (isPuzzle()) return `<h2>analysis</h2>${A.asked ? `<div id="view">${viewHtml(st)}</div>` : '<button class="fit" data-do="ask">show the best moves</button>'}`; // a puzzle has nothing to do with a study
  const s = sel(st), row = l => `<li><button class="item" data-line="${l.id}"${A.line === l.id ? ' aria-current="true"' : ''}>${lineName(st, l)}</button>${tick(l, s.lines.includes(l))}</li>`;
  const [ticks, lines] = options(st, s, row);
  return `<div class="stack"><div class="title"><h2>${esc(st.t)}</h2><button class="go" data-do="play">flashplay</button></div>${st.checked ? '' : `<div class="pick" role="group" aria-label="your colour">${[['w', 'white'], ['b', 'black']].map(([v, t]) => `<button data-side="${v}" aria-pressed="${st.side === v}">${t}</button>`).join('')}</div>`}
  <div class="switch" role="group" aria-label="what to show">${['moves', 'branches'].map(v => `<button data-view="${v}" aria-pressed="${view === v}">${v}</button>`).join('')}</div></div>
  <div id="view">${viewHtml(st)}</div>
  <details id="choose"${openChoose ? ' open' : ''}><summary>lines for flashplay <small>${esc(s.lines[0].t)}${s.lines.length > 1 ? ` +${s.lines.length - 1}` : ''}</small></summary>${lines}${ticks}</details>`;
}
function studyUnder() {
  const g = at(A), prev = A.ply ? byId[A.id].rep?.pos[key(at(A, A.ply - 1).fen())] : null, note = prev && prev.m === A.moves[A.ply - 1] ? prev.n : '';
  return `${navRow()}${A.moves.length ? moveList(A) : ''}${note ? `<p>${esc(note)}</p>` : ''}
  <details id="more"${openMore ? ' open' : ''}><summary>more</summary>${secret() ? '' : '<div id="pvs"></div>'}<a href="https://lichess.org/analysis/standard/${esc(g.fen().replace(/ /g, '_'))}" target="_blank" rel="noopener">open on Lichess</a></details>`;
}
let token = 0, timer = 0;
// New statistics or engine moves for the same position: only the list and the arrows change, so nothing you're doing is interrupted.
function refresh(st) {
  look(st); board.point(arrowsHere()); const e = $('#view'), same = focused(), h = view === 'moves' || isPuzzle() ? movesHtml(st) : null;
  if (e && h != null && e.dataset.was !== h) { e.innerHTML = h; e.dataset.was = h; if (same) (e.querySelector(same) || (same.startsWith('[data-san') ? e.querySelector('[data-san]') : null))?.focus({ preventScroll: true }); }
}
function analyseHere(st) {
  const g = at(A), fen = g.fen(), id = ++token, start = A.ply, now = () => id === token && here().name === 'study'; clearTimeout(timer);
  const current = $('.tree .here'), panel = $('#panel'); // keep the current branch in sight, but never scroll the page away from the board
  if (current && getComputedStyle(panel).overflowY === 'auto') { const c = current.getBoundingClientRect(), p = panel.getBoundingClientRect(); if (c.top < p.top + 40 || c.top > p.bottom - 80) panel.scrollTop += c.top - p.top - p.height / 3; }
  if (V.over) { engine.stop(); return setEval(g.isCheckmate() ? (g.turn() === 'w' ? -9999 : 9999) : 0, g.isCheckmate() ? 'mate' : 'draw'); }
  if (!secret()) stats.load().then(() => {
    if (!now()) return; refresh(st); if (!V.waiting) return;
    timer = setTimeout(async () => { // stepping quickly through a line asks only for the position you stop at
      try { await stats.ask(fen); } catch (x) { if (V.fen === fen && remote.auth()) V.problem = x instanceof TypeError ? 'Couldn\'t reach Lichess. Try again later.' : x.message; }
      if (now()) refresh(st);
    }, 250);
  });
  const began = Date.now(), engineMoves = t => { V.engine = t.filter(x => x[1].length).slice(0, 3); refresh(st); };
  const put = t => { if (!now() || !t.length) return; setEval(t[0][0]); if (secret()) return; $('#eng').textContent = 'best: ' + numbered(t[0][1], start);
    $('#pvs').innerHTML = t.map(([v, s]) => `<button class="pv" data-pv="${esc(s.join(' '))}"><b>${evalText(v)}</b><span>${esc(numbered(s, start))}</span></button>`).join('');
    if (!V.engine && Date.now() - began > 500) engineMoves(t); }; // not with every new depth, or you couldn't click them
  engine.analyse(fen, { show: put }).then(t => { if (t?.length && now() && !secret()) engineMoves(t); }).catch(() => { const e = $('#eng'); if (e) e.textContent = 'The engine couldn\'t start in this browser.'; });
}
// Pointing at a move in the list, with the mouse or the keyboard, brings out its arrow.
const point = e => { const san = here().name === 'study' && e.type !== 'pointerleave' && e.type !== 'focusout' && e.target.closest('[data-san]')?.dataset.san; for (const a of document.querySelectorAll('#arrows g')) a.classList.toggle('on', a.dataset.arrow === san); };
for (const t of ['pointerover', 'pointerleave', 'focusin', 'focusout']) $('#panel').addEventListener(t, point);

addPage('study', {
  tab: 'studies', path: true, cur: () => A, side: st => st.side,
  open(st) { if (A?.id !== st.id) openLine(st, sel(st).lines[0], mapOf(st).start); }, // where the study's lines begin to differ
  top: backTo, under: studyUnder, panel: studyPanel, after: analyseHere, move: freeMove, arrows: arrowsHere,
  leave() { token++; clearTimeout(timer); engine.stop(); },
  key(e) { if (e.key === 'Escape' && A.back) this.do.back(); },
  do: {
    play() { A.back = null; flashplay.start(A.id); },
    ask() { A.asked = true; show(); }, peopleLogin() { remote.login().catch(() => {}); },
    back() { const b = A.back; A = null; if (b !== '#games') keepSide(); go(b); },
  },
  click(d, st) {
    if (d.line) openLine(st, st.lines.find(l => l.id === d.line));
    else if (d.side) { cfg.side[st.id] = d.side; saveCfg(); setSide(st, d.side); flashplay.reset(); board.orient(d.side === 'b'); }
    else if (d.san) return freeMove(d);
    else if (d.view) view = d.view;
    else if (d.twist) twist(d.twist);
    else if (d.node) { const t = target(d.node); if (!t) return; Object.assign(A, t); if (A.back) A.line = null; }
    else if (d.pv) { A.moves = [...A.moves.slice(0, A.ply), ...d.pv.split(' ')]; A.ply++; }
    else return;
    show();
  },
  toggle(e) { toggled(e); if (e.id === 'more') openMore = e.open; if (e.id === 'choose') openChoose = e.open; },
  change(e, st) { if (e.dataset.every != null) { showEvery(e.checked); show(); } else if (changed(e, st)) show(); },
});
