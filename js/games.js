// Importing games, the list of games, and the Stockfish review of one game.
import { Chess, review, winPct, numbered, isBad, isKey, openingStats } from './core.js';
import * as remote from './remote.js';
import * as engine from './engine.js';
import { esc, many, LONDON, cfg, saveCfg, save, db, setGames, opening } from './state.js';
import { $, addPage, here, go, show, step, at, arrowOf, setEval, moveList, say, messageLine, board, icon, iconButton, stepBar } from './ui.js';
import { openAnalysis } from './studies.js';
import { peopleOpen, peopleButton, peopleBox, togglePeople, loadPeople } from './people.js';

/* ---------- list ---------- */
let shownGames = 12, shownOpenings = 12, side = '', by = 'n', sure = false, importing = false; // importing: the form is folded out above your games
let findGame = null, findOpening = null, filterOpen = false; // null: that search field is closed
const RESULTS = { 1: ['won', '+'], 0: ['lost', '−'], .5: ['draw', '='] };
const resultOf = g => RESULTS[g.score]?.[0] || 'unfinished';
const resultIcon = g => `<span class="res ${resultOf(g)}" role="img" aria-label="${resultOf(g)}" title="${resultOf(g)}">${RESULTS[g.score]?.[1] || '…'}</span>`;
const date = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const player = (name, elo) => `<span class="name" title="${esc(name)}">${esc(name)}</span>${elo ? ` <small>(${esc(elo)})</small>` : ''}`;
const has = (q, ...texts) => texts.some(t => String(t || '').toLowerCase().includes(q.trim().toLowerCase()));
const searchField = (id, v, label) => v == null ? '' : `<input id="${id}" type="search" autocomplete="off" aria-label="${label}" placeholder="${label}" value="${esc(v)}">`;

// Your accuracy in a game that was reviewed, from the saved review.
const accs = {};
function accuracy(g) {
  const e = db.reviews[g.id]; if (!e || e.length <= g.moves.length) return null;
  try { return accs[g.id] ??= judged({ evals: e, moves: g.moves })[g.side].acc; } catch { return null; }
}
function gameRows() {
  const hits = db.games.map((g, i) => [g, i]).filter(([g]) => !findGame || has(findGame, g.opp, g.op, date(g.t), resultOf(g), g.speed));
  if (!hits.length) return '<p class="soft">No games found.</p>';
  return `<ul>${hits.slice(0, shownGames).map(([g, i]) => {
    const two = [player('you', g.mine), player(g.opp, g.elo)]; if (g.side === 'b') two.reverse(); // White on top, as on chess.com
    const acc = accuracy(g);
    return `<li><button class="game" data-game="${i}"><span class="speed" title="${esc(g.speed || '')}">${icon(g.speed)}</span><span class="two-players"><span class="pl w">${two[0]}</span><span class="pl b">${two[1]}</span></span><span class="what"><span>${esc(g.op || '')}</span><small>${date(g.t)}${acc == null ? '' : ` <b class="accuracy">${Math.round(acc)}%<span> accuracy</span></b>`}</small></span>${resultIcon(g)}</button></li>`;
  }).join('')}</ul>${hits.length > shownGames ? '<button class="bare" data-do="more">show more</button>' : ''}`;
}
function openingRows() {
  const hits = openingStats(db.games, side, by).filter(o => !findOpening || has(findOpening, o.name));
  if (!hits.length) return '<p class="soft">No openings found.</p>';
  return `<ul>${hits.slice(0, shownOpenings).map(o => `<li><p class="op">${esc(o.name)}<span>${many(o.n, 'game')}</span><b>${o.win}%</b></p></li>`).join('')}</ul>${hits.length > shownOpenings ? '<button class="bare" data-do="moreOpenings">show more</button>' : ''}`;
}
const pick = (label, name, now, options) => `<div class="pick" role="group" aria-label="${label}">${options.map(([v, t]) => `<button data-${name}="${v}" aria-pressed="${now === v}">${t}</button>`).join('')}</div>`;
function gamesView() {
  const n = db.games.length;
  if (!n) return `<h2>games</h2>${messageLine('err')}<p class="soft">Fill in your name on chess.com, Lichess or both. You don't have to log in.</p>${importForm()}`;
  return `${messageLine('err')}${importing ? `<div class="card" id="importCard">${importForm()}</div>` : ''}<div id="games" class="card"><div class="head"><h2>games</h2><button class="press" data-do="import" aria-expanded="${importing}">${icon('load')}import</button>${iconButton('search', 'findGame', 'search games', findGame != null)}</div>${searchField('fg', findGame, 'opponent, opening or result')}<div id="gl">${gameRows()}</div></div>
  <div id="openings"><div class="head"><h3>openings you played</h3>${iconButton('search', 'findOpening', 'search openings', findOpening != null)}<div class="menu">${iconButton('filter', 'filter', 'filter and sort', filterOpen)}${filterOpen ? `<div class="pop">${pick('your colour', 'colour', side, [['', 'both colours'], ['w', 'white'], ['b', 'black']])}${pick('order', 'by', by, [['n', 'most played'], ['win', 'win %']])}</div>` : ''}</div></div>${searchField('fo', findOpening, 'search openings')}<div id="ol">${openingRows()}</div></div>`;
}
// A click anywhere else closes the filter.
addEventListener('click', e => { if (filterOpen && !e.target.closest('.menu')) { filterOpen = false; if (here().name === 'games' && e.target.isConnected && !e.target.closest('button,a,input')) show(); } });

