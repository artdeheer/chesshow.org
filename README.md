# Chesshow

A static web app for learning chess openings and going over your own games. It has no server, no build step and no accounts of its own: progress is stored in your browser, and Stockfish runs there too.

## Run it

```
python3 serve.py
```

Then open http://localhost:8000. Opening `index.html` as a file doesn't work, because browsers block modules and the engine there.

## What it does

- **Studies:** the first page has your favourites; the big plus opens a window with all openings to add more, sorted by how many people like them if you want. There you can also make your own study: play moves on the board, and every way you go becomes a line. Give it a name, a colour, a picture, notes, arrows and groups, or paste a PGN. A study is a board with a panel beside it, and a switch between analysis and reply; the board stays where it is. Analysis lists the lines that are still possible from the position on the board, the most played on top; press a line to give it a colour of its own and an arrow. A second tab has the moves people play. A button shows all branches as a tree.
- **Reply:** the site plays the other side, you find the moves. An arrow with the right move only appears after a wrong move or when you ask for a hint. After the line Stockfish plays on until you go to the next position. Choose the line you play in the list, or all lines mixed.
- **Games:** import from chess.com, Lichess or a PGN. The openings you played are listed with how often you won. Stockfish reviews a game with a graph, accuracy, and a kind for every move, from brilliant to blunder; arrows show the move you played and the best one.
- **The board:** draw arrows and circles with the right mouse button (with shift, alt or both for other colours); a click removes them. The buttons under it show their names when you point at them, and on a phone as words.
- **Puzzles:** from Lichess, near your own puzzle rating, or from a small built-in set without ratings when Lichess can't be reached. The first hint names the piece and the second shows the move. One hint counts as half a point, a mistake or two hints as none. Time mode gives you one minute for as many puzzles as you can, from easy to hard, with at most three mistakes.
- **My mistakes:** puzzles from your own games: the moments where there was one good move and you played something else. More of your games are gone through by Stockfish when there are few left.
- **Stats:** your ratings on chess.com and Lichess (press one for its graph), puzzles, records, studies, games and minigames on one page.
- **Accounts:** optional, with Lichess or Google. They keep progress, records, likes and own studies, and put them on every device. No passwords and no email addresses. Google needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the settings of the Cloudflare Pages project; without them only Lichess is offered.
- **Minigames:** blind guessing shows a random board for a few seconds, then asks what stood on one square; the first board has one piece, every next one has one more, and it ends when you're wrong. Crazy puzzles are positions that would never happen in a game, such as ten queens against a knight, with a forced mate in 1 to 5.

Your progress and settings can be saved as a backup file and loaded again, under settings.

Keys: `enter` next position or puzzle, `a` analyze, `h` hint, `esc` back, arrow keys to step through moves.

## Change the look

Everything about the look is in `css/theme.css`: colours, fonts, sizes, corners, spacing and the board. Change the values there and the whole site follows. `css/style.css` only arranges things. The logo is `img/logo.svg` and the small icon is `img/favicon.svg`; `CLAUDE.md` says how to use them.

## Change the lines

To have another line come first in an opening, change it in `data/first-lines.js`. These lines come from the public list and weren't checked with an engine. The rest of this part is about the London.

Edit `data/lines.txt`, then rebuild and check:

```
pip install chess
python3 tools/build_lines.py
npm test
```

`#` starts a chapter (`title | goal | short name`), `=` starts a line (`title | id | goal`), and the moves follow on the next line. Text in `{}` explains the move before it. You may have only one move per position, and every line ends with your move. The build prints a warning for moves of yours more than 0.25 pawns worse than Stockfish's choice. Keep line ids stable, because saved progress uses them.

After changing the lines, run `python3 tools/build_replies.py` as well. It looks for Black replies the lines don't cover and writes White's answers to `data/replies.json`. That takes about 20 minutes.

The crazy puzzles come from `python3 tools/build_crazy.py` (needs `gcc`, about 13 minutes); `--verify` only checks the ones that are there.

The two tools for lines build the London unless you name another study from `STUDIES` in `tools/build_lines_engine.py`, which also says whose moves are learned. Evaluations in the data files are always from White's side.

`data/openings.json` comes from https://github.com/lichess-org/chess-openings (public domain). Rebuild it with `python3 tools/build_openings.py FOLDER`, where the folder holds that project's `a.tsv` to `e.tsv`.

`data/puzzles.json` has the built-in puzzles, made from the lines and the opening names with `python3 tools/build_puzzles.py` (about half an hour).

## Percentages without a login

Lichess only gives its opening statistics to people who are logged in. To show percentages in the London study to everyone, collect them once on your own computer:

1. Make a personal token at https://lichess.org/account/oauth/token. Give it any name and tick no permissions at all. Copy it; Lichess shows it once.
2. In the project folder, run `python3 tools/fetch_stats.py` and paste the token when it asks. Nothing shows while you paste. (Or put it in the environment variable `LICHESS_TOKEN`.) The token is never saved or shown.
3. Let it run. It asks one position per second, at most 11,800 in four rating groups, so it can take about four hours; positions that hardly any game reaches are skipped. `--groups 1` does only 1800 to 2200, in about an hour. Stop with ctrl+c whenever you like: the same command goes on where it stopped, and what's there already works.
4. Upload or commit both `data/stats.json` and `data/extra.json`. The second one tells the site that the first one exists.

Afterwards you can delete the token on the same Lichess page. Run the script again after changing the lines; it only asks for new positions. To collect everything afresh, delete `data/stats.json` first.

## The APIs

- **chess.com:** public data, username only, no login.
- **Lichess games:** public, username only.
- **Lichess puzzles:** public, asked ten at a time, with a difficulty that follows your puzzle rating.
- **Lichess opening statistics:** asked for the position on the board of a study if `data/stats.json` doesn't have it, and in a review while "what people play" is open. The rating comes from your Lichess games or account, from your chess.com rating converted to Lichess, or from a number you set; you choose in the settings. If nothing is known it's 1500. Needs a login (OAuth with PKCE, no scopes, no client secret). It works on `localhost` and over https. The token is stored in the browser's local storage.

## Hosting

Upload the folder to any static host with https. `tools`, `tests`, `serve.py`, `package.json` and `CLAUDE.md` aren't needed there.

## Licences of included parts

- `vendor/stockfish/`: Stockfish.js, GPL v3. See `vendor/stockfish/STOCKFISH-LICENSE.txt`. If you publish the site, link to the source: https://github.com/nmrugg/stockfish.js
- `vendor/chess.js`: chess.js 1.4.0, BSD 2-Clause.
- `js/pieces.js`: chess pieces by Colin M.L. Burnett (cburnett).
- `data/openings.json`: Lichess chess-openings, CC0.
- The colours in `css/theme.css` are our own, in a mood inspired by Monkeytype. No Monkeytype code is included.
