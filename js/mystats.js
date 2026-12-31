// Everything you reached, on one page: ratings, puzzles, studies, games and minigames.
import * as remote from './remote.js';
import { byId, cfg, db, esc, favourites, many, mini, prog, puzzled, read, rushed, save, study } from './state.js';
import { DAY, SPANS, daily, graph, period, signed, start, today } from './ratings.js';
import { $, addPage, here, show } from './ui.js';

const HOUR = 36e5; let busy = false, problem = '';
// Saved: { t, users, chesscom: { blitz: 1500, ... }, lichess: { ... } }. Asked again after an hour, or when a name changes.
const saved = () => { const r = read('ratings'); return r && r.users === users() ? r : { t: 0 }; };
const users = () => [cfg.user, cfg.liUser].join('|').toLowerCase();
async function refresh() {
  if (busy || !cfg.user && !cfg.liUser || Date.now() - saved().t < HOUR) return; busy = true;
  const old = saved(), out = { t: Date.now(), users: users(), chesscom: old.chesscom, lichess: old.lichess }, bad = [];
  await Promise.all([[cfg.user, 'chesscom', 'chess.com'], [cfg.liUser, 'lichess', 'Lichess']].map(async ([u, site, t]) => { if (u) try { out[site] = await remote.ratings(site, u); } catch { bad.push(t); } }));
  busy = false; problem = bad.length ? `Couldn't get your ratings from ${bad.join(' and ')}.` : ''; if (!bad.length && out.users === users()) save('ratings', out); else if (bad.length) save('ratings', { ...out, t: 0 });
  if (here().name === 'stats') show();
}
const tile = (n, t) => `<div class="tile"><b>${n}</b><small>${esc(t)}</small></div>`;
const press = (id, k, v) => `<button class="tile" data-rating="${id}" data-kind="${k}" aria-pressed="${G?.site === id && G.kind === k}"><b>${v}</b><small>${k}</small></button>`; // with a graph behind it
const part = (t, tiles, extra = '') => `<section class="stack"><h3>${t}</h3>${tiles.length ? `<div class="tiles">${tiles.join('')}</div>` : ''}${extra}</section>`;
const site = (id, t, user, r) => !user ? '' : part(`${t} <span>${esc(user)}</span>`, Object.entries(r || {}).map(([k, v]) => press(id, k, v)), r && Object.keys(r).length ? G?.site === id && r[G.kind] ? graphHtml() : '' : `<p class="soft">${busy ? 'getting your ratings' : 'no ratings yet'}</p>`);
// One study: how many replies you gave. It folds out to show the same for every line.
const replies = n => many(n, 'reply', 'replies');
function studyRow({ s, r }) {
  const top = `<span>${esc(s.t)}</span><span class="count">${r.n ? replies(r.n) : '<small>no replies yet</small>'}</span>`;
  const lines = s.lines.filter(l => r.lines[l.id]).sort((a, b) => r.lines[b.id][0] - r.lines[a.id][0]);
  return lines.length ? `<li><details><summary>${top}</summary><ul>${lines.map(l => `<li><span>${esc(l.t)}</span><span class="count">${replies(r.lines[l.id][0])}</span></li>`).join('')}</ul></details></li>` : `<li><div class="flat">${top}</div></li>`;
}

