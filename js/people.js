// "what people play": how often each move is played in the position on the board, from the Lichess opening statistics.
// A page puts peopleButton() and peopleBox() in its HTML, calls loadPeople(fen) in after(), and has do: { people, peopleLogin }.
// Clicking a row gives the page's click() a data-san. Nothing is asked of Lichess while the box is closed.
import * as remote from './remote.js';
import { esc, many, myRating } from './state.js';
import { $, show, iconButton } from './ui.js';

let open = false, token = 0, timer = 0;
export const peopleOpen = () => open;
export const togglePeople = () => { open = !open; token++; clearTimeout(timer); show(); };
export const peopleButton = () => iconButton('chart', 'people', 'what people play', open, true);
export const peopleBox = () => open ? '<div id="people" aria-label="what people play"></div>' : '';

const login = '<p class="soft">Log in with Lichess to see what people play here.</p><button class="fit" data-do="peopleLogin">log in with lichess</button>';
function rows(d) {
  const all = d.white + d.draws + d.black, count = m => m.white + m.draws + m.black;
  if (!d.moves.length) return '<p class="soft">No games with this position.</p>';
  return [...d.moves].sort((a, b) => count(b) - count(a)).slice(0, 8).map(m => {
    const n = count(m), pc = x => Math.round(x / n * 100), share = Math.round(n / all * 100);
    return `<button class="ex" data-san="${esc(m.san)}" aria-label="${esc(m.san)}, played ${share}%, White wins ${pc(m.white)}%, draw ${pc(m.draws)}%, Black wins ${pc(m.black)}%"><b>${esc(m.san)}</b><span class="share"><i style="width:${share}%"></i></span><span>${share}%</span><span class="wdl"><i class="w" style="width:${pc(m.white)}%"></i><i class="q" style="width:${pc(m.draws)}%"></i><i class="b" style="width:${pc(m.black)}%"></i></span></button>`;
  }).join('') + `<p class="soft">Lichess games around ${esc(myRating())}, ${many(all, 'game').replace(/^\d+/, x => (+x).toLocaleString('en'))}</p>`;
}
export function loadPeople(fen) {
  const id = ++token, put = h => { const e = $('#people'); if (e && id === token) e.innerHTML = h; }; clearTimeout(timer);
  if (!open) return;
  if (!remote.auth()) return put(login);
  const known = remote.explored(fen, myRating()); if (known) return put(rows(known));
  timer = setTimeout(async () => { // stepping quickly through a game asks only for the position you stop at
    if (id !== token || !$('#people')) return;
    try { put(rows(await remote.explorer(fen, myRating()))); }
    catch (x) { put(remote.auth() ? `<p class="soft">${x instanceof TypeError ? 'Couldn\'t reach Lichess. Try again later.' : esc(x.message)}</p>` : login); }
  }, 250);
}
