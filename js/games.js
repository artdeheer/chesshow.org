// Importing games, the list of games, and the Stockfish review of one game.
import { Chess, review, winPct, numbered, isBad, openingStats } from './core.js';
import * as remote from './remote.js';
import * as engine from './engine.js';
import { esc, many, LONDON, cfg, saveCfg, save, db, setGames, opening } from './state.js';
import { $, addPage, here, go, show, step, at, arrowOf, setEval, navRow, moveList, say, messageLine } from './ui.js';
import { openAnalysis } from './studies.js';

/* ---------- list and import ---------- */
let shownGames = 10, shownOpenings = 10, side = '', by = 'n', sure = false;
const resultOf = g => g.score === 1 ? 'won' : g.score === 0 ? 'lost' : g.score === .5 ? 'draw' : 'unfinished';
const date = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const pick = (label, name, now, options) => `<div class="pick" role="group" aria-label="${label}">${options.map(([v, t]) => `<button data-${name}="${v}" aria-pressed="${now === v}">${t}</button>`).join('')}</div>`;
function openingsPart() {
  const list = openingStats(db.games, side, by), theirs = db.report?.theirs || [];
  return `<div id="openings"><h3>openings you played</h3><div class="row">${pick('your colour', 'colour', side, [['', 'all'], ['w', 'white'], ['b', 'black']])}${pick('order', 'by', by, [['n', 'most played'], ['win', 'win %']])}</div>
  <ul class="long">${list.slice(0, shownOpenings).map(o => `<li><p class="item">${esc(o.name)}<span>${many(o.n, 'game')}, ${o.win}% won</span></p></li>`).join('')}</ul>${list.length > shownOpenings ? '<button class="bare" data-do="moreOpenings">show more</button>' : ''}
  ${theirs.length ? `<details><summary>replies the London study doesn't have</summary><ul>${theirs.slice(0, 8).map((x, i) => `<li class="long"><button class="item" data-theirs="${i}">Black played ${esc(x.san)}<span>after ${esc(numbered(x.moves.slice(-3), Math.max(0, x.moves.length - 3)))} in ${many(x.n, 'game')}, ${Math.round(x.pts / x.n * 100)}% score</span></button></li>`).join('')}</ul></details>` : ''}</div>`;
}
function gamesView() {
  const a = remote.auth(), games = db.games;
  const form = `<form id="imp"><div class="two"><label>chess.com username<input id="u1" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(cfg.user)}"></label><label>lichess username<input id="u2" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(cfg.liUser)}"></label></div>
    <label>period<select id="mo">${[[1, 'last month'], [3, 'last 3 months'], [6, 'last 6 months'], [12, 'last 12 months']].map(([v, t]) => `<option value="${v}"${v === cfg.months ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <div class="row"><button class="go" id="run">import games</button>${a ? `<button type="button" class="bare" data-do="logout">log out ${esc(a.name)}</button>` : '<button type="button" class="bare" data-do="login">log in with lichess</button>'}</div></form>
    <details id="paste"><summary>paste a PGN</summary><label>one or more games<textarea id="pgn" rows="6"></textarea></label><label>your name in those games<input id="pu" value="${esc(cfg.user)}"></label><button data-do="pgn">add</button></details>`;
  if (!games.length) return `<h2>import your games</h2>${messageLine('err')}<div>${form}</div>`;
  return `<h2>games</h2>${messageLine('err')}<details id="again"><summary class="go">import more games</summary>${form}</details>
  <div id="games"><h3>pick a game to analyze</h3><ul>${games.slice(0, shownGames).map((g, i) => `<li><button class="item" data-game="${i}">${esc(g.opp)}${g.elo ? ` (${esc(g.elo)})` : ''}<span>${g.side === 'w' ? 'white' : 'black'}, ${resultOf(g)}, ${date(g.t)}</span></button></li>`).join('')}</ul>${games.length > shownGames ? '<button class="bare" data-do="more">show more</button>' : ''}</div>
  ${openingsPart()}
  ${sure ? `<div class="stack"><p class="err" role="alert">This removes ${games.length === 1 ? 'your game and its review' : `all ${games.length} games and their reviews`} from this browser. You can't undo it.</p><div class="row"><button class="bare err" data-do="forget">yes, remove them</button><button class="bare" data-do="keep">keep them</button></div></div>` : '<button class="bare err fit" data-do="forget">remove all games</button>'}`;
}
// Games are saved with the name of their opening, so this only takes time once.
function nameOpenings(list) { const todo = list.filter(g => g.op == null); todo.forEach(g => { g.op = opening(g.moves).name; }); return todo.length; }
/* ---------- review of one game ---------- */
let R = null; // { g, moves, ply, evals, r }
let openKinds = false;
const judged = q => review(q.evals, q.moves, opening(q.moves).book);
function openGame(g) { engine.stop(); R = { g, moves: g.moves, ply: g.moves.length, evals: db.reviews[g.id] || [], r: null, run: 0 }; if (R.evals.length > g.moves.length) { R.r = judged(R); R.ply = 0; } go('#review'); }
// One short search per position, so a normal game takes about half a minute.
async function runReview() {
  const q = R, id = ++q.run; if (q.r) return;
  const g = new Chess(), fens = [g.fen()]; q.moves.forEach(m => { g.move(m); fens.push(g.fen()); });
  try {
    for (let i = q.evals.length; i < fens.length; i++) {
      const p = new Chess(fens[i]);
      if (p.isGameOver()) q.evals[i] = [p.isCheckmate() ? (p.turn() === 'w' ? -10000 : 10000) : 0, null];
      else { const t = await engine.analyse(fens[i], { ms: 300, lines: 2 }); if (R !== q || q.run !== id || !t) return; q.evals[i] = [t[0][0], t[0][1][0], t[1]?.[0] ?? null]; }
      const b = $('#prog'); if (b) { b.value = i + 1; $('#pn').textContent = `move ${Math.ceil(i / 2)} of ${Math.ceil(q.moves.length / 2)}`; }
    }
  } catch { q.fail = true; return show(); }
  q.r = judged(q); q.ply = 0; db.reviews[q.g.id] = q.evals; for (const k of Object.keys(db.reviews).slice(0, -40)) delete db.reviews[k]; save('reviews', db.reviews);
  if (here().name === 'review') show();
}
const leaveGame = m => openAnalysis(LONDON, [...R.moves.slice(0, R.ply), m.san], R.ply + 1, '#review');
const said = { brilliant: 'brilliant: a sacrifice that works', great: 'a great move, the only good one here', best: 'the best move', excellent: 'excellent', good: 'good', book: 'a known opening move', inaccuracy: 'an inaccuracy', mistake: 'a mistake', miss: 'a miss: your opponent\'s mistake went unpunished', blunder: 'a blunder' };
function reviewPanel() {
  const { g, r } = R, me = g.side;
  const head = `<div class="stack"><h2>${esc(g.opp)}</h2><p class="soft">you were ${me === 'w' ? 'white' : 'black'} and ${g.score === .5 ? 'drew' : g.score == null ? "didn't finish" : resultOf(g)}${/^https:/.test(g.url) ? `. <a href="${esc(g.url)}" target="_blank" rel="noopener">original game</a>` : ''}</p></div>`;
  if (R.fail) return head + '<p class="err">The engine couldn\'t start in this browser.</p>';
  if (!r) return `${head}<div class="stack"><progress id="prog" max="${R.moves.length + 1}" value="${R.evals.length}"></progress><p class="soft" id="pn">analyzing</p></div>`;
  const m = R.ply ? r.moves[R.ply - 1] : null, word = (k, t) => `<span class="k ${k}">${t}</span>`, line = k => `${word(k, k)}<span>${r[me][k]}</span><span>${r[me === 'w' ? 'b' : 'w'][k]}</span>`;
  return `${head}<svg id="graph" role="img" aria-label="evaluation during the game"></svg>
  <p class="say">${m ? `${word(m.kind, esc(numbered([m.san], R.ply - 1)))} is ${said[m.kind]}${m.san === m.best || !m.best ? '.' : `. ${isBad(m.kind) ? 'Best was' : 'The engine liked'} ${word('best', esc(m.best))}.`}` : '<span class="soft">Step through the game, or jump to the mistakes.</span>'}</p>
  <div class="row"><button class="go" data-do="mistake">next mistake</button><button data-do="explore">analyze</button></div>
  <div><div class="acc"><span></span><span>you</span><span title="${esc(g.opp)}">${esc(g.opp)}</span><span>accuracy</span>${[me, me === 'w' ? 'b' : 'w'].map(c => `<strong>${r[c].acc?.toFixed(0) ?? '-'}</strong>`).join('')}${['brilliant', 'great', 'best', 'mistake', 'blunder'].map(line).join('')}</div>
  <details id="kinds"${openKinds ? ' open' : ''}><summary>other moves</summary><div class="acc">${['excellent', 'good', 'book', 'inaccuracy', 'miss'].map(line).join('')}</div></details></div>`;
}
function graph() {
  const s = $('#graph'); if (!s || !R.r) return;
  const w = s.clientWidth, h = s.clientHeight, n = R.evals.length - 1, x = i => i / n * w, y = i => h - winPct(R.evals[i][0]) / 100 * h; s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.innerHTML = `<path class="white" d="M0 ${h}${R.evals.map((_, i) => `L${x(i).toFixed(1)} ${y(i).toFixed(1)}`).join('')}L${w} ${h}Z"/><line class="middle" x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}"/>${R.r.moves.map((m, i) => ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(m.kind) ? `<circle class="k ${m.kind}" cx="${x(i + 1)}" cy="${Math.max(5, Math.min(h - 5, y(i + 1)))}" r="4"/>` : '').join('')}<line class="now" x1="${x(R.ply)}" x2="${x(R.ply)}" y1="0" y2="${h}"/>`;
  s.onclick = e => step((e.clientX - s.getBoundingClientRect().left) / w * n + .5 | 0);
}
new ResizeObserver(() => { if (here().name === 'review') graph(); }).observe($('#panel'));

