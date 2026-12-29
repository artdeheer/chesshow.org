// Everything that talks to chess.com and Lichess. Runs in the visitor's browser; our own server isn't involved.
import { Chess, difficulty, readPuzzle } from './core.js';

const LI = 'https://lichess.org', CLIENT = 'chesshow.org';
const watchers = []; // called with the name of what was saved, see account.js
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} watchers.forEach(f => f(k)); };
export const auth = () => read('lichess');
export const store = { read, save, watch: f => { watchers.push(f); } };

const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const home = () => location.origin + location.pathname;

// OAuth with PKCE. No scopes: the token can only read what's public anyway.
export async function login(back = location.hash) {
  const verifier = rand(), state = rand();
  sessionStorage.setItem('pkce', JSON.stringify({ verifier, state, back }));
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  location.href = LI + '/oauth?' + new URLSearchParams({ response_type: 'code', client_id: CLIENT, redirect_uri: home(), code_challenge_method: 'S256', code_challenge: challenge, state });
}
export async function finishLogin() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return null;
  const p = JSON.parse(sessionStorage.getItem('pkce') || 'null'); sessionStorage.removeItem('pkce');
  history.replaceState(null, '', home() + (p?.back || '#games'));
  if (q.has('error')) return 'Lichess login was cancelled.';
  if (!p || q.get('state') !== p.state) return 'The Lichess login didn\'t match this browser. Please try again.';
  const r = await fetch(LI + '/api/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code'), code_verifier: p.verifier, redirect_uri: home(), client_id: CLIENT }) });
  if (!r.ok) return `Lichess refused the login (${r.status}).`;
  const token = (await r.json()).access_token;
  const me = await fetch(LI + '/api/account', { headers: { Authorization: 'Bearer ' + token } });
  if (!me.ok) return `Couldn't read your Lichess account (${me.status}).`;
  const a = await me.json(), most = [a.perfs?.blitz, a.perfs?.rapid].filter(p => p?.games).sort((x, y) => y.games - x.games)[0];
  save('lichess', { token, name: a.username, rating: most?.rating });
  return null;
}
export async function logout() {
  const a = auth(); save('lichess', null);
  if (a) await fetch(LI + '/api/token', { method: 'DELETE', headers: { Authorization: 'Bearer ' + a.token } }).catch(() => {});
}
const bearer = () => { const a = auth(); return a ? { Authorization: 'Bearer ' + a.token } : {}; };

const fail = (site, r, user) => new Error(r.status === 404 ? `${site} doesn't know the player "${user}".` : r.status === 429 ? `${site} says there were too many requests. Wait a minute and try again.` : `${site} answered with error ${r.status}.`);

export function parsePgn(text) {
  const out = [];
  for (const part of text.split(/\r?\n(?=\[Event )/)) {
    if (!part.trim()) continue;
    const c = new Chess();
    try { c.loadPgn(part); } catch { continue; }
    if (c.history().length) out.push({ moves: c.history(), h: c.getHeaders() });
  }
  return out;
}
const pts = (r, side) => r === '1-0' ? +(side === 'w') : r === '0-1' ? +(side === 'b') : r === '1/2-1/2' ? .5 : null; // null: not finished
// The moves of a chess.com game. Its PGNs are clean, and checking every move would freeze the page in a busy month.
const plainMoves = pgn => pgn.slice(pgn.lastIndexOf(']\n\n') + 3).replace(/\{[^}]*\}/g, ' ').replace(/\d+\.+/g, ' ').trim().split(/\s+/).slice(0, -1);
const START = new Chess().fen(), since = months => Date.now() - months * 30.5 * 864e5;

