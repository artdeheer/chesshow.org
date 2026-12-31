// Theme, and moving your progress to another browser.
import { save, esc, cfg, saveCfg, prog, saveProg, mini, saveMini, tidyCfg, myRating, ratingBy, ratingFrom, read, loadOwn } from './state.js';
import { $, addPage, show, say, messageLine, info, icon } from './ui.js';
import * as flashplay from './flashplay.js';
import { play } from './sound.js';

const KEPT = ['puzzleRating', 'rush', 'own', 'likes']; // also in a backup; the studies you made and your likes aren't erased with your progress
const THEMES = ['dark', 'light']; // each one is a block in css/theme.css; the first is the default, and ICONS in ui.js has a picture for each
const setTheme = t => { cfg.theme = t; document.documentElement.dataset.theme = t; saveCfg(); };
const RATINGS = [['lichess', 'lichess account'], ['chesscom', 'convert from chess.com'], ['own', 'set it myself']];
const HOW = 'We take your newest blitz or rapid rating on chess.com and look up what players with that rating have on Lichess. The numbers were measured on people who play on both sites (<a href="https://chessgoals.com/rating-comparison/" target="_blank" rel="noopener">ChessGoals</a>, July 2026; rapid from <a href="https://chessiro.com/chess-rating-converter" target="_blank" rel="noopener">Chessiro</a>). About half of them are within 90 points of it.';
function ratingView() {
  const by = ratingBy(), r = ratingFrom(by);
  const note = by === 'own' ? '' : r ? (r.theirs ? `${r.theirs} on chess.com is about ${r.rating} on Lichess.` : `Your rating there is ${r.rating}.`)
    : `${by === 'lichess' ? 'Log in with Lichess or import your Lichess games first.' : 'Import your chess.com games first.'} Until then it's ${myRating()}.`;
  return `<div class="stack"><h3>lichess rating, for "what people play"</h3><div class="joined" role="group" aria-label="lichess rating">${RATINGS.map(([v, t]) => `<button data-rating-by="${v}" aria-pressed="${by === v}">${t}</button>`).join('')}</div>
  ${by === 'own' ? `<input id="own" type="text" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="your Lichess rating" placeholder="${myRating()}" value="${esc(cfg.ownRating || '')}">` : `<div class="row note"><p class="soft" id="rating">${note}</p>${by === 'chesscom' ? info('how is this converted?', HOW) : ''}</div>`}</div>`;
}
let confirmReset = false;
const settingsView = () => `<h2>settings</h2>
  <div class="stack"><h3>theme</h3><div class="joined" role="group" aria-label="theme">${THEMES.map(t => `<button data-theme-set="${t}" aria-pressed="${(cfg.theme || THEMES[0]) === t}">${icon(t)}${t}</button>`).join('')}</div></div>
  <div class="stack"><h3>sound</h3><div class="joined" role="group" aria-label="sound">${['on', 'off'].map(x => `<button data-sound="${x}" aria-pressed="${!!cfg.quiet === (x === 'off')}">${icon(x)}${x}</button>`).join('')}</div></div>
  <div class="stack"><h3>when a pawn promotes</h3><div class="joined" role="group" aria-label="when a pawn promotes">${[['', 'let me choose'], ['1', 'always a queen']].map(([v, t]) => `<button data-queen="${v}" aria-pressed="${!!cfg.queen === !!v}">${t}</button>`).join('')}</div></div>
  ${ratingView()}
  <div class="stack"><h3>your progress is saved in this browser</h3><div class="row"><button class="press" data-do="export">${icon('save')}save a backup</button><button class="press" data-do="import">${icon('load')}load a backup</button><input type="file" id="file" accept=".json" hidden><button class="danger" data-do="reset">${confirmReset ? 'click again to erase' : 'erase'}</button></div>${messageLine('')}</div>
  <p class="soft">The London lines were chosen with help from Claude and checked with Stockfish 19. Names of openings come from the public-domain Lichess openings list. If you like an opening, only the like is counted, without your name. Stockfish is <a href="https://github.com/nmrugg/stockfish.js">free software under the GPL</a>. The chess pieces are by <a href="https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces">Colin M.L. Burnett</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>).</p>`;

async function importFile(f) {
  try {
    const d = JSON.parse(await f.text()); if (!d.progress?.cards || !d.progress?.done) throw 0;
    prog.s = d.progress; saveProg(); Object.assign(cfg, d.settings); tidyCfg(); Object.assign(mini, d.minigames); saveMini(); for (const k of KEPT) if (d[k]) save(k, d[k]); loadOwn(); setTheme(cfg.theme || THEMES[0]); flashplay.reset(); say('Backup loaded.'); show();
  } catch { say('That file isn\'t a backup from this site.'); }
}

addPage('settings', {
  tab: 'settings', panel: settingsView, leave() { confirmReset = false; },
  click(d) { if (d.themeSet) { setTheme(d.themeSet); show(); } if (d.sound) { cfg.quiet = d.sound === 'off'; saveCfg(); play('right'); show(); } if (d.queen != null) { cfg.queen = !!d.queen; saveCfg(); show(); } if (d.ratingBy) { cfg.ratingBy = d.ratingBy; saveCfg(); show(); } },
  change(e) {
    if (e.id === 'file' && e.files[0]) importFile(e.files[0]);
    if (e.id === 'own') { const n = parseInt(e.value); cfg.ownRating = n ? Math.max(400, Math.min(3500, n)) : null; saveCfg(); show(); }
  },
  do: {
    export() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ progress: prog.s, settings: cfg, minigames: mini, ...Object.fromEntries(KEPT.map(k => [k, read(k)])) })], { type: 'application/json' })); a.download = 'chesshow-backup.json'; a.click(); },
    import() { $('#file').click(); },
    reset() { if (!confirmReset) { confirmReset = true; return show(); } prog.s = { cards: {}, done: {} }; saveProg(); Object.keys(mini).forEach(k => delete mini[k]); saveMini(); save('puzzles', null); ['puzzleRating', 'rush'].forEach(k => save(k, null)); flashplay.reset(); confirmReset = false; say('Progress erased.'); show(); },
  },
});
