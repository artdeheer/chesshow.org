// The list of studies, and the page of one study: its lines and the analysis board.
import { key, setSide, numbered, evalText } from './core.js';
import * as remote from './remote.js';
import * as engine from './engine.js';
import { esc, many, rep, studies, byId, sel, isIn, cfg, saveCfg, prog } from './state.js';
import { $, addPage, here, go, show, at, board, setEval, navRow, moveList } from './ui.js';
import * as flashplay from './flashplay.js';

/* ---------- list ---------- */
let find = '';
const learned = s => { const k = Object.keys(prog.s.done); return s.checked ? s.lines.filter(l => prog.learned(l)).length : k.filter(x => x.startsWith(s.id + '/')).length; };
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function found() {
  const q = plain(find.trim()), hit = studies.filter(s => !q || plain(s.t).includes(q) || s.f?.v.some(v => plain(v[1]).includes(q) || v[0].toLowerCase() === q));
  const order = q ? hit : [...hit].sort((a, b) => !!learned(b) - !!learned(a));
  return order.length ? `<ul>${order.map(s => { const n = learned(s); return `<li><button class="item" data-go="#study-${s.id}">${esc(s.t)}<span>${n ? many(n, 'line') + ' learned' : ''}</span></button></li>`; }).join('')}</ul>` : '<p class="soft">Nothing found.</p>';
}
const listPanel = () => `<input id="find" type="search" autocomplete="off" aria-label="search studies" value="${esc(find)}" placeholder="search studies"><div id="found">${found()}</div>`;

addPage('studies', { tab: 'studies', panel: listPanel, input(e) { if (e.id === 'find') { find = e.value; $('#found').innerHTML = found(); } } });

/* ---------- one study ---------- */
let A = null; // { id, moves, ply, line, back }: back is the address of the page you came from
let openSmall = false, openMore = false;
export const openAnalysis = (id, moves, ply, back) => { A = { id, moves: [...moves], ply, line: null, back }; go('#study-' + id); };
export const openLines = id => { A = null; go('#study-' + id); };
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
function studyUnder() {
  const g = at(A), prev = A.ply % 2 ? rep.pos[key(at(A, A.ply - 1).fen())] : null, note = byId[A.id].checked && prev && prev.m === A.moves[A.ply - 1] ? prev.n : '';
  return `${navRow()}${A.moves.length ? moveList(A) : ''}${note ? `<p>${esc(note)}</p>` : ''}<p class="eng" id="eng"></p>
  <details id="more"${openMore ? ' open' : ''}><summary>more</summary><div id="pvs"></div><div id="exp" class="soft">${remote.auth() ? '' : `Log in with Lichess under <a href="#games">games</a> to see what people around ${esc(cfg.rating)} play here.`}</div><a href="https://lichess.org/analysis/standard/${esc(g.fen().replace(/ /g, '_'))}" target="_blank" rel="noopener">open on Lichess</a></details>`;
}
let token = 0;
function analyseHere() {
  const g = at(A), fen = g.fen(), id = ++token, start = A.ply;
  if (g.isGameOver()) { engine.stop(); return setEval(g.isCheckmate() ? (g.turn() === 'w' ? -9999 : 9999) : 0, g.isCheckmate() ? 'mate' : 'draw'); }
  const put = t => { if (id !== token || here().name !== 'study' || !t.length) return; setEval(t[0][0]); $('#eng').textContent = 'best: ' + numbered(t[0][1], start);
    $('#pvs').innerHTML = t.map(([v, s]) => `<button class="pv" data-pv="${esc(s.join(' '))}"><b>${evalText(v)}</b><span>${esc(numbered(s, start))}</span></button>`).join(''); };
  engine.analyse(fen, { show: put }).catch(() => { const e = $('#eng'); if (e) e.textContent = 'The engine couldn\'t start in this browser.'; });
  if (remote.auth() && openMore) remote.explorer(fen, cfg.rating).then(d => {
    const e = $('#exp'); if (id !== token || !e || !d) return; const sum = d.white + d.draws + d.black;
    e.innerHTML = d.moves.length ? `<p>played around ${esc(cfg.rating)} on Lichess</p>` + d.moves.map(m => { const n = m.white + m.draws + m.black, pc = x => Math.round(x / n * 100), sh = Math.round(n / sum * 100); return `<button class="ex" data-san="${esc(m.san)}" aria-label="${esc(m.san)}, played ${sh}%, White wins ${pc(m.white)}%"><span>${esc(m.san)}</span><span>${sh}%</span><span class="wdl"><i class="w" style="width:${pc(m.white)}%"></i><i class="q" style="width:${pc(m.draws)}%"></i><i class="b" style="width:${pc(m.black)}%"></i></span></button>`; }).join('') : 'No games with this position.';
  }).catch(x => { const e = $('#exp'); if (id === token && e) e.textContent = x.message; });
}

addPage('study', {
  tab: 'studies', path: true, cur: () => A, side: st => st.side,
  open(st) { if (A?.id !== st.id) openLine(st, st.lines[0]); },
  top: backTo, under: studyUnder, panel: studyPanel, after: analyseHere, move: freeMove,
  leave() { token++; engine.stop(); },
  key(e) { if (e.key === 'Escape' && A.back) this.do.back(); },
  do: {
    play() { A.back = null; flashplay.start(A.id); },
    back() { const b = A.back; A = null; go(b); },
  },
  click(d, st) {
    if (d.line) openLine(st, st.lines.find(l => l.id === d.line));
    else if (d.side) { cfg.side[st.id] = d.side; saveCfg(); setSide(st, d.side); flashplay.reset(); board.orient(d.side === 'b'); }
    else if (d.san) { A.moves = [...A.moves.slice(0, A.ply), d.san]; A.ply = A.moves.length; }
    else if (d.pv) { A.moves = [...A.moves.slice(0, A.ply), ...d.pv.split(' ')]; A.ply++; }
    else return;
    show();
  },
  toggle(e) { if (e.id === 'small') openSmall = e.open; if (e.id === 'more' && openMore !== e.open) { openMore = e.open; if (openMore) analyseHere(); } },
  change(e, st) {
    const s = sel(st);
    if (e.dataset.in) { // main lines are in unless you switch them off, smaller ones are out unless you add them
      const l = st.lines.find(l => l.id === e.dataset.in), list = l.small ? 'on' : 'off', put = l.small ? e.checked : !e.checked;
      s[list] = s[list].filter(x => x !== l.id); if (put) s[list].push(l.id);
    } else if (e.id === 'allsmall') s.on = e.checked ? st.lines.filter(l => l.small).map(l => l.id) : [];
    else if (e.id === 'any' || e.id === 'weak') s[e.id] = e.checked;
    else return;
    saveCfg(); flashplay.reset(); show();
  },
});