/* ---------- import ---------- */
let openImport = false;
function importForm() {
  const a = remote.auth(), n = db.games.length;
  return `<form id="imp"><div class="two"><label>chess.com username<input id="u1" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(cfg.user)}"></label><label>lichess username<input id="u2" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(cfg.liUser)}"></label></div>
    <button class="go fit" id="run">import games</button>
    <details id="importMore"${openImport || sure ? ' open' : ''}><summary>more</summary><label>period<select id="mo">${[[1, 'last month'], [3, 'last 3 months'], [6, 'last 6 months'], [12, 'last 12 months']].map(([v, t]) => `<option value="${v}"${v === cfg.months ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    ${a ? `<button type="button" class="bare" data-do="logout">log out ${esc(a.name)}</button>` : '<button type="button" class="bare" data-do="login">log in with lichess</button>'}
  <details id="paste"><summary>paste a PGN</summary><label>one or more games<textarea id="pgn" rows="6"></textarea></label><label>your name in those games<input id="pu" value="${esc(cfg.user)}"></label><button type="button" data-do="pgn">add</button></details>
  ${!n ? '' : sure ? `<div class="stack"><p class="err" role="alert">This removes ${n === 1 ? 'your game and its review' : `all ${n} games and their reviews`} from this browser. You can't undo it.</p><div class="row"><button type="button" class="bare err" data-do="forget">yes, remove them</button><button type="button" class="bare" data-do="keep">keep them</button></div></div>` : '<button type="button" class="bare err fit" data-do="forget">remove all games</button>'}</details></form>`;
}
// Games are saved with the name of their opening, so this only takes time once.
function nameOpenings(list) { const todo = list.filter(g => g.op == null); todo.forEach(g => { g.op = opening(g.moves).name; }); return todo.length; }
/* ---------- review of one game ---------- */
let R = null; // { g, moves, ply, evals, r }
let openKinds = false;
const judged = q => review(q.evals, q.moves, opening(q.moves).book);
function openGame(g) { engine.stop(); R = { g, moves: g.moves, ply: g.moves.length, evals: db.reviews[g.id] || [], r: null }; if (R.evals.length > g.moves.length) { R.r = judged(R); R.ply = 0; } go('#review'); }
// One short search per position, on a few engines at once. What's found is kept in order, so a review you leave goes on where it was.
async function runReview() {
  const q = R; if (q.r) return; q.stop?.abort(); const { signal } = q.stop = new AbortController();
  const g = new Chess(), fens = [g.fen()], ready = {}; q.moves.forEach(m => { g.move(m); fens.push(g.fen()); });
  const last = new Chess(fens.at(-1)); if (last.isGameOver()) ready[fens.length - 1] = [last.isCheckmate() ? (last.turn() === 'w' ? -10000 : 10000) : 0, null];
  const first = q.evals.length, todo = fens.slice(first, ready[fens.length - 1] ? -1 : undefined);
  const count = () => { while (ready[q.evals.length]) q.evals.push(ready[q.evals.length]); const n = first + Object.keys(ready).length, b = $('#prog'); if (b) { b.value = n; $('#pn').textContent = `move ${Math.min(Math.ceil(n / 2), Math.ceil(q.moves.length / 2))} of ${Math.ceil(q.moves.length / 2)}`; } };
  try { await engine.all(todo, { ms: 300, lines: 2, depth: 18, signal, found(i, t) { ready[first + i] = [t[0][0], t[0][1][0], t[1]?.[0] ?? null]; count(); } }); } catch { q.fail = true; return R === q && show(); }
  if (R !== q || signal.aborted) return; count();
  q.r = judged(q); q.ply = 0; db.reviews[q.g.id] = q.evals; for (const k of Object.keys(db.reviews).slice(0, -150)) delete db.reviews[k]; save('reviews', db.reviews);
  if (here().name === 'review') show();
}
const leaveGame = m => openAnalysis(LONDON, [...R.moves.slice(0, R.ply), m.san], R.ply + 1, '#review');
const said = { brilliant: 'brilliant: a sacrifice that works', great: 'a great move, the only good one here', best: 'the best move', excellent: 'excellent', good: 'good', book: 'a known opening move', inaccuracy: 'an inaccuracy', mistake: 'a mistake', miss: 'a miss: a chance let go', blunder: 'a blunder' };
// The marks for the kinds of moves: white shapes on a coloured disc.
const bang = x => `<path d="M${x} 5.8v7.6"/><circle cx="${x}" cy="17.6" r="1.2"/>`, ask = x => `<path d="M${x - 2.7} 8.7a2.75 2.75 0 1 1 4.3 2.3c-1.1.8-1.6 1.3-1.6 2.6"/><circle cx="${x}" cy="17.6" r="1.2"/>`;
const SIGNS = {
  brilliant: '<path class="full" d="M7.6 5.5h8.8L20 10l-8 9.5L4 10z"/><path class="cut" d="M4.6 10h14.8M9 10l3 8M15 10l-3 8M9 10l3-4 3 4"/>', great: bang(12),
  best: '<path class="full" d="M12 4.2l2.4 5 5.4.7-4 3.7 1 5.4-4.8-2.6L7.2 19l1-5.4-4-3.7 5.4-.7z"/>', excellent: '<path d="M4.5 12.5l3.5 3.7 6-7.4M11.5 15.7l.6.5 7-8.4"/>', good: '<path d="M6.5 12.5l4 4 7.5-8.7"/>',
  book: '<path class="full" d="M4 6.5c3-.9 5.5-.6 7.3.7v11c-1.8-1.2-4.3-1.5-7.3-.7zM20 6.5c-3-.9-5.5-.6-7.3.7v11c1.8-1.2 4.3-1.5 7.3-.7z"/>',
  inaccuracy: ask(9) + bang(16), mistake: ask(12), miss: '<path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/>', blunder: ask(8.3) + ask(16),
};
for (const k in SIGNS) SIGNS[k] = `<svg viewBox="0 0 24 24">${SIGNS[k]}</svg>`;
const sign = k => `<span class="sign k ${k}" aria-hidden="true">${SIGNS[k]}</span>`;
const other = c => c === 'w' ? 'b' : 'w';
// The name bar above or below the board: whoever sits at that side.
function bar(up) {
  const c = (board.flipped ? 'b' : 'w') === 'w' === up ? 'b' : 'w', g = R.g, mine = c === g.side;
  return `<p class="who pl ${c}">${mine ? player('you', g.mine) : player(g.opp, g.elo)}${g.score == null ? '' : `<span class="soft">${(mine ? g.score : 1 - g.score) === .5 ? '½' : mine ? g.score : 1 - g.score}</span>`}</p>`;
}
// The best move only shows by itself after a bad one; otherwise there's a button for it.
const tip = m => m.best && m.best !== m.san && (isBad(m.kind) || R.tip === R.ply);
// Goes to the first such move after `from`, and starts again at the beginning after the last one.
function jump(such, from = R.ply) { const l = R.r.moves.map((x, i) => such(x) ? i + 1 : 0).filter(Boolean); if (l.length) step(l.find(p => p > from) || l[0]); return l.length; }
function reviewPanel() {
  const { g, r } = R, me = g.side;
  const head = `<div class="head"><button class="press back" data-go="#games" aria-label="back to games">${icon('left')}</button><h2>game review</h2>${/^https:/.test(g.url) ? `<a class="soft" href="${esc(g.url)}" target="_blank" rel="noopener">original</a>` : ''}</div>`;
  if (R.fail) return head + '<p class="err">The engine couldn\'t start in this browser.</p>';
  if (!r) return `${head}<div class="stack"><progress id="prog" max="${R.moves.length + 1}" value="${R.evals.length}"></progress><p class="soft" id="pn">analyzing</p></div>${moveList(R, () => '', 'whole')}`;
  const m = R.ply ? r.moves[R.ply - 1] : null, word = (k, t) => `<span class="k ${k}">${t}</span>`;
  const line = k => { const n = r.w[k] + r.b[k]; return `<button class="kind" data-kind="${k}" aria-pressed="${R.kind === k}"${n ? '' : ' disabled'} title="${n ? 'go to the first one' : 'none in this game'}">${word(k, k)}<span class="k ${k}">${r[me][k]}</span>${sign(k)}<span class="k ${k}">${r[other(me)][k]}</span></button>`; };
  const row = (t, f) => `<span>${t}</span>${f(r[me])}<i></i>${f(r[other(me)])}`;
  return `${head}
  <p class="say">${m ? `${sign(m.kind)}<span>${word(m.kind, esc(numbered([m.san], R.ply - 1)))} is ${said[m.kind]}${tip(m) ? `. Best was ${word('best', esc(m.best))}.` : '.'}</span>${m.best && m.best !== m.san && !tip(m) ? '<button class="bare tiny" data-do="best">show best move</button>' : ''}` : '<span class="soft">Step through the game, or jump to the key moments.</span>'}</p>
  <svg id="graph" role="img" aria-label="evaluation during the game"></svg>
  ${peopleOpen() ? `<div class="slot">${peopleBox()}</div>` : `<div class="slot acc"><span></span><span>you</span><i></i><span title="${esc(g.opp)}">${esc(g.opp)}</span>${row('accuracy', x => `<strong>${x.acc?.toFixed(1) ?? '-'}</strong>`)}${r.w.like || r.b.like ? row('<span title="A rough guess from how much each move cost">played like</span>', x => `<span>${x.like ?? '-'}</span>`) : ''}
    ${['brilliant', 'great', 'best', 'mistake', 'blunder'].map(line).join('')}${openKinds ? ['excellent', 'good', 'book', 'inaccuracy', 'miss'].map(line).join('') : ''}</div>`}
  <div class="tools">${peopleButton()}${peopleOpen() ? '' : `<button class="unfold" data-do="kinds" aria-expanded="${openKinds}" aria-label="${openKinds ? 'fewer' : 'all'} kinds of moves">${icon('down')}</button>`}</div>
  <div class="next"><button class="go" data-do="moment">next key moment</button>${R.kind ? `<button class="go kind-next ${R.kind}" data-do="nextKind" aria-label="next ${R.kind} move">next ${sign(R.kind)}</button>` : ''}</div>
  ${moveList(R, i => 'k ' + r.moves[i].kind, 'whole')}`;
}
function graph() {
  const s = $('#graph'); if (!s || !R.r) return;
  const w = s.clientWidth, h = s.clientHeight, n = R.evals.length - 1, x = i => i / n * w, y = i => h - winPct(R.evals[i][0]) / 100 * h; s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.innerHTML = `<path class="white" d="M0 ${h}${R.evals.map((_, i) => `L${x(i).toFixed(1)} ${y(i).toFixed(1)}`).join('')}L${w} ${h}Z"/><line class="middle" x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}"/>${R.r.moves.map((m, i) => isKey(m.kind) ? `<circle class="k ${m.kind}" cx="${x(i + 1)}" cy="${Math.max(5, Math.min(h - 5, y(i + 1)))}" r="4"/>` : '').join('')}<line class="now" x1="${x(R.ply)}" x2="${x(R.ply)}" y1="0" y2="${h}"/>`;
  s.onclick = e => step((e.clientX - s.getBoundingClientRect().left) / w * n + .5 | 0);
}
new ResizeObserver(() => { if (here().name === 'review') graph(); }).observe($('#panel'));