function add(list) { nameOpenings(list); const by = new Map(db.games.map(g => [g.id, g])); list.forEach(g => by.set(g.id, g)); setGames([...by.values()].sort((a, b) => b.t - a.t).slice(0, 2000)); say(); if (here().name === 'games') show(); }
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
  enter() { if (nameOpenings(db.games)) save('games', db.games); }, leave() { sure = false; },
  submit(e) { if (e.id === 'imp') importGames(); },
  do: {
    more() { shownGames += 20; show(); },
    async login() { try { await remote.login(); } catch { say('Login only works over https or on localhost.'); } },
    async logout() { await remote.logout(); show(); },
    moreOpenings() { shownOpenings += 20; show(); },
    keep() { sure = false; show(); },
    forget() { if (!sure) { sure = true; return show(); } sure = false; setGames([]); db.reviews = {}; save('reviews', null); show(); },
    pgn() { const g = remote.fromPgn($('#pgn').value, $('#pu').value); g.length ? add(g) : say('No games found in that text.'); },
  },
  click(d) {
    if (d.game) openGame(db.games[+d.game]);
    if (d.colour != null) { side = d.colour; show(); }
    if (d.by) { by = d.by; show(); }
    if (d.theirs) { const x = db.report.theirs[+d.theirs]; openAnalysis(LONDON, [...x.moves, x.san], x.moves.length + 1, '#games'); }
  },
});
addPage('review', {
  tab: 'games', ready: () => !!R, cur: () => R, side: () => R.g.side,
  top: () => '<button class="bare" data-go="#games">‹ games</button>',
  under: () => navRow() + moveList(R, i => R.r ? 'k ' + R.r.moves[i].kind : ''), panel: reviewPanel,
  after() { graph(); const e = R.evals[R.ply]; if (e) setEval(e[0]); },
  move: leaveGame,
  // The move that was played, in the colour of its kind, and the best move if that was another one.
  arrows() {
    const m = R.r && R.ply && R.r.moves[R.ply - 1]; if (!m) return [];
    const fen = at(R, R.ply - 1).fen(), arrow = (san, kind) => ({ ...arrowOf(fen, san), cls: 'k ' + kind });
    return [...(m.best && m.best !== m.san ? [arrow(m.best, 'best')] : []), arrow(m.san, m.kind)];
  },
  enter() { if (!R.r) runReview(); }, leave() { R.run++; engine.stop(); },
  toggle(e) { if (e.id === 'kinds') openKinds = e.open; },
  do: {
    mistake() { const own = R.g.side === 'w' ? 0 : 1, bad = R.r.moves.map((x, i) => isBad(x.kind) && i % 2 === own ? i + 1 : 0).filter(Boolean); if (bad.length) step(bad.find(p => p > R.ply) || bad[0]); },
    explore() { openAnalysis(LONDON, R.moves, R.ply, '#review'); },
  },
});
