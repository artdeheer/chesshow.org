# Chesshow

Static chess site: studies, reply (practise lines, `flashplay` in the code), and Stockfish review of your own games. Plain HTML, CSS and JavaScript modules, no framework and no build step. Read `README.md` for how to run it and how to change the lines.

## Rules

- **Simplistic.** Every screen shows as little as possible. Before adding a button or text, see if something can go instead. Extra options belong behind a `<details>`.
- **The look.** The colours are our own dark blue-grey, warm white and gold (inspired by Monkeytype; don't copy its theme values), the fonts are Roboto Mono and Lexend Deca, and the shapes are like chess.com's: a panel card beside the board, chunky buttons, marks on the board. The top bar has no background: only the logo and plain links, each with its icon (book, pawn, puzzle piece, gamepad). On a phone those four are a bar at the bottom, with the icon above the name. No chess.com logo, artwork or name in the design. Colours, fonts, sizes and corners live only in `css/theme.css`. Never put a colour or font in `css/style.css`, in HTML or in JavaScript; use the names from `theme.css`, and add a name there if one is missing.
- **Words.** Openings are called *studies*, practising is *reply* (you reply to the moves of the site; still `flashplay` and `#play-` in the code). Interface text is short and lowercase, but the name is written "Chesshow", and the menu, titles, switches and minigames are in capitals in their own font (CSS does that, write the text in lowercase; put chess moves in `class="san"`); explanations are normal sentences.
- **Checked moves only.** London moves are checked with Stockfish. Never add a White move the build tool warns about without a note that says why.
- **Saved progress must survive.** Don't rename line ids or `localStorage` keys (`progress`, `settings`, `games`, `reviews`, `lichess`, `puzzles`, `puzzleRating`, `rush`, `missed`, `ratings`, `history`, `minigames`, `own`, `ownGone`, `likes`, `likesBy`, `account`) without converting what's stored.
- **Hardly any server, and no tracking.** The browser talks directly to chess.com and Lichess. On the server are only likes (`functions/api/likes.js`) and optional accounts (`functions/api/[[path]].js`): Cloudflare Pages Functions with a D1 database (`DB`, tables in `migrations/`; the dev site has its own database, never use the real one there). No passwords, email addresses, tokens or games on the server. The site must keep working without it.

## Logo and favicon

The owner chose these two. Use them as they are; don't draw, generate or pick another logo.

| Use | File | What it is |
|---|---|---|
| Logo: site header, about page, README, anything 48px or larger | `img/logo.svg` | Knight in the shape of a question mark: small ear, block mane, a neck that narrows to a tip, and a round dot (design T7) |
| Favicon and app icons, anything smaller than 48px | `img/favicon.svg` | The same knight without the mane, with a thicker neck and a larger eye and dot, yellow on a dark grey rounded square |

- **The logo in the site is the accent colour**, in every theme, through `--logo` in `theme.css`. No gradient, shadow or outline. The favicon has the same yellow and grey as the dark theme (`--accent` and `--bg`), written in the file itself because it can't read `theme.css`.
- Browsers hold on to an old favicon: after changing it, raise the number behind `favicon.svg?v=` in `index.html`.
- `logo.svg` uses `currentColor`, so put the SVG inline in the HTML and set its `color` in CSS, through a name in `theme.css`. In an `<img>` it is always black.
- The owner asked for a short animation of the logo when the first page opens: the dot falls, and the knight flows out of it (`js/hello.js`, `body.hello` in `style.css`). It has to end as the exact logo. For that the dot is a path of its own in `index.html`, the shapes are the same.
- Apart from that, don't redraw, stretch, rotate, mirror or crop them, and don't add a base under the knight. The dot is part of the logo. Keep some empty space around it.
- `img/apple-touch-icon.png` is the icon on the home screen of a phone: the full logo, yellow on dark grey, 180px, square because the phone rounds the corners itself. Raise its `?v=` in `index.html` after changing it.
- For another format or size (PNG, `.ico`, apple-touch-icon), export it from these SVGs.

## Test before every commit

```
python3 tools/build_headers.py   # after every change: gives changed files a new version
npm test                 # logic and accounts on the server, some seconds
npm install              # once, for the browser test
npx playwright install chromium   # once, if Chrome isn't installed
npm run test:browser     # clicks through the whole site, about half a minute
SHOTS=/tmp/shots npm run test:browser   # also keeps screenshots; look at them after a visual change
```

The browser test replaces chess.com and Lichess with made-up answers, so it says nothing about the real sites.

## Who owns what

| Area | Files |
|---|---|
| Content: lines and explanations | `data/`, `tools/` |
| Training: studies, analysis board, flashplay | `js/studies.js`, `js/create.js`, `js/own.js`, `js/likes.js`, `js/account.js`, `js/sync.js`, `functions/`, `js/flashplay.js`, `js/puzzles.js`, `js/rush.js`, `js/mistakes.js`, `js/mystats.js`, `js/ratings.js`, `js/board.js`, `js/people.js`, `js/explore.js`, `js/branches.js`, `js/stats.js` |
| Games: import and review | `js/games.js`, `js/remote.js`, `js/engine.js`, `js/reviewing.js` |
| Minigames: the list, blind guessing and crazy puzzles | `js/minigames.js`, `js/blind.js`, `js/crazy.js` |
| Shared, one agent at a time | `js/core.js`, `js/state.js`, `js/ui.js`, `js/app.js`, `js/settings.js`, `css/`, `index.html`, `tests/` |

- Work on your own branch in your own git worktree. Stay in your own files. If you need a change in a shared file, make it a small separate commit.
- Merge one finished task at a time, with both tests passing.

## How the code fits together

- `core.js`: logic without any page code (lines, spaced repetition, game review). Tested in Node.
- `state.js`: loaded data, settings and progress.
- Which lines flashplay practises is saved in `settings.sel[study id]` as `{ lines: [ids], any, weak }`; nothing saved means only the first main line, and there's always at least one. Read it with `sel(st)` and change it with `choose(st, {...})`, never directly. `selection()` in `core.js` also reads the older `{ off, on }` form, which can still come from old visitors and backup files; keep that working.
- Studies on the first page are your favourites: `favourites()` and `favourite(id)` in `state.js`, saved in `settings.fav`; `data/studies.js` has the ones you start with. The window behind the big plus has all openings.
- The analysis has two tabs. *Lines*: every line still possible from the board, the most played next move on top; a line you press gets one of the colours `--line-0` to `--line-7` and an arrow in it (`picks` and `colours()` in `studies.js`). *Moves*: the moves with their percentage; pressing one plays it.
- `index.html` draws placeholders until the site is loaded (`body.loading`, the small script under `main`) and preloads every file in `js/`; a new page or file has to be added there, and the browser test checks the files.
- Studies people make: `own.js` has the logic without page code (what's saved, reading a PGN with variations, `playMove()`), `create.js` the page (`#edit-`), and `state.js` saves them under `own`. `clean()` checks what comes out of storage or a backup. Notes and drawings are kept per position. A pencil on another study makes a copy to change.
- Accounts: `account.js` is the page and the saving, `sync.js` puts two versions together (tested in Node). What goes along is listed in `KEYS`, in `sync.js` and in `functions/api/[[path]].js`; a new thing people can reach belongs in both, with a rule in `HOW` in `sync.js`, and in `privacy.html`. `save()` in `remote.js` tells `account.js` that something changed. `tests/server.js` runs the site with its functions and a database in memory: `node tests/server.js 8080`.
- Browsers keep files for four hours on chesshow.org (a Cloudflare setting), so every file in `js/`, `css/` and `data/` has a version from its content: `?v=` in the HTML, and an import map in `index.html` for modules and `dataFile()` (data). `tools/build_headers.py` writes them; `npm test` fails if you forgot. Cloudflare must not send the list of files ahead of the page (`data-no-hint` and `! Link` prevent that), because then browsers ignore the import map and the page can get stuck. Ask for a data file with `dataFile('x.json')` from `state.js`.
- `_headers` says what browsers may load. The same tool writes it; the list of other sites is in there.
- The footer in `index.html` (what the site is, privacy, terms) shows only on the first page. Google requires it for the login, so don't remove it. www goes to the address without www, in the first script of `index.html` and in the login.
- The owner wants no zooming on a phone, anywhere: `touch-action` on `*` in `style.css`, the viewport in the HTML, and `gesturestart` in `app.js`. Scrolling has to keep working, so don't put `touch-action:none` on more than the board.
- `likes.js`: hearts. Your own are in `likes`; without the server there are no numbers, but liking works.
- You choose the line you play in reply (`linesHtml()`): one line, or all main lines mixed.
- Analysis (`#study-`) and reply (`#play-`) are two halves of one page: `head()` in `studies.js` is the shared top of the panel with the switch. The board must stay in exactly the same place; the browser test checks that.
- How much is learned: `prog.share(lines)`, the share of moves you got right the last time. How many replies you gave: `prog.reply()` and `prog.replies(study)`, saved in `progress.replies`.
- `ui.js`: board, address bar and drawing. The comment at the top lists what a page can do.
- Buttons: an icon with a name under the board goes through `toolbar()` (flashplay, puzzles) or `stepBar()` (review), going back through `backButton()`, all in `ui.js`. A toolbar button that can't be used is dimmed with a state, never left out, so nothing moves; its action has to check that too. Text above the board gets a fixed height, for the same reason.
- `data/first-lines.js`: which main line comes first in well-known openings. Only names of main lines from `openings.json`; nothing there was checked with an engine.
- Each page registers itself with `addPage(name, {...})`. `app.js` passes clicks and keys to the page you're on: `data-do="x"` calls `do.x()`, other `data-*` buttons go to `click()`.
- Text from games, PGNs or Lichess goes through `esc()` before it becomes HTML.
- `people.js`: "what people play", the Lichess statistics in the review. It asks nothing while it's closed.
- The page of a study: `explore.js` has the logic without page code (which moves to show, line and opening names by position, the tree and its layout), `branches.js` draws the tree in a window over the page (`<dialog>`), and `studies.js` the moves and arrows. `look()` works out what's known about the position; `refresh()` updates only the list and the arrows when statistics or engine moves come in, so a piece you picked up stays picked up.
- `stats.js`: how often moves are played, from `data/stats.json`, otherwise live from Lichess with a login. Never show a percentage that doesn't come from there. `data/extra.json` says whether `stats.json` exists, because asking for a missing file gives an error in the console. `tools/fetch_stats.py` writes both; never make up a `stats.json`.
- `puzzles.js`: your puzzle rating is `puzzleRating` (`ratePuzzle()` in `core.js`) and picks the difficulty at Lichess. Analyze and next only come when a puzzle is solved. The first hint shows the piece, the second one the move.
- `mistakes.js`: puzzles from your own games. `missed()` in `core.js` finds them in the saved reviews (one good move, the others at least 10% worse, and you lost 10% or more); `reviewing.js` lets the engine go through a game, for this and for the game review. Solved ones are in `missed` (`{ done: [game#ply], n }`). `puzzleModes()` in `ui.js` is the small menu under the board with the three kinds of puzzles; it has to stay small.
- `rush.js`: time mode, one minute or three mistakes; the clock starts with the first move. Its record is `rush` (`rushed()`), and it doesn't change your puzzle rating. `mystats.js`: the page with everything you reached; ratings of chess.com and Lichess are asked with only the names, at most once an hour, and kept in `ratings`. Pressing one shows its graph: `ratings.js` has the logic and the picture without page code; chess.com has no list of old ratings, so they come from your games, month by month, and finished months are kept in `history`. How many replies you got right is never shown as a number; only the cards on the first page show how far you are with a study, as a percentage. (`stats.js` is something else: how often opening moves are played.)
- What a pawn becomes: the board asks (`ask()` in `board.js`), unless `cfg.queen` is on; a page with `choose: true` (crazy puzzles) always asks.
- `board.js`: drawing with the right mouse button is in the board itself, on every page. Class names on squares are `goal`, `take`, `tip`, `sel`, `lm`, `bad`; `pre`; don't use those for anything else. `soon()` of a page lets you pick up a piece, or play it ahead, while the other side is about to move.
- `sound.js`: sounds are made in the browser, no files; off when `cfg.quiet`. Few and soft. The board says what to play for a move, a capture and a mistake (`board.heard`); `solved` goes as fast as the wave of light over the board.
- The graph of your puzzle rating comes from `puzzleRating.days`, `[day, rating]` for every day you solved a rated one (`dayRatings()` in `ratings.js`).
- `minigames.js`: the list of minigames and their pages. `blind.js` makes the random boards for blind guessing, without page code; how long you see them is at its top. A run starts with one piece and adds one every board until you're wrong; the record is `minigames.pieces`.
- `crazy.js`: the minigame crazy puzzles. `data/crazy.json` comes from `tools/build_crazy.py`, which verifies every mate by exhaustive search; don't edit the positions or solutions by hand (titles are fine, but put them in the script too). The page trusts that until the last move only one move keeps the mate in time.
- `engine.js`: `analyse()` is for what's on the board and runs one search at a time; a new one cancels the old one, which then returns `null`. `all()` divides the positions of a game over two to four engines and is only for the review.

## Known limits

- Checked studies (`checked: true`, now only the London) work for White only. The other studies work for both colours but come from a public list of names, and include bad moves.
