// How often moves are played, from the Lichess opening statistics: first from data/stats.json, if tools/fetch_stats.py made it,
// otherwise from Lichess itself if you're logged in. See fromFile() in explore.js for the form of the answers.
import { key } from './core.js';
import { fromFile, fromLichess } from './explore.js';
import * as remote from './remote.js';
import { dataFile, myRating } from './state.js';

let file = null, loading = null, loaded = false;
const json = u => fetch(u).then(r => r.ok ? r.json() : null);
// data/extra.json says whether there is a file (the date it was made), so that a site without one never asks for it.
export const load = () => loading ??= json(dataFile('extra.json')).then(x => x?.stats ? json('data/stats.json?v=' + encodeURIComponent(x.stats)) : null)
  .then(f => { if (Array.isArray(f?.groups) && f.groups.length && f.pos) file = f; }).catch(() => {}).finally(() => { loaded = true; });
// What's known without asking, or null.
export function known(fen) {
  const rating = myRating(), f = fromFile(file, key(fen), rating); if (f) return f;
  const live = remote.explored(fen, rating); return live ? fromLichess(live, remote.around(rating)) : null;
}
export const waiting = fen => !known(fen) && (!loaded || !!remote.auth()); // there may still be an answer
// Asks Lichess. Gives null without a login, and throws if it goes wrong.
export async function ask(fen) { const r = myRating(), d = await remote.explorer(fen, r); return d && fromLichess(d, remote.around(r)); }
