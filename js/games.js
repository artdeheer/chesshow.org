// Importing games, the list of games, and the Stockfish review of one game.
import { Chess, review, winPct, numbered } from './core.js';
import * as remote from './remote.js';
import * as engine from './engine.js';
import { esc, many, rep, study, LONDON, cfg, saveCfg, save, db, setGames } from './state.js';
import { $, addPage, here, go, show, step, at, arrowOf, setEval, navRow, moveList, say, messageLine } from './ui.js';
import { openAnalysis } from './studies.js';
import { deal } from './flashplay.js';

/* ---------- list and import ---------- */
let shownGames = 10;
const resultOf = g => g.score === 1 ? 'won' : g.score === 0 ? 'lost' : 'draw';
const date = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function gamesView() {
  const a = remote.auth(), r = db.report, games = db.games;
  const row = (x, i, w) => `<li class="long"><button class="item" data-${w}="${i}">${x.by === 'you' ? `You played ${esc(x.san)}, the line is ${esc(rep.pos[x.k].m)}` : `Black played ${esc(x.san)}`}<span>after ${esc(numbered(x.moves.slice(-3), Math.max(0, x.moves.length - 3)))} in ${many(x.n, 'game')}, ${Math.round(x.pts / x.n * 100)}% score</span></button></li>`;
  const form = `<form id="imp"><div class="two"><label>chess.com username<input id="u1" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(cfg.user)}"></label><label>lichess username<input id="u2" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(cfg.liUser)}"></label></div>
    <label>period<select id="mo">${[[1, 'last month'], [3, 'last 3 months'], [6, 'last 6 months'], [12, 'last 12 months']].map(([v, t]) => `<option value="${v}"${v === cfg.months ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <div class="row"><button class="go" id="run">import games</button>${a ? `<button type="button" class="bare" data-do="logout">log out ${esc(a.name)}</button>` : '<button type="button" class="bare" data-do="login">log in with lichess</button>'}</div></form>`;
  const paste = `<details><summary>paste a PGN</summary><label>one or more games<textarea id="pgn" rows="6"></textarea></label><label>your name in those games<input id="pu" value="${esc(cfg.user)}"></label><button data-do="pgn">add</button></details>`;
  return `<h2>${games.length ? 'games' : 'import your games'}</h2>${messageLine('err')}
  ${games.length ? `<div><h3>pick a game to analyze</h3><ul>${games.slice(0, shownGames).map((g, i) => `<li><button class="item" data-game="${i}">${esc(g.opp)}${g.elo ? ` (${esc(g.elo)})` : ''}<span>${g.side === 'w' ? 'white' : 'black'}, ${resultOf(g)}, ${date(g.t)}</span></button></li>`).join('')}</ul>${games.length > shownGames ? '<button class="bare" data-do="more">show more</button>' : ''}</div>
  ${r?.yours.length ? `<div><h3>where you leave the London</h3><ul>${r.yours.slice(0, 8).map((x, i) => row(x, i, 'yours')).join('')}</ul></div>` : ''}
  ${r?.theirs.length ? `<div><h3>replies the London study doesn't have</h3><ul>${r.theirs.slice(0, 8).map((x, i) => row(x, i, 'theirs')).join('')}</ul></div>` : ''}
  <details id="again"><summary>import more games</summary>${form}</details>${paste}<button class="bare fit" data-do="forget">remove all games</button>` : form + paste}`;
}
/* ---------- review of one game ---------- */
let R = null; // { g, moves, ply, evals, r }
function openGame(g) { engine.stop(); R = { g, moves: g.moves, ply: g.moves.length, evals: db.reviews[g.id] || [], r: null, run: 0 }; if (R.evals.length > g.moves.length) { R.r = review(R.evals, R.moves); R.ply = 0; } go('#review'); }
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
  q.r = review(q.evals, q.moves); q.ply = 0; db.reviews[q.g.id] = q.evals; for (const k of Object.keys(db.reviews).slice(0, -40)) delete db.reviews[k]; save('reviews', db.reviews);
  if (here().name === 'review') show();
}
const leaveGame = m => openAnalysis(LONDON, [...R.moves.slice(0, R.ply), m.san], R.ply + 1, '#review');
function reviewPanel() {
  const { g, r } = R, me = g.side, you = me === 'w' ? 'you' : g.opp, they = me === 'w' ? g.opp : 'you';
  const head = `<div class="stack"><h2>${esc(g.opp)}</h2><p class="soft">you were ${me === 'w' ? 'white' : 'black'} and ${g.score === .5 ? 'drew' : resultOf(g)}${/^https:/.test(g.url) ? `. <a href="${esc(g.url)}" target="_blank" rel="noopener">original game</a>` : ''}</p></div>`;
  if (R.fail) return head + '<p class="err">The engine couldn\'t start in this browser.</p>';
  if (!r) return `${head}<div class="stack"><progress id="prog" max="${R.moves.length + 1}" value="${R.evals.length}"></progress><p class="soft" id="pn">analyzing</p></div>`;
  const m = R.ply ? r.moves[R.ply - 1] : null, line = (n, k) => `<span>${n}</span><span>${r.w[k]}</span><span>${r.b[k]}</span>`;
  return `${head}<svg id="graph" role="img" aria-label="evaluation during the game"></svg>
  <p class="say">${m ? `<b class="${m.loss >= 5 ? 'err' : 'good'}">${esc(numbered([m.san], R.ply - 1))}</b> ${m.kind === 'best' ? 'is the best move.' : m.kind === 'good' ? `is good. ${esc(m.best)} was the engine's choice.` : `is ${m.kind === 'inaccuracy' ? 'an' : 'a'} ${m.kind}. Best was ${esc(m.best)}.`}` : '<span class="soft">Step through the game, or jump to the mistakes.</span>'}</p>
  <div class="row"><button class="go" data-do="mistake">next mistake</button><button data-do="explore">analyze</button></div>
  <div class="acc"><span></span><span>${esc(you)}</span><span>${esc(they)}</span><span>accuracy</span><strong>${r.w.acc?.toFixed(0) ?? '-'}</strong><strong>${r.b.acc?.toFixed(0) ?? '-'}</strong>${line('best moves', 'best')}${line('inaccuracies', 'inaccuracy')}${line('mistakes', 'mistake')}${line('blunders', 'blunder')}</div>`;
}
function graph() {
  const s = $('#graph'); if (!s || !R.r) return;
  const w = s.clientWidth, h = s.clientHeight, n = R.evals.length - 1, x = i => i / n * w, y = i => h - winPct(R.evals[i][0]) / 100 * h; s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  s.innerHTML = `<path class="white" d="M0 ${h}${R.evals.map((_, i) => `L${x(i).toFixed(1)} ${y(i).toFixed(1)}`).join('')}L${w} ${h}Z"/><line class="middle" x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}"/>${R.r.moves.map((m, i) => m.loss >= 10 ? `<circle class="${m.kind}" cx="${x(i + 1)}" cy="${Math.max(5, Math.min(h - 5, y(i + 1)))}" r="4"/>` : '').join('')}<line class="now" x1="${x(R.ply)}" x2="${x(R.ply)}" y1="0" y2="${h}"/>`;
  s.onclick = e => step((e.clientX - s.getBoundingClientRect().left) / w * n + .5 | 0);
}
new ResizeObserver(() => { if (here().name === 'review') graph(); }).observe($('#panel'));

function add(list) { const by = new Map(db.games.map(g => [g.id, g])); list.forEach(g => by.set(g.id, g)); setGames([...by.values()].sort((a, b) => b.t - a.t).slice(0, 2000)); say(); if (here().name === 'games') show(); }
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
  submit(e) { if (e.id === 'imp') importGames(); },
  do: {
    more() { shownGames += 20; show(); },
    async login() { try { await remote.login(); } catch { say('Login only works over https or on localhost.'); } },
    async logout() { await remote.logout(); show(); },
    forget() { setGames([]); db.reviews = {}; save('reviews', null); show(); },
    pgn() { const g = remote.fromPgn($('#pgn').value, $('#pu').value); g.length ? add(g) : say('No games found in that text.'); },
  },
  click(d) {
    if (d.game) openGame(db.games[+d.game]);
    if (d.yours) { const k = db.report.yours[+d.yours].k, l = rep.byId[rep.at[k][0]]; deal(study(LONDON), l, l.keys.indexOf(k)); }
    if (d.theirs) { const x = db.report.theirs[+d.theirs]; openAnalysis(LONDON, [...x.moves, x.san], x.moves.length + 1, '#games'); }
  },
});
addPage('review', {
  tab: 'games', ready: () => !!R, cur: () => R, side: () => R.g.side,
  top: () => '<button class="bare" data-go="#games">‹ games</button>',
  under: () => navRow() + moveList(R, i => R.r?.moves[i].kind || ''), panel: reviewPanel,
  after() { graph(); const e = R.evals[R.ply]; if (e) setEval(e[0]); },
  move: leaveGame,
  arrows() { const m = R.r && R.ply && R.r.moves[R.ply - 1]; return m && m.loss >= 5 ? [arrowOf(at(R, R.ply - 1).fen(), m.best)] : []; },
  enter() { if (!R.r) runReview(); }, leave() { R.run++; engine.stop(); },
  do: {
    mistake() { const own = R.g.side === 'w' ? 0 : 1, bad = R.r.moves.map((x, i) => x.loss >= 5 && i % 2 === own ? i + 1 : 0).filter(Boolean); if (bad.length) step(bad.find(p => p > R.ply) || bad[0]); },
    explore() { openAnalysis(LONDON, R.moves, R.ply, '#review'); },
  },
});