function add(list) { nameOpenings(list); const by = new Map(db.games.map(g => [g.id, g])); list.forEach(g => by.set(g.id, g)); setGames([...by.values()].sort((a, b) => b.t - a.t).slice(0, 2000)); importing = false; say(); go('#games'); }
async function importGames() {
  cfg.user = $('#u1').value.trim(); cfg.liUser = $('#u2').value.trim(); cfg.months = +$('#mo').value; saveCfg();
  if (!cfg.user && !cfg.liUser) return say('Fill in at least one username.');
  $('#run').disabled = true; const got = [], bad = [];
  for (const [u, f, n] of [[cfg.user, remote.chessCom, 'Chess.com'], [cfg.liUser, remote.lichess, 'Lichess']]) if (u) {
    try { got.push(...await f(u, cfg.months, say)); } catch (x) { bad.push(x instanceof TypeError ? `Couldn't reach ${n}. Check your connection and try again.` : x.message); }
  }
  if (got.length) add(got); else if (!bad.length) bad.push('No games in that period.');
  say(bad.join(' ')); const r = $('#run'); if (r) r.disabled = false;
}

addPage('games', {
  tab: 'games', panel: gamesView,
  enter() { if (nameOpenings(db.games)) save('games', db.games); }, leave() { filterOpen = sure = importing = false; },
  submit(e) { if (e.id === 'imp') importGames(); }, toggle(e) { if (e.id === 'importMore') openImport = e.open; },
  input(e) { if (e.id === 'fg') { findGame = e.value; $('#gl').innerHTML = gameRows(); } if (e.id === 'fo') { findOpening = e.value; $('#ol').innerHTML = openingRows(); } },
  do: {
    import() { importing = !importing; show(); if (importing) $('#u1').focus(); },
    async login() { try { await remote.login(); } catch { say('Login only works over https or on localhost.'); } },
    async logout() { await remote.logout(); show(); },
    keep() { sure = false; show(); },
    forget() { if (!sure) { sure = true; return show(); } sure = false; setGames([]); db.reviews = {}; save('reviews', null); show(); },
    pgn() { const g = remote.fromPgn($('#pgn').value, $('#pu').value); g.length ? add(g) : say('No games found in that text.'); },
    more() { shownGames += 20; show(); },
    moreOpenings() { shownOpenings += 20; show(); },
    findGame() { findGame = findGame == null ? '' : null; show(); $('#fg')?.focus(); },
    findOpening() { findOpening = findOpening == null ? '' : null; show(); $('#fo')?.focus(); },
    filter() { filterOpen = !filterOpen; show(); },
  },
  click(d) {
    if (d.game) openGame(db.games[+d.game]);
    if (d.colour != null) { side = d.colour; show(); }
    if (d.by) { by = d.by; show(); }
  },
});
addPage('import', { panel: () => '', open() { importing = true; location.replace('#games'); return true; } }); // the old address
addPage('review', {
  tab: 'games', ready: () => !!R, cur: () => R, side: () => R.g.side,
  above: () => bar(true), under: () => bar(false) + stepBar(), panel: reviewPanel,
  after() {
    graph(); loadPeople(at(R).fen()); const e = R.evals[R.ply]; if (e) setEval(e[0]);
    const l = $('.whole'), c = l?.querySelector('[aria-current]'); if (l) l.scrollTop = c ? c.offsetTop - l.offsetTop - l.clientHeight / 2 : 0;
  },
  badge() { const m = R.r && R.ply && R.r.moves[R.ply - 1]; return m ? { sq: m.m.to, cls: 'sign k ' + m.kind, html: SIGNS[m.kind] } : null; },
  move: leaveGame,
  click(d) { if (d.san) leaveGame(d); if (d.kind) { R.kind = d.kind; jump(x => x.kind === R.kind, 0); } },
  // The move that was played, in the colour of its kind, and the best move if that was another one.
  arrows() {
    const m = R.r && R.ply && R.r.moves[R.ply - 1]; if (!m) return [];
    const fen = at(R, R.ply - 1).fen(), arrow = (san, kind) => ({ ...arrowOf(fen, san), cls: 'k ' + kind });
    return [...(tip(m) ? [arrow(m.best, 'best')] : []), arrow(m.san, m.kind)];
  },
  enter() { if (!R.r) runReview(); }, leave() { R.stop?.abort(); engine.stop(); },
  do: {
    moment() { R.kind = null; jump(x => isKey(x.kind)) || show(); },
    nextKind() { jump(x => x.kind === R.kind); },
    people: togglePeople, peopleLogin() { remote.login('#games').catch(() => {}); }, // the open game is gone after logging in
    best() { R.tip = R.ply; show(); },
    kinds() { openKinds = !openKinds; show(); },
  },
});
