// Your favourite studies, the window to choose them in, and the page of one study: the analysis board and the lines. Reply (flashplay.js) is the other half of
// that page: the board stays, and the panel and what's under the board change.
import { key, setSide, numbered, evalText } from './core.js';
import * as remote from './remote.js';
import * as engine from './engine.js';
import { lineIndex, lineTree, percent, ratingsText, realistic, sharedStart } from './explore.js';
import { esc, many, study, studies, byId, sel, choose, cfg, saveCfg, prog, openingName, favourites, favourite, own, saveOwn } from './state.js';
import { $, addPage, here, go, show, at, board, setEval, navRow, moveList, keepSide, focused, icon, arrowOf, backButton, miniBoard, bar } from './ui.js';
import * as stats from './stats.js';
import * as branches from './branches.js';
import { blank, copyOf } from './own.js';
import { like, liked, likes, loadLikes } from './likes.js';
import * as flashplay from './flashplay.js';

/* ---------- what the analysis board and reply share ---------- */
const mainLines = st => st.lines.filter(l => !l.small);
const star = st => { const on = favourites().includes(st.id); return `<button class="star" data-fav="${st.id}" aria-pressed="${on}" aria-label="favourite" title="${on ? 'remove from' : 'add to'} your favourites">${icon('star')}</button>`; };
const heart = id => { const n = likes(id), on = liked(id); return `<button class="like" data-like="${id}" aria-pressed="${on}" aria-label="like${n ? `, ${many(n, 'person likes', 'people like')} this` : ''}" title="like">${icon('heart')}${n ? `<small>${n}</small>` : ''}</button>`; };
const tint = st => st.own?.colour != null ? ` tinted c${st.own.colour}` : '';
// The top of the panel: the study, how much of it you know, and the switch.
export function head(st, mode) {
  const n = prog.share(mainLines(st));
  return `<div class="stack${tint(st)}"><div class="title"><h2>${esc(st.t)}</h2><div class="acts">${star(st)}${st.own ? '' : heart(st.id)}<button class="edit" data-edit="${st.id}" aria-label="${st.own ? 'edit' : 'make your own version'}" title="${st.own ? 'edit' : 'make your own version'}">${icon('pencil')}</button></div></div>
  ${st.own?.about.trim() ? `<p class="soft about">${esc(st.own.about)}</p>` : ''}<div class="known">${bar(n)}<small class="soft">${Math.round(n * 100)}% learned</small></div>
  <div class="switch modes" role="group" aria-label="mode">${[['analyze', 'analysis'], ['play', 'reply']].map(([v, t]) => `<button data-do="${v}" aria-pressed="${v === mode}">${t}</button>`).join('')}</div></div>`;
}
// What you wrote about a position, or the explanation of a checked move.
export const noteAfter = (st, moves, ply) => { if (!ply) return ''; if (st.notes) return st.notes[key(at({ moves, ply }).fen())] || ''; const p = st.rep?.pos[key(at({ moves, ply: ply - 1 }).fen())]; return p && p.m === moves[ply - 1] ? p.n : ''; };
export const marksAt = (st, g) => st.draw?.[key(g.fen())] || [];

/* ---------- choosing the line you play in reply ---------- */
const openSmall = new Set(); // studies with their smaller lines folded out
let openOptions = false;
const lineName = (st, l) => `<span>${esc(l.t)}</span>${l.small && st.checked ? `<small>after ${esc(numbered(l.m.slice(Math.max(0, l.cut - 1), l.cut), Math.max(0, l.cut - 1)))}</small>` : ''}`;
const check = (what, on, text) => `<label class="check"><input type="checkbox" ${what}${on ? ' checked' : ''}>${text}</label>`;
export function linesHtml(st) {
  const s = sel(st), small = st.lines.filter(l => l.small), main = mainLines(st), mix = main.length > 1 && s.lines.length === main.length && main.every(l => s.lines.includes(l));
  const row = l => `<li><button class="item" data-line="${l.id}" aria-pressed="${!mix && s.lines.includes(l)}">${lineName(st, l)}${bar(prog.share([l]))}</button></li>`;
  const parts = st.rep ? st.rep.chapters.map((c, i) => [c.t, main.filter(l => l.ch === i)]).filter(c => c[1].length) : st.parts ? st.parts.map((t, i) => [t, main.filter(l => l.ch === i)]) : [['', main]];
  return `${main.length > 1 ? `<ul><li><button class="item" data-line="*" aria-pressed="${mix}"><span>all lines mixed</span>${bar(prog.share(main))}</button></li></ul>` : ''}
  ${parts.map(([t, l]) => `${t ? `<h3>${esc(t)}</h3>` : ''}<ul>${l.map(row).join('')}</ul>`).join('')}
  ${small.length ? `<details data-small="${st.id}"${openSmall.has(st.id) ? ' open' : ''}><summary>smaller lines (${small.length})</summary><ul>${small.map(row).join('')}</ul></details>` : ''}
  <details id="options"${openOptions ? ' open' : ''}><summary>options</summary>${st.checked ? '' : `<div class="pick" role="group" aria-label="your colour">${[['w', 'white'], ['b', 'black']].map(([v, t]) => `<button data-side="${v}" aria-pressed="${st.side === v}">${t}</button>`).join('')}</div>`}${check('data-opt="any"', s.any, 'also play other sensible replies')}${check('data-opt="weak"', s.weak, 'only lines I get wrong')}</details>`;
}
export const chooseLine = (st, id) => choose(st, { lines: id === '*' ? mainLines(st) : st.lines.filter(l => l.id === id) });
export const setOption = (st, e) => choose(st, { [e.dataset.opt]: e.checked });
export function setColour(st, side) { cfg.side[st.id] = side; saveCfg(); setSide(st, side); board.orient(side === 'b'); }
export function toggled(e) { const id = e.dataset.small; if (id) e.open ? openSmall.add(id) : openSmall.delete(id); if (e.id === 'options') openOptions = e.open; }