export async function chessCom(user, months, tell) {
  const u = encodeURIComponent(user.trim().toLowerCase()), base = `https://api.chess.com/pub/player/${u}/games/archives`;
  const r = await fetch(base); if (!r.ok) throw fail('Chess.com', r, user);
  // The list only has months with games in them, so look at the date and don't just take the last few.
  const from = since(months), urls = (await r.json()).archives.filter(a => { const [y, m] = a.split('/').slice(-2); return Date.UTC(y, m) > from; }), out = [];
  for (const [i, url] of urls.entries()) { // one at a time, as chess.com asks
    tell(`Chess.com: month ${i + 1} of ${urls.length}, ${out.length} games`);
    const m = await fetch(url); if (!m.ok) throw fail('Chess.com', m, user);
    for (const g of (await m.json()).games) {
      if (g.rules !== 'chess' || !g.pgn || g.end_time * 1000 < from || g.initial_setup && g.initial_setup !== START) continue;
      const moves = plainMoves(g.pgn), result = g.pgn.match(/\[Result "(.+?)"\]/)?.[1];
      if (!moves.length || result === '*') continue; // nobody moved, or the game was aborted
      const side = g.white.username.toLowerCase() === user.trim().toLowerCase() ? 'w' : 'b', o = side === 'w' ? g.black : g.white;
      out.push({ id: g.url, url: g.url, side, t: g.end_time * 1000, moves, score: pts(result, side), opp: o.username, elo: o.rating, mine: g[side === 'w' ? 'white' : 'black'].rating, speed: g.time_class });
    }
  }
  return out;
}

export async function lichess(user, months, tell) {
  const q = new URLSearchParams({ since: Math.round(since(months)), max: 1000 });
  tell('Lichess: downloading games');
  const r = await fetch(`${LI}/api/games/user/${encodeURIComponent(user.trim())}?${q}`, { headers: { Accept: 'application/x-ndjson', ...bearer() } });
  if (!r.ok) throw fail('Lichess', r, user);
  // Lichess sends about 25 games a second, so count them as they come in.
  const body = r.body.getReader(), dec = new TextDecoder(); let text = '', n = 0;
  for (let x; !(x = await body.read()).done;) { const t = dec.decode(x.value, { stream: true }); text += t; n += t.split('\n').length - 1; tell(`Lichess: ${n} games`); }
  return text.split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(g => g.variant === 'standard' && g.moves && !UNFINISHED.includes(g.status)).map(g => {
    const side = g.players.white.user?.name.toLowerCase() === user.trim().toLowerCase() ? 'w' : 'b', o = g.players[side === 'w' ? 'black' : 'white'];
    return { id: g.id, url: LI + '/' + g.id, side, t: g.createdAt, moves: g.moves.split(' '), score: g.winner ? +(g.winner[0] === side) : .5, opp: o.user?.name || (o.aiLevel ? 'Stockfish level ' + o.aiLevel : 'anonymous'), elo: o.rating, mine: g.players[side === 'w' ? 'white' : 'black'].rating, speed: g.speed };
  });
}
const UNFINISHED = ['created', 'started', 'aborted', 'noStart', 'unknownFinish'];

