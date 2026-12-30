// Starts the site and passes clicks, keys and address changes to the page you're on. The pages register themselves.
import * as remote from './remote.js';
import { cfg, saveCfg, study } from './state.js';
import { $, pages, page, here, go, show, step, board, say } from './ui.js';
import './studies.js';
import './flashplay.js';
import './create.js';
import './games.js';
import './puzzles.js';
import './rush.js';
import './mistakes.js';
import './mystats.js';
import './minigames.js';
import './crazy.js';
import './settings.js';
import * as account from './account.js';
import { hello } from './hello.js';

const st = () => { const { id } = here(); return id && study(id); };
const main = $('main');
main.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, p = page();
  if (d.do === 'flip') { board.flip(); show(); }
  else if (d.do) p.do[d.do]();
  else if (d.go) go(d.go);
  else if (d.step) step(p.cur().ply + +d.step);
  else if (d.ply) step(+d.ply);
  else p.click?.(d, st());
});
main.addEventListener('input', e => page().input?.(e.target));
main.addEventListener('change', e => page().change?.(e.target, st()));
main.addEventListener('submit', e => { e.preventDefault(); page().submit?.(e.target); });
main.addEventListener('toggle', e => page().toggle?.(e.target), true);
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'checkbox' || e.ctrlKey || e.metaKey || e.altKey) return;
  const p = page(), c = p.cur?.(); if (!c) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(c.ply + (e.key === 'ArrowLeft' ? -1 : 1)); }
  else p.key?.(e);
});

$('#logo').addEventListener('click', hello); // again when you press the logo

let was = null;
function navigated() {
  const { name } = here();
  if (was && was !== name) { pages[was].leave?.(name); say(); }
  if (was !== name) pages[name].enter?.(was);
  was = name; show();
}
addEventListener('hashchange', navigated);

const problem = await remote.finishLogin().catch(e => 'Lichess login failed: ' + e.message);
if (problem) say(problem);
account.open();
if (remote.auth() && !cfg.liUser) { cfg.liUser = remote.auth().name; saveCfg(); }
navigated();
if (document.body.classList.contains('hello')) hello();

// Safari on a phone can still pinch where it doesn't follow touch-action.
if (matchMedia('(pointer:coarse)').matches) document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
