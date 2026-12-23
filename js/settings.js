// Theme, rating, and moving your progress to another browser.
import { esc, cfg, saveCfg, prog, saveProg } from './state.js';
import { $, addPage, show, say, messageLine } from './ui.js';
import * as flashplay from './flashplay.js';

const THEMES = ['dark', 'light']; // each one is a block in css/theme.css; the first is the default
const setTheme = t => { cfg.theme = t; document.documentElement.dataset.theme = t; saveCfg(); };
let confirmReset = false;
const settingsView = () => `<h2>settings</h2>
  <div><h3>theme</h3><div class="pick">${THEMES.map(t => `<button data-theme-set="${t}" aria-pressed="${(cfg.theme || THEMES[0]) === t}">${t}</button>`).join('')}</div></div>
  <label>your rating, for the lichess statistics<input id="rt" type="number" inputmode="numeric" min="600" max="3000" step="50" value="${esc(cfg.rating)}"></label>
  <div class="stack"><h3>your progress is saved in this browser</h3><div class="row"><button data-do="export">export</button><button data-do="import">import</button><input type="file" id="file" accept=".json" hidden><button class="bare" data-do="reset">${confirmReset ? 'click again to erase everything' : 'erase'}</button></div>${messageLine('')}</div>
  <p class="soft">The London lines were chosen with help from Claude and checked with Stockfish 19. Other studies use the names and moves from the public-domain Lichess openings list, and those moves aren't all good ones. Stockfish is <a href="https://github.com/nmrugg/stockfish.js">free software under the GPL</a>.</p>`;

async function importFile(f) {
  try {
    const d = JSON.parse(await f.text()); if (!d.progress?.cards || !d.progress?.done) throw 0;
    prog.s = d.progress; saveProg(); Object.assign(cfg, d.settings); setTheme(cfg.theme || THEMES[0]); flashplay.reset(); say('Progress imported.'); show();
  } catch { say('That file isn\'t an export from this site.'); }
}

addPage('settings', {
  tab: 'settings', panel: settingsView, leave() { confirmReset = false; },
  click(d) { if (d.themeSet) { setTheme(d.themeSet); show(); } },
  change(e) { if (e.id === 'rt') { cfg.rating = +e.value || 1500; saveCfg(); } if (e.id === 'file' && e.files[0]) importFile(e.files[0]); },
  do: {
    export() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ progress: prog.s, settings: cfg })], { type: 'application/json' })); a.download = 'chesshow-progress.json'; a.click(); },
    import() { $('#file').click(); },
    reset() { if (!confirmReset) { confirmReset = true; return show(); } prog.s = { cards: {}, done: {} }; saveProg(); flashplay.reset(); confirmReset = false; say('Progress erased.'); show(); },
  },
});
