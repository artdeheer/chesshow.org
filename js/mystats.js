// Everything you reached, on one page: ratings, puzzles, studies, games and minigames.
import * as remote from './remote.js';
import { byId, cfg, db, esc, favourites, many, mini, prog, puzzled, read, rushed, save, study } from './state.js';
import { addPage, bar, here, show } from './ui.js';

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
const part = (t, tiles, extra = '') => `<section class="stack"><h3>${t}</h3>${tiles.length ? `<div class="tiles">${tiles.join('')}</div>` : ''}${extra}</section>`;
const site = (t, user, r) => !user ? '' : part(`${t} <span>${esc(user)}</span>`, Object.entries(r || {}).map(([k, v]) => tile(v, k)), r && Object.keys(r).length ? '' : `<p class="soft">${busy ? 'getting your ratings' : 'no ratings yet'}</p>`);
// One study: how much you know, and how many replies you gave. It folds out to show the same for every line.
const right = ([n, ok]) => `${many(n, 'reply', 'replies')} <small>${Math.round(ok / n * 100)}% right</small>`;
function studyRow({ s, r }) {
  const x = prog.share(s.lines.filter(l => !l.small)), top = `<span>${esc(s.t)}</span><span class="count">${r.n ? right([r.n, r.ok]) : '<small>no replies yet</small>'}</span>${bar(x)}<b>${Math.round(x * 100)}%</b>`;
  const lines = s.lines.filter(l => r.lines[l.id]).sort((a, b) => r.lines[b.id][0] - r.lines[a.id][0]);
  return lines.length ? `<li><details><summary>${top}</summary><ul>${lines.map(l => `<li><span>${esc(l.t)}</span><span class="count">${right(r.lines[l.id])}</span>${bar(prog.share([l]))}</li>`).join('')}</ul></details></li>` : `<li><div class="flat">${top}</div></li>`;
}
function view() {
  const more = Object.keys(prog.s.replies || {}).filter(id => byId[id] && !favourites().includes(id) && prog.replies(id).n), studied = [...favourites(), ...more].map(id => ({ s: study(id), r: prog.replies(id) })).sort((a, b) => b.r.n - a.r.n);
  const r = saved(), p = puzzled(), rush = rushed(), g = db.games.filter(x => x.score != null), n = s => g.filter(x => x.score === s).length, all = g.length;
  const names = !cfg.user && !cfg.liUser ? part('chess.com and lichess', [], '<p class="soft">Import your games once and your ratings show here.</p><button class="press fit" data-go="#games">import games</button>') : '';
  return `<h2>stats</h2>${problem ? `<p class="err">${problem}</p>` : ''}${names}${site('chess.com', cfg.user, r.chesscom)}${site('lichess', cfg.liUser, r.lichess)}
  ${part('puzzles', [tile(p.rating, 'rating'), tile(p.solved, 'solved'), tile(p.streak, 'streak'), tile(p.best, 'longest streak')])}
  ${part('time mode', [tile(rush.best, 'record'), tile(rush.solved, 'solved'), tile(rush.runs, rush.runs === 1 ? 'run' : 'runs')])}
  ${part('studies', [tile(studied.reduce((a, x) => a + x.r.n, 0), 'replies in total'), tile(studied.filter(x => x.r.n).length, 'openings practised')], `<ul class="learned">${studied.map(studyRow).join('')}</ul>`)}
  ${part('games', all ? [tile(all, all === 1 ? 'game' : 'games'), tile(n(1), 'won'), tile(n(.5), 'draw'), tile(n(0), 'lost'), tile(Math.round(n(1) / all * 100) + '%', 'win rate')] : [], all ? '' : '<p class="soft">No games imported yet.</p>')}
  ${part('minigames', [tile(mini.blind || 0, 'blind guessing streak'), tile(+mini.crazy?.total || 0, 'crazy puzzles solved')])}`;
}
addPage('stats', { tab: 'stats', panel: view, enter() { refresh(); } });