/* ---------- your favourites, and the window with all openings ---------- */
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pictures = new Map(); // the first line of a checked study, otherwise the moves that define the opening
function picture(x) {
  if (x.own) { const m = x.own.cover || x.lines[0]?.m || []; return miniBoard(at({ moves: m, ply: m.length }), x.side === 'b'); }
  if (!pictures.has(x.id)) { const m = x.checked ? x.lines[0].m : x.f.v.map(v => v[2].split(' ')).reduce((a, b) => b.length < a.length ? b : a); pictures.set(x.id, miniBoard(at({ moves: m, ply: m.length }), !x.checked && m.length % 2 === 0)); }
  return pictures.get(x.id);
}
function card(id) {
  const st = study(id), n = prog.share(mainLines(st));
  return `<li><button class="card${tint(st)}" data-open="${id}">${picture(st)}<b>${esc(st.t)}</b>${bar(n)}<span>${Math.round(n * 100)}% learned</span></button></li>`;
}
const win = $('#openings-window');
let query = '', sort = 'usual', only = false; // sort: 'usual' (the openings with the most variations first) or 'liked'
const pickCard = (x, mine) => `<li><button class="card${tint(x)}" data-fav="${x.id}" aria-pressed="${mine.includes(x.id)}">${icon('star')}${picture(x)}<b>${esc(x.t)}</b></button>${x.own ? `<button class="edit" data-edit="${x.id}" aria-label="edit" title="edit">${icon('pencil')}</button>` : heart(x.id)}</li>`;
function results() {
  const q = query, mine = favourites(), named = s => !q || plain(s.t).includes(q);
  const hit = studies.filter(s => (!only || liked(s.id)) && (named(s) || s.f?.v.some(v => plain(v[1]).includes(q) || v[0].toLowerCase() === q))); if (sort === 'liked') hit.sort((a, b) => (likes(b.id) ?? +liked(b.id)) - (likes(a.id) ?? +liked(a.id)));
  const yours = only ? [] : own.filter(named), create = q || only ? '' : `<li><button class="card make" data-create>${icon('pencil')}<b>create your own</b></button></li>`;
  return `${create || yours.length ? `<ul class="cards">${create}${yours.map(s => pickCard(s, mine)).join('')}</ul>` : ''}${hit.length ? `<ul class="cards">${hit.map(s => pickCard(s, mine)).join('')}</ul>` : yours.length ? '' : `<p class="soft">${only && !q ? 'You haven\'t liked an opening yet. Press a heart to like one.' : 'Nothing found.'}</p>`}`;
}
const fill = () => { win.querySelector('.scroll').innerHTML = results(); for (const b of win.querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', b.dataset.sort === 'mine' ? only : sort === b.dataset.sort); };
win.addEventListener('click', e => { if (e.target === win || e.target.closest('[data-close]')) win.close(); });
win.addEventListener('input', e => { query = plain(e.target.value.trim()); fill(); });
function openWindow() {
  query = ''; only = false;
  win.innerHTML = `<div class="sheet"><div class="title"><h2>add a study</h2><button class="tool" data-close aria-label="close">${icon('close')}</button><input id="find" type="search" autocomplete="off" aria-label="search openings" placeholder="search openings">
  <div class="sorting"><div class="joined" role="group" aria-label="order"><button data-sort="usual">all</button><button data-sort="liked">most liked</button></div><button class="chip" data-sort="mine">${icon('heart')}liked by me</button></div></div><div class="scroll" tabindex="-1"></div>
  <p class="soft">Only the London System was checked with an engine. The others come from a public list of openings, so not every move in them is good.</p></div>`;
  fill(); win.showModal(); loadLikes().then(() => { if (win.open) fill(); });
}
export function favouriteClicked(d) { // the window stays open and doesn't move
  favourite(d.fav); const b = win.open && win.querySelector(`.card[data-fav="${d.fav}"]`); if (b) b.setAttribute('aria-pressed', favourites().includes(d.fav));
  show();
}
// The buttons with a heart and a pencil, on every page with studies. true if it was one of those.
export const showLikes = () => loadLikes().then(() => { const b = $('#panel .like'); if (b) b.outerHTML = heart(b.dataset.like); }); // the number comes a moment later
export function studyButton(d) {
  if (d.like) { const redraw = () => { for (const b of document.querySelectorAll(`[data-like="${d.like}"]`)) { const same = b === document.activeElement; b.outerHTML = heart(d.like); if (same) document.querySelector(`${win.open ? '#openings-window' : '#panel'} [data-like="${d.like}"]`)?.focus(); } }; like(d.like).then(redraw); redraw(); }
  else if (d.edit) { const st = study(d.edit); win.close(); go('#edit-' + (st.own ? st.id : saveOwn(copyOf(st)).id)); }
  else if (d.create != null) { win.close(); go('#edit-' + saveOwn(blank()).id); }
  else return false;
  return true;
}

addPage('studies', {
  tab: 'studies', panel: () => `<ul class="cards">${favourites().map(card).join('')}<li><button class="card add" data-do="add" aria-label="add a study">${icon('plus')}</button></li></ul>`,
  click(d) { if (d.open) openLines(d.open); else if (d.fav) favouriteClicked(d); else if (d.sort) { if (d.sort === 'mine') only = !only; else sort = d.sort; fill(); } else studyButton(d); },
  leave() { win.close(); }, do: { add: openWindow },
});

/* ---------- one study ---------- */
let A = null; // { id, moves, ply, line, back }: back is the address of the game or puzzle you came from
let V = {}; // about the position on the board: { fen, list, stats, waiting, problem, engine }
let openMore = false, view = 'lines';
export const openAnalysis = (id, moves, ply, back) => { A = { id, moves: [...moves], ply, line: null, back, st: study(id) }; if (back !== '#games') keepSide(); go('#study-' + id); };
export const openLines = id => { A = null; go('#study-' + id); };
function openLine(st, l, ply) { A = { id: st.id, moves: [...l.m], ply, line: l.id, st }; }
function freeMove(m) {
  if (A.moves[A.ply] !== m.san) { A.moves = [...A.moves.slice(0, A.ply), m.san]; if (!A.back) A.line = null; } // the next move of the line keeps the rest of it
  A.ply++; show();
}
const backTo = () => A?.back ? backButton(`back to ${A.back === '#review' ? 'the game' : isPuzzle() ? 'the puzzle' : 'games'}`, 'data-do="back"') : '';
const isPuzzle = () => ['#puzzles', '#rush'].includes(A.back);

const maps = new WeakMap();
const mapOf = st => { if (!maps.has(st)) maps.set(st, { through: lineIndex(st.lines), tree: lineTree(st.lines), start: sharedStart(st.lines) }); return maps.get(st); };
// The names of lines: a selected one first, then main ones, and how many more main lines there are.
function lineNames(st, lines) {
  const chosen = sel(st).lines, main = lines.filter(l => !l.small || chosen.includes(l)), first = main.find(l => chosen.includes(l)) || main[0];
  return first ? { t: first.t, more: main.length - 1, l: first } : null;
}
const nameText = n => esc(n.t) + (n.more > 0 ? ` <small>+${n.more}</small>` : '');
const openingText = (o, family) => !o ? '' : !o.v ? o.t : o.t === family ? o.v : `${o.t}: ${o.v}`;
// Where a move leads if it isn't in a line with a name: the name of the opening.
function leadsTo(st, x) {
  const o = openingName([...A.moves.slice(0, A.ply), x.san]);
  return o?.exact || !x.lines.length ? openingText(o, st.t) : x.lines.length > 1 ? `${x.lines.length} smaller lines` : 'a smaller line';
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
  V.list = V.over ? [] : realistic(g, { ...(isPuzzle() ? {} : { through: mapOf(st).through, selected: sel(st).lines }), stats: V.stats, side: st.side, max: 12 });
  // Under each move the lines it leads to, the one you play in reply first.
  const chosen = sel(st).lines; if (picks.of !== st.id) { picks.of = st.id; picks.mine = null; }
  V.groups = V.list.map(x => { const main = x.lines.filter(l => !l.small || chosen.includes(l)).sort((a, b) => chosen.includes(b) - chosen.includes(a)); return { ...x, items: main.length ? main.map(l => ({ id: l.id, t: l.t })) : [{ id: [...A.moves.slice(0, A.ply), x.san].join(' '), t: leadsTo(st, x) }] }; });
  V.colours = colours();
}
// Which lines have a colour, and with it an arrow: { id: number }. Until you press one it's only the most played line. A line you
// pressed keeps its colour while you step through the moves. Where none of yours is possible, it's the most played one again.
const picks = { of: null, mine: null }, COLOURS = 8; // as many as --line-... in theme.css
function colours() {
  const mine = picks.mine, now = V.groups.flatMap(g => g.items.map(i => i.id));
  return mine && (!mine.size || now.some(id => mine.has(id))) ? mine : new Map(V.groups.slice(0, 1).map(g => [g.items[0].id, 0]));
}
function pick(id) {
  const m = new Map(V.colours); if (!m.delete(id)) { const used = [...m.values()]; let n = 0; while (used.includes(n) && n < COLOURS - 1) n++; m.set(id, n); }
  picks.mine = m;
}
const linesView = () => view === 'lines' && !A.back;
function arrowsHere() {
  if (V.groups.length && !linesView()) return V.list.slice(0, 5).map(x => ({ from: x.from, to: x.to, san: x.san, ...(V.stats?.all ? { w: .09 + .14 * Math.sqrt(x.share || 0), o: .45 + .55 * Math.min(1, (x.share || 0) / .4) } : { w: .15, o: x.sel || x.must ? 1 : .6 }) })).sort((a, b) => a.w - b.w);
  // one for each coloured line, side by side where they play the same move
  if (V.groups.length) return V.groups.flatMap(g => { const on = g.items.filter(i => V.colours.has(i.id)), gap = Math.min(.17, .7 / on.length); return on.map((i, n) => ({ from: g.from, to: g.to, san: g.san, cls: 'c' + V.colours.get(i.id), w: on.length > 1 ? gap * .7 : .16, side: (n - (on.length - 1) / 2) * gap })); });
  return V.waiting ? [] : (V.engine || []).map(([, [san]], i) => ({ ...arrowOf(V.fen, san), san, cls: 'eng', w: i ? .11 : .16, o: i ? .6 : 1 }));
}
// The tab with lines: every line that is still possible, those with the most played next move on top. Pressing one shows its arrow.
function lineRows(g) {
  const pc = percent(V.stats, g.san);
  return g.items.map(x => { const c = V.colours.get(x.id); return `<li><button class="ln${c == null ? '' : ' c' + c}" data-pick="${esc(x.id)}" aria-pressed="${c != null}"><i></i><span>${esc(x.t)}</span><small>${esc(numbered([g.san], A.ply))}</small>${pc ? `<small class="often">${esc(pc)}</small>` : ''}</button></li>`; }).join('');
}
// The tab with moves: each move with how often it's played. Pressing one plays it.
function moveRow(g) {
  const pc = percent(V.stats, g.san), share = V.stats?.all ? Math.max(g.share || 0, .004) : 0, more = g.items.length - 1;
  return `<li><button class="mv" data-san="${esc(g.san)}" aria-label="play ${esc(g.san)}${pc && `, played ${pc}`}, ${esc(g.items[0].t)}"><b>${esc(numbered([g.san], A.ply))}</b><span class="to">${esc(g.items[0].t)}${more ? ` <small>+${more}</small>` : ''}</span>${pc ? `<span class="often">${esc(pc)}</span><span class="played"><i style="width:${share * 100}%"></i></span>` : ''}</button></li>`;
}
function movesHtml(st) {
  const line = (san, pc, to, said) => `<li><button class="mv" data-san="${esc(san)}" aria-label="${esc([san, ...said].filter(Boolean).join(', '))}"><b>${esc(san)}</b><span class="to">${to}</span><span class="often">${esc(pc)}</span></button></li>`;
  let list = '', foot = '';
  if (V.over) list = `<p class="soft">${at(A).isCheckmate() ? 'checkmate' : 'draw'}</p>`;
  else if (V.groups.length) list = `<ul>${V.groups.map(linesView() ? lineRows : moveRow).join('')}</ul>`;
  else if (V.engine && !V.waiting) list = `<ul>${V.engine.map(([v, [san]]) => line(san, evalText(v), '<em>engine</em>', ['engine', evalText(v)])).join('')}</ul>`;
  else list = '<p class="soft">looking for moves</p>';
  if (V.over) foot = ''; else if (V.stats) foot = V.stats.all ? `<p class="soft">${V.stats.all.toLocaleString('en')} Lichess games, ${ratingsText(V.stats.group)}</p>` : '<p class="soft">no Lichess games with this position</p>';
  else if (V.problem) foot = `<p class="soft">${esc(V.problem)}</p>`;
  else if (!V.waiting) foot = '<div class="login"><p class="soft">a Lichess login shows how often moves are played</p><button data-do="peopleLogin">log in</button></div>';
  return whereHtml(st) + list + foot;
}
function studyPanel(st) {
  look(st);
  if (A.back) return `<h2>analysis</h2><div id="view">${movesHtml(st)}</div>`; // a game or a puzzle, not this study
  return `${head(st, 'analyze')}<div class="row"><div class="switch" role="group" aria-label="what to show">${['lines', 'moves'].map(v => `<button data-view="${v}" aria-pressed="${view === v}">${v}</button>`).join('')}</div><button class="press" data-do="branches">${icon('tree')}branches</button></div><div id="view">${movesHtml(st)}</div>`;
}
function studyUnder() {
  const g = at(A), note = noteAfter(byId[A.id], A.moves, A.ply);
  return `${navRow()}${A.moves.length ? moveList(A) : ''}${note ? `<p>${esc(note)}</p>` : ''}
  <details id="more"${openMore ? ' open' : ''}><summary>more</summary><div id="pvs"></div><a href="https://lichess.org/analysis/standard/${esc(g.fen().replace(/ /g, '_'))}" target="_blank" rel="noopener">open on Lichess</a></details>`;
}
let token = 0, timer = 0;
// New statistics or engine moves for the same position: only the list and the arrows change, so nothing you're doing is interrupted.
function refresh(st) {
  look(st); board.point(arrowsHere()); const e = $('#view'), same = focused(), h = movesHtml(st);
  if (e && e.dataset.was !== h) { e.innerHTML = h; e.dataset.was = h; if (same) (e.querySelector(same) || (same.startsWith('[data-san') ? e.querySelector('[data-san]') : null))?.focus({ preventScroll: true }); }
}
function analyseHere(st) {
  if (!V.seen) { V.seen = true; const e = $('#view'); if (e) e.scrollTop = 0; } // another position, so start at the top of the list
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
const point = e => { const san = here().name === 'study' && e.type !== 'pointerleave' && e.type !== 'focusout' && e.target.closest('[data-san]')?.dataset.san; for (const a of document.querySelectorAll('#arrows>g')) a.classList.toggle('on', !!san && a.dataset.arrow === san); };
for (const t of ['pointerover', 'pointerleave', 'focusin', 'focusout']) $('#panel').addEventListener(t, point);

addPage('study', {
  tab: 'studies', path: true, cur: () => A, side: st => st.side,
  marks: () => marksAt(byId[A.id], at(A)),
  open(st) { if (!st.lines.length) { go('#edit-' + st.id); return true; } if (A?.id !== st.id || !A.back && A.st !== st) { A = null; showLikes(); } if (!A) openLine(st, sel(st).lines[0], mapOf(st).start); }, // where the study's lines begin to differ
  top: backTo, under: studyUnder, panel: studyPanel, after: analyseHere, move: freeMove, arrows: arrowsHere,
  leave() { branches.close(); token++; clearTimeout(timer); engine.stop(); },
  key(e) { if (e.key === 'Escape' && A.back) this.do.back(); },
  do: {
    play() { keepSide(); flashplay.resumeOrStart(A.id); }, analyze() {}, branches() { const st = study(A.id); branches.open(st, mapOf(st).tree, A); }, peopleLogin() { remote.login().catch(() => {}); },
    back() { const b = A.back; A = null; if (b !== '#games') keepSide(); go(b); },
  },
  click(d, st) {
    if (d.san) return freeMove(d);
    if (d.fav) return favouriteClicked(d);
    if (studyButton(d)) return;
    if (d.pick) pick(d.pick);
    else if (d.view) view = d.view;
    else if (d.node) { const t = branches.target(d.node); if (!t) return; branches.close(); Object.assign(A, t); }
    else if (d.pv) { A.moves = [...A.moves.slice(0, A.ply), ...d.pv.split(' ')]; A.ply++; }
    else return;
    show();
  },
  toggle(e) { if (e.id === 'more') openMore = e.open; },
});
