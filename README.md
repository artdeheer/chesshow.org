# Chesshow

A static web app for learning chess openings and going over your own games. It has no server, no build step and no accounts of its own: progress is stored in your browser, and Stockfish runs there too.

## Run it

```
python3 serve.py
```

Then open http://localhost:8000. Opening `index.html` as a file doesn't work, because browsers block modules and the engine there.

## What it does

- **Studies:** every opening has an analysis board with an evaluation bar, a list of lines, and flashplay. In the list, the selected line stands beside the opening's name; fold an opening out to select another one. The first main line is selected until you change that. "Further options" is for more than one line, smaller lines, other sensible replies, or only the lines you get wrong. "What people play" shows how often each move is played around your rating, from Lichess; it's there in game reviews too.
- **Flashplay:** the site plays the other side, you find the moves. An arrow with the right move only appears after a wrong move or when you ask for a hint. After the line Stockfish plays on until you go to the next position. It practises only the selected lines, and with a single line the next position starts somewhere else in it.
- **Games:** import from chess.com, Lichess or a PGN. The openings you played are listed with how often you won. Stockfish reviews a game with a graph, accuracy, and a kind for every move, from brilliant to blunder; arrows show the move you played and the best one.
- **Puzzles:** one puzzle at a time from Lichess, or from a small built-in set when Lichess can't be reached. The arrow only appears when you ask for a hint.
- **Minigames:** blind guessing shows a random board for 5 seconds, then asks what stood on one square.

Keys: `enter` next position or puzzle, `a` analyze, `h` hint, `esc` back, arrow keys to step through moves.

## Change the look

Everything about the look is in `css/theme.css`: colours, fonts, sizes, corners, spacing and the board. Change the values there and the whole site follows. `css/style.css` only arranges things. The logo is `img/logo.svg` and the small icon is `img/favicon.svg`; `CLAUDE.md` says how to use them.

## Change the lines

Edit `data/lines.txt`, then rebuild and check:

```
pip install chess
python3 tools/build_lines.py
npm test
```

`#` starts a chapter (`title | goal | short name`), `=` starts a line (`title | id | goal`), and the moves follow on the next line. Text in `{}` explains the move before it. You may have only one move per position, and every line ends with your move. The build prints a warning for moves of yours more than 0.25 pawns worse than Stockfish's choice. Keep line ids stable, because saved progress uses them.

After changing the lines, run `python3 tools/build_replies.py` as well. It looks for Black replies the lines don't cover and writes White's answers to `data/replies.json`. That takes about 20 minutes.

Both tools build the London unless you name another study from `STUDIES` in `tools/build_lines_engine.py`, which also says whose moves are learned. Evaluations in the data files are always from White's side.

`data/openings.json` comes from https://github.com/lichess-org/chess-openings (public domain). Rebuild it with `python3 tools/build_openings.py FOLDER`, where the folder holds that project's `a.tsv` to `e.tsv`.

`data/puzzles.json` has the built-in puzzles, made from the lines and the opening names with `python3 tools/build_puzzles.py` (about half an hour).

## The APIs

- **chess.com:** public data, username only, no login.
- **Lichess games:** public, username only.
- **Lichess puzzles:** public, one request per puzzle.
- **Lichess opening statistics:** only asked for while "what people play" is open. The rating comes from your Lichess games or account, from your chess.com rating converted to Lichess, or from a number you set; you choose in the settings. If nothing is known it's 1500. Needs a login (OAuth with PKCE, no scopes, no client secret). It works on `localhost` and over https. The token is stored in the browser's local storage.

## Hosting

Upload the folder to any static host with https. `tools`, `tests`, `serve.py`, `package.json` and `CLAUDE.md` aren't needed there.

## Licences of included parts

- `vendor/stockfish/`: Stockfish.js, GPL v3. See `vendor/stockfish/STOCKFISH-LICENSE.txt`. If you publish the site, link to the source: https://github.com/nmrugg/stockfish.js
- `vendor/chess.js`: chess.js 1.4.0, BSD 2-Clause.
- `js/pieces.js`: chess pieces by Colin M.L. Burnett (cburnett).
- `data/openings.json`: Lichess chess-openings, CC0.
- The colours in `css/theme.css` follow Monkeytype's "serika" themes. No Monkeytype code is included.