// Press a rating and its graph shows under it. Lichess gives everything at once; chess.com gives games by month, the newest first,
// and only as far back as the period needs. Months that are over don't change, so they're kept: `history` { user, months: { '2026/11': { blitz: [[day, rating]] } } }.
let G = null, span = '90', li = null, com = null, working = false, gone = '', spots = [];
const lower = s => (s || '').trim().toLowerCase(), old = x => !x || Date.now() - x.t > HOUR;
const monthStart = m => { const [y, n] = m.split('/').map(Number); return [Date.UTC(y, n - 1) / DAY, Date.UTC(y, n) / DAY]; };
function next() { // what still has to be asked for this graph, or null
  if (!G || G.site === 'puzzles' || here().name !== 'stats') return null;
  if (G.site === 'lichess') return li?.user === lower(cfg.liUser) && !old(li) ? null : { t: 'your ratings', async do() { const user = lower(cfg.liUser); li = { user, t: Date.now(), kinds: await remote.lichessHistory(user) }; } };
  const user = lower(cfg.user);
  if (com?.user !== user || old(com)) return { t: 'your ratings', async do() { const list = await remote.chessComMonths(user), h = read('history'); com = { user, t: Date.now(), list: list.sort().reverse(), months: h?.user === user ? { ...h.months } : {} }; } };
  const m = com.list.find(m => !com.months[m] && monthStart(m)[1] > start(span)); if (!m) return null;
  return { t: m.split('/').reverse().join('-'), async do() {
    const c = com, by = {}; for (const g of await remote.chessComMonth(user, m)) (by[g.kind] ??= []).push(g);
    c.months[m] = Object.fromEntries(Object.entries(by).map(([k, l]) => [k, daily(l)]));
    save('history', { user, months: Object.fromEntries(Object.entries(c.months).filter(([k]) => monthStart(k)[1] <= today(c.t))) });
  } };
}
async function load() {
  if (working) return; working = true; gone = '';
  for (let n; n = next();) { working = n.t; draw(); try { await n.do(); } catch { gone = `Couldn't get ${G?.site === 'lichess' ? 'your ratings from Lichess' : 'everything from chess.com'}. Try again in a minute.`; break; } }
  working = false; draw();
}
const points = () => G.site === 'puzzles' ? read('puzzleRating')?.days || [] : G.site === 'lichess' ? li?.user === lower(cfg.liUser) && li.kinds[G.kind] || [] : com?.user === lower(cfg.user) ? com.list.toReversed().flatMap(m => com.months[m]?.[G.kind] || []) : [];
const said = () => spots.length ? `<b>${signed(spots.at(-1)[2] - spots[0][2])}</b> <small>${span === 'all' || spots[0][0] > 0 ? 'since ' + spots[0][3] : SPANS[span][1]}</small>` : '&nbsp;';
function plot() {
  const p = period(points(), span, G.site === 'puzzles' ? puzzled().rating : saved()[G.site]?.[G.kind]); if (!p.length) { spots = []; return `<p class="soft">${working ? '' : gone ? '' : 'no games in this period'}</p>`; }
  const g = graph(p, span); spots = g.spots; return g.html;
}
const note = () => gone ? `<span class="err">${gone}</span>` : working ? `getting ${working}` : '';
function graphHtml() {
  const html = plot(); return `<div class="history"><div class="joined" role="group" aria-label="period">${Object.entries(SPANS).map(([k, [t]]) => `<button data-span="${k}" aria-pressed="${k === span}">${t}</button>`).join('')}</div>
  <div class="read"><p id="read" aria-live="polite">${said()}</p><small id="readNote">${note()}</small></div>
  <div id="plot" tabindex="0" role="group" aria-label="${G.site === 'puzzles' ? 'puzzle' : G.kind} rating over time, arrow keys show every day">${html}</div></div>`;
}
function draw() { if (!G || !$('#plot')) return; at = null; $('#plot').innerHTML = plot(); $('#read').innerHTML = said(); $('#readNote').innerHTML = note(); }
let at = null; // the point under the mouse
function point(i) {
  at = i; const s = spots[i], [cross, spot] = ['.cross', '.spot'].map(c => $('#plot ' + c)); if (!cross) return;
  cross.hidden = spot.hidden = !s; $('#read').innerHTML = s ? `<b>${s[2]}</b> <small>${s[3]}</small>` : said(); if (!s) return;
  cross.style.left = spot.style.left = s[0] + '%'; spot.style.top = s[1] + '%';
}
$('#panel').addEventListener('pointermove', e => {
  const p = e.target.closest('#plot'); if (!p) { if (at != null && $('#plot')) point(null); return; } if (!spots.length) return;
  const b = p.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 100; let i = spots.findIndex(s => s[0] >= x); if (i < 0) i = spots.length - 1; else if (i && x - spots[i - 1][0] < spots[i][0] - x) i--;
  point(i);
});
$('#panel').addEventListener('pointerleave', () => { if (at != null && $('#plot')) point(null); });
$('#panel').addEventListener('keydown', e => {
  if (e.target.id !== 'plot' || !spots.length || !/^Arrow(Left|Right)$/.test(e.key)) return; e.preventDefault(); const d = e.key === 'ArrowLeft' ? -1 : 1;
  point(at == null ? spots.length - 1 : Math.max(0, Math.min(spots.length - 1, at + d)));
});
function view() {
  const more = Object.keys(prog.s.replies || {}).filter(id => byId[id] && !favourites().includes(id) && prog.replies(id).n), studied = [...favourites(), ...more].map(id => ({ s: study(id), r: prog.replies(id) })).sort((a, b) => b.r.n - a.r.n);
  const r = saved(), p = puzzled(), rush = rushed(), g = db.games.filter(x => x.score != null), n = s => g.filter(x => x.score === s).length, all = g.length;
  const names = !cfg.user && !cfg.liUser ? part('chess.com and lichess', [], '<p class="soft">Import your games once and your ratings show here.</p><button class="press fit" data-go="#games">import games</button>') : '';
  return `<h2>stats</h2>${problem ? `<p class="err">${problem}</p>` : ''}${names}${site('chesscom', 'chess.com', cfg.user, r.chesscom)}${site('lichess', 'lichess', cfg.liUser, r.lichess)}
  ${part('puzzles', [press('puzzles', 'rating', p.rating), tile(p.solved, 'solved'), tile(p.streak, 'streak'), tile(p.best, 'longest streak'), tile(read('missed')?.n || 0, 'own mistakes solved')], G?.site !== 'puzzles' ? '' : points().length ? graphHtml() : '<p class="soft">Your graph starts with the next rated puzzle you solve.</p>')}
  ${part('time mode', [tile(rush.best, 'record'), tile(rush.solved, 'solved'), tile(rush.runs, rush.runs === 1 ? 'run' : 'runs')])}
  ${part('studies', [tile(studied.reduce((a, x) => a + x.r.n, 0), 'replies in total'), tile(studied.filter(x => x.r.n).length, 'openings practised')], `<ul class="learned">${studied.map(studyRow).join('')}</ul>`)}
  ${part('games', all ? [tile(all, all === 1 ? 'game' : 'games'), tile(n(1), 'won'), tile(n(.5), 'draw'), tile(n(0), 'lost'), tile(Math.round(n(1) / all * 100) + '%', 'win rate')] : [], all ? '' : '<p class="soft">No games imported yet.</p>')}
  ${part('minigames', [tile(mini.pieces || 0, 'pieces remembered in blind guessing'), tile(+mini.crazy?.total || 0, 'crazy puzzles solved')])}`;
}
addPage('stats', { tab: 'stats', panel: view, enter() { refresh(); load(); }, click(d) {
  if (d.rating) G = G?.site === d.rating && G.kind === d.kind ? null : { site: d.rating, kind: d.kind }; else if (d.span) span = d.span; else return;
  at = null; show(); load();
} });
