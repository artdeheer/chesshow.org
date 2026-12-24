// The list of studies, and the page of one study: its lines and the analysis board.
import { key, setSide, numbered, evalText } from './core.js';
import * as remote from './remote.js';
import * as engine from './engine.js';
import { esc, studies, byId, withLines, sel, choose, cfg, saveCfg, prog } from './state.js';
import { $, addPage, here, go, show, at, board, setEval, navRow, moveList, keepSide, focused, icon } from './ui.js';
import { peopleButton, peopleBox, togglePeople, loadPeople } from './people.js';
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
let A = null; // { id, moves, ply, line, back }: back is the address of the page you came from
let openMore = false;
export const openAnalysis = (id, moves, ply, back) => { A = { id, moves: [...moves], ply, line: null, back }; if (back !== '#games') keepSide(); go('#study-' + id); };
export const openLines = id => { A = null; go('#study-' + id); };
function openLine(st, l) { A = { id: st.id, moves: [...l.m], ply: l.m.length, line: l.id }; }
function freeMove(m) { A.moves = [...A.moves.slice(0, A.ply), m.san]; A.ply = A.moves.length; if (!A.back) A.line = null; show(); }
const backTo = () => A?.back ? `<button class="bare" data-do="back">‹ back to ${A.back.startsWith('#play') ? 'flashplay' : A.back === '#review' ? 'the game' : A.back === '#puzzles' ? 'the puzzle' : 'games'}</button>` : '';
function studyPanel(st) {
  if (A.back === '#puzzles') return `<h2>analysis</h2><div class="row">${peopleButton()}</div>${peopleBox()}`; // a puzzle has nothing to do with a study
  const s = sel(st);
  const row = l => `<li><button class="item" data-line="${l.id}"${A.line === l.id ? ' aria-current="true"' : ''}>${lineName(st, l)}</button>${tick(l, s.lines.includes(l))}</li>`;
  const [ticks, lines] = options(st, s, row);
  return `<div class="stack"><h2>${esc(st.t)}</h2><div class="row"><button class="go" data-do="play">flashplay</button>${st.checked ? '' : `<div class="pick" role="group" aria-label="your colour">${[['w', 'white'], ['b', 'black']].map(([v, t]) => `<button data-side="${v}" aria-pressed="${st.side === v}">${t}</button>`).join('')}</div>`}${peopleButton()}</div></div>
  ${peopleBox()}<div><h3>lines <span class="soft">(ticked ones are in flashplay)</span></h3>${lines}</div>${ticks}`;
}
function studyUnder() {
  const g = at(A), prev = A.ply ? byId[A.id].rep?.pos[key(at(A, A.ply - 1).fen())] : null, note = prev && prev.m === A.moves[A.ply - 1] ? prev.n : '';
  return `${navRow()}${A.moves.length ? moveList(A) : ''}${note ? `<p>${esc(note)}</p>` : ''}
  <details id="more"${openMore ? ' open' : ''}><summary>more</summary><div id="pvs"></div><a href="https://lichess.org/analysis/standard/${esc(g.fen().replace(/ /g, '_'))}" target="_blank" rel="noopener">open on Lichess</a></details>`;
}
let token = 0;
function analyseHere() {
  const g = at(A), fen = g.fen(), id = ++token, start = A.ply; loadPeople(fen);
  if (g.isGameOver()) { engine.stop(); return setEval(g.isCheckmate() ? (g.turn() === 'w' ? -9999 : 9999) : 0, g.isCheckmate() ? 'mate' : 'draw'); }
  const put = t => { if (id !== token || here().name !== 'study' || !t.length) return; setEval(t[0][0]); $('#eng').textContent = 'best: ' + numbered(t[0][1], start);
    $('#pvs').innerHTML = t.map(([v, s]) => `<button class="pv" data-pv="${esc(s.join(' '))}"><b>${evalText(v)}</b><span>${esc(numbered(s, start))}</span></button>`).join(''); };
  engine.analyse(fen, { show: put }).catch(() => { const e = $('#eng'); if (e) e.textContent = 'The engine couldn\'t start in this browser.'; });
}

addPage('study', {
  tab: 'studies', path: true, cur: () => A, side: st => st.side,
  open(st) { if (A?.id !== st.id) openLine(st, sel(st).lines[0]); },
  top: backTo, under: studyUnder, panel: studyPanel, after: analyseHere, move: freeMove,
  leave() { token++; engine.stop(); },
  key(e) { if (e.key === 'Escape' && A.back) this.do.back(); },
  do: {
    play() { A.back = null; flashplay.start(A.id); },
    people: togglePeople, peopleLogin() { remote.login().catch(() => {}); },
    back() { const b = A.back; A = null; if (b !== '#games') keepSide(); go(b); },
  },
  click(d, st) {
    if (d.line) openLine(st, st.lines.find(l => l.id === d.line));
    else if (d.side) { cfg.side[st.id] = d.side; saveCfg(); setSide(st, d.side); flashplay.reset(); board.orient(d.side === 'b'); }
    else if (d.san) return freeMove(d);
    else if (d.pv) { A.moves = [...A.moves.slice(0, A.ply), ...d.pv.split(' ')]; A.ply++; }
    else return;
    show();
  },
  toggle(e) { toggled(e); if (e.id === 'more') openMore = e.open; },
  change(e, st) { if (changed(e, st)) show(); },
});