// Games from a PGN. Without a name, or if the name isn't in a game, you're taken to be White.
export function fromPgn(text, user) {
  const u = user.trim().toLowerCase();
  return parsePgn(text).map(p => {
    const side = u && (p.h.Black || '').toLowerCase() === u ? 'b' : 'w', url = [p.h.Link, p.h.Site].find(x => /^https:\/\//.test(x || '')) || '';
    return { id: url || slugless(p.moves.join(' ') + p.h.Date), url, side, t: Date.parse((p.h.UTCDate || p.h.Date || '').replace(/\./g, '-')) || Date.now(), moves: p.moves, score: pts(p.h.Result, side), opp: (side === 'w' ? p.h.Black : p.h.White) || '?', elo: +(side === 'w' ? p.h.BlackElo : p.h.WhiteElo) || null, mine: +(side === 'w' ? p.h.WhiteElo : p.h.BlackElo) || null };
  });
}
const slugless = s => 'pgn:' + s;

// Real move statistics around a rating. Lichess requires a login for this since 2026.
const cache = new Map();
const groups = [1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
export const around = rating => { const i = Math.max(0, groups.findLastIndex(g => g <= rating)); return [groups[i], groups[i + 1]].filter(Boolean).join(','); };
export const explored = (fen, rating) => cache.get(around(rating) + fen); // what was already asked, or undefined
export async function explorer(fen, rating) {
  if (!auth()) return null;
  const ratings = around(rating), id = ratings + fen;
  if (!cache.has(id)) {
    const r = await fetch('https://explorer.lichess.org/lichess?' + new URLSearchParams({ variant: 'standard', fen, speeds: 'blitz,rapid,classical', ratings, moves: 8, topGames: 0, recentGames: 0 }), { headers: bearer() });
    if (r.status === 401) { save('lichess', null); throw new Error('Your Lichess login has expired.'); }
    if (!r.ok) throw fail('Lichess', r, '');
    cache.set(id, await r.json());
  }
  return cache.get(id);
}

// A puzzle near this rating, or null if Lichess doesn't give a usable one; the page then has its own. They come ten at a time and
// the nearest one goes first, so most puzzles need no request. Asked without the login: then the difficulty counts from 1500.
let pause = 0, pool = []; const had = new Set();
async function batch(nb, level) {
  if (Date.now() < pause) return []; const out = [];
  try {
    const r = await fetch(LI + '/api/puzzle/batch/mix?' + new URLSearchParams({ nb, difficulty: level }), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
    if (r.status === 429) pause = Date.now() + 6e4; // Lichess asks to wait a minute
    if (r.ok) for (const { game, puzzle: p } of (await r.json()).puzzles) {
      const q = readPuzzle(game.pgn, p.solution); if (q && p.rating && !had.has(p.id)) had.add(p.id) && out.push({ ...q, id: String(p.id), rating: Math.round(p.rating) });
    }
  } catch {}
  return out;
}
export async function puzzle(rating) {
  if (pool.length < 5) pool.push(...await batch(10, difficulty(rating)));
  const far = p => Math.abs(p.rating - rating); pool.sort((a, b) => far(a) - far(b)); return pool.shift() || null;
}
// For time mode: from easy to hard. One request after the other, as Lichess asks.
export async function puzzleSet() {
  const out = []; for (const [nb, level] of [[8, 'easiest'], [10, 'normal'], [12, 'hardest']]) out.push(...await batch(nb, level));
  return out.sort((a, b) => a.rating - b.rating);
}

// Your ratings now, by kind of game: { blitz: 1500, ... }. Public, so without a login.
export async function ratings(site, user) {
  const u = encodeURIComponent(user.trim().toLowerCase()), com = site === 'chesscom';
  const r = await fetch(com ? `https://api.chess.com/pub/player/${u}/stats` : `${LI}/api/user/${u}`, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw fail(com ? 'Chess.com' : 'Lichess', r, user);
  const d = await r.json(), kinds = com ? ['bullet', 'blitz', 'rapid', 'daily'] : ['bullet', 'blitz', 'rapid', 'classical', 'puzzle'];
  return Object.fromEntries(kinds.map(k => [k, com ? d['chess_' + k]?.last?.rating : d.perfs?.[k]?.games ? d.perfs[k].rating : null]).filter(([, v]) => v > 0));
}
// What your ratings were. Lichess gives the whole past in one answer: { blitz: [[day, rating], ...], ... }.
const LI_KINDS = { Bullet: 'bullet', Blitz: 'blitz', Rapid: 'rapid', Classical: 'classical', Puzzles: 'puzzle' };
export async function lichessHistory(user) {
  const r = await fetch(`${LI}/api/user/${encodeURIComponent(user)}/rating-history`, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw fail('Lichess', r, user);
  return Object.fromEntries((await r.json()).filter(k => LI_KINDS[k.name]).map(k => [LI_KINDS[k.name], k.points.map(([y, m, d, rating]) => [Date.UTC(y, m, d) / 864e5, rating])]));
}
// Chess.com has no such list, but your rating is in every game. The months with games, as 2026/11, and the games of one month.
const comGames = user => `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/`;
export async function chessComMonths(user) {
  const r = await fetch(comGames(user) + 'archives', { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw fail('Chess.com', r, user);
  return (await r.json()).archives.map(a => a.split('/').slice(-2).join('/')).filter(m => /^\d{4}\/\d\d$/.test(m));
}
export async function chessComMonth(user, month) {
  const r = await fetch(comGames(user) + month, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw fail('Chess.com', r, user);
  return (await r.json()).games.filter(g => g.rules === 'chess').map(g => ({ t: g.end_time * 1000, kind: g.time_class, rating: (g.white.username.toLowerCase() === user ? g.white : g.black).rating })).filter(g => g.rating > 0);
}
