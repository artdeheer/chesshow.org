"""Collect how often moves are played in every position of the London study, from the Lichess opening statistics.

Usage: python3 tools/fetch_stats.py [--wait SECONDS] [--groups N] [--check]
Writes data/stats.json, and the date in data/extra.json so that the site knows the file is there. Only needs Python 3.

Lichess asks for a login. Make a personal token without any permissions at https://lichess.org/account/oauth/token
and paste it when this asks for it, or put it in the environment variable LICHESS_TOKEN. It's never saved or shown.
Stop with ctrl+c whenever you like; the next run goes on where this one stopped.
"""
import argparse, datetime, getpass, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / 'data'
OUT, EXTRA = DATA / 'stats.json', DATA / 'extra.json'
GROUPS = ['1800,2000', '1400,1600', '1000,1200', '2200,2500']  # pairs like in js/remote.js; the first ones are fetched first
FEW = 5       # positions that fewer games than this reach say nothing, so they're skipped
KEEP = 6      # moves to keep per position, besides the ones in the study

# ---------- just enough chess to follow the lines: the site looks positions up by the first four parts of the FEN ----------
START = 'rnbqkbnrpppppppp' + '.' * 32 + 'PPPPPPPPRNBQKBNR'  # a8, b8, ... h1
JUMPS = {'N': [(1, 2), (2, 1), (-1, 2), (-2, 1), (1, -2), (2, -1), (-1, -2), (-2, -1)], 'K': [(x, y) for x in (-1, 0, 1) for y in (-1, 0, 1) if x or y]}
JUMPS['B'] = [(1, 1), (1, -1), (-1, 1), (-1, -1)]; JUMPS['R'] = [(1, 0), (-1, 0), (0, 1), (0, -1)]; JUMPS['Q'] = JUMPS['K']

class Board:
    def __init__(s, sq=START, white=True, castle='KQkq', ep=None): s.sq, s.white, s.castle, s.ep = list(sq), white, castle, ep
    def reach(s, a, b):  # can the piece on a get to b (or take there), looking only at how it moves?
        p = s.sq[a].upper(); dx, dy = b % 8 - a % 8, b // 8 - a // 8
        if p == 'P':
            up = -1 if s.sq[a].isupper() else 1
            if dx: return abs(dx) == 1 and dy == up and (s.sq[b] != '.' or b == s.ep)
            return s.sq[b] == '.' and (dy == up or dy == 2 * up and a // 8 == (6 if up < 0 else 1) and s.sq[a + 8 * up] == '.')
        if p in 'NK': return (dx, dy) in JUMPS[p]
        if not (dx == 0 or dy == 0 or abs(dx) == abs(dy)): return False
        n = max(abs(dx), abs(dy)); step = (dx // n, dy // n)
        return step in JUMPS[p] and all(s.sq[a + i * (step[0] + 8 * step[1])] == '.' for i in range(1, n))
    def safe(s, white):  # is this side's king not attacked?
        k = s.sq.index('K' if white else 'k')
        return not any(p != '.' and p.isupper() != white and s.reach(a, k) for a, p in enumerate(s.sq))
    def go(s, a, b, promote=''):
        n = Board(s.sq, not s.white, s.castle); p = n.sq[a]
        if p in 'Pp' and b == s.ep: n.sq[a // 8 * 8 + b % 8] = '.'
        n.sq[b], n.sq[a] = (promote if s.white else promote.lower()) or p, '.'
        if p in 'Kk' and abs(a - b) == 2: rook = b + 1 if b > a else b - 2; n.sq[(a + b) // 2], n.sq[rook] = n.sq[rook], '.'
        for corner, c in ((63, 'K'), (56, 'Q'), (7, 'k'), (0, 'q'), (60, 'KQ'), (4, 'kq')):
            if corner in (a, b): n.castle = ''.join(x for x in n.castle if x not in c)
        if p in 'Pp' and abs(a - b) == 16: n.ep = (a + b) // 2
        return n
    def play(s, san):
        if san.startswith('O-O'): a = 60 if s.white else 4; return s.go(a, a - 2 if san.startswith('O-O-O') else a + 2)
        m = re.fullmatch(r'([NBRQK]?)([a-h]?)([1-8]?)x?([a-h])([1-8])(?:=([NBRQ]))?[+#]?', san); piece = m[1] or 'P'
        b = 'abcdefgh'.index(m[4]) + 8 * (8 - int(m[5])); found = []
        for a, p in enumerate(s.sq):
            if p != (piece if s.white else piece.lower()) or m[2] and 'abcdefgh'[a % 8] != m[2] or m[3] and str(8 - a // 8) != m[3] or not s.reach(a, b): continue
            n = s.go(a, b, m[6] or '')
            if n.safe(s.white): found.append(n)
        if len(found) != 1: sys.exit(f'{san} is not a clear move in {s.key()}')
        return found[0]
    def key(s):
        rows = '/'.join(re.sub(r'\.+', lambda x: str(len(x[0])), ''.join(s.sq[r:r + 8])) for r in range(0, 64, 8)); ep = '-'
        if s.ep is not None and any(p == ('P' if s.white else 'p') and s.reach(a, s.ep) and s.go(a, s.ep).safe(s.white) for a, p in enumerate(s.sq)): ep = 'abcdefgh'[s.ep % 8] + str(8 - s.ep // 8)
        return f"{rows} {'w' if s.white else 'b'} {s.castle or '-'} {ep}"

def positions():  # { position: { moves: the study's moves here, from: [(position before, move)] } }, short ways first
    main, more = (json.loads((DATA / f).read_text(encoding='utf-8')) for f in ('repertoire.json', 'replies.json'))
    lines = [l['m'] for c in main['ch'] for l in c['lines']] + [l['m'] for l in more['lines']]; start = Board(); boards = {(): start}
    out = {start.key(): dict(moves=[], came=[])}; keys = {(): start.key()}
    for n in range(1, max(map(len, lines)) + 1):
        for l in lines:
            p = tuple(l[:n])
            if len(l) < n or p in boards: continue
            boards[p] = boards[p[:-1]].play(p[-1]); k, was = boards[p].key(), keys[p[:-1]]; keys[p] = k
            if p[-1] not in out[was]['moves']: out[was]['moves'].append(p[-1])
            x = out.setdefault(k, dict(moves=[], came=[]))
            if (was, p[-1]) not in x['came']: x['came'].append((was, p[-1]))
    missing = [k for k in {**more['pos'], **main['pos']} if k not in out]
    if missing: print(f'note: {len(missing)} positions in the data are not on any line')
    return out

# ---------- the answers, kept as short text: "games,move,games,move,games" ----------
def pack(d, study):
    count = lambda m: m['white'] + m['draws'] + m['black']
    total = count(d); moves = sorted(d['moves'], key=count, reverse=True)
    keep = [m for i, m in enumerate(moves) if m['san'] in study or i < KEEP and count(m) * 100 >= total]
    none = [m for m in study if m not in {x['san'] for x in moves}] if total == sum(map(count, moves)) else []  # nobody played these
    return ','.join([str(total)] + [f"{m['san']},{count(m)}" for m in keep] + [m + ',0' for m in none])
def rare(pos, k, i, done, gone):  # does every known way to this position say that hardly any game gets here?
    if not pos[k]['came']: return False
    for was, san in pos[k]['came']:
        text = done.get(was, [''] * len(GROUPS))[i]
        if not text:
            if (was, i) in gone: continue
            return False
        l = text.split(','); n = dict(zip(l[1::2], map(int, l[2::2])))
        # A move that isn't there: Lichess left it out, or nobody played it. The games that are left over are the most it can have.
        if n.get(san, int(l[0]) - sum(n.values())) >= FEW: return False
    return True

def write(path, data):  # first next to it, so that a stop halfway never leaves half a file
    tmp = path.with_suffix('.tmp'); tmp.write_text(json.dumps(data, separators=(',', ':')), encoding='utf-8'); os.replace(tmp, path)
def store(done, order):
    if not done: return
    site = sorted(GROUPS, key=lambda g: int(g.split(',')[0]))  # the site wants them from low to high
    write(OUT, dict(groups=site, pos={k: [done[k][GROUPS.index(g)] for g in site] for k in order if any(done.get(k, ()))}))
    extra = json.loads(EXTRA.read_text(encoding='utf-8')) if EXTRA.exists() else {}
    write(EXTRA, {**extra, 'stats': datetime.datetime.now().strftime('%Y-%m-%d-%H%M')})

class Stay(urllib.request.HTTPRedirectHandler):  # the token goes to Lichess and nowhere else
    def redirect_request(s, *a): return None
opener = urllib.request.build_opener(Stay)
def ask(server, token, key, group, pause):
    url = server + '/lichess?' + urllib.parse.urlencode(dict(variant='standard', fen=key + ' 0 1', speeds='blitz,rapid,classical', ratings=group, moves=30, topGames=0, recentGames=0))
    tries = 0
    while True:
        try:
            with opener.open(urllib.request.Request(url, headers={'Authorization': 'Bearer ' + token, 'User-Agent': 'opening-statistics-script', 'Accept': 'application/json'}), timeout=30) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429: print(f'\nLichess asks for a break, waiting {pause:g} seconds', flush=True); time.sleep(pause); continue
            if e.code in (401, 403): raise SystemExit('\nLichess does not accept this token. Make a new one at https://lichess.org/account/oauth/token')
            why = f'error {e.code}'
            if e.code < 500: raise SystemExit(f'\nLichess answered with {why}.')
        except (OSError, ValueError) as e: why = type(e).__name__
        tries += 1
        if tries == 5: raise SystemExit(f'\nLichess can\'t be reached ({why}). Run this again later; it goes on from here.')
        print(f'\n{why}, trying again', flush=True); time.sleep(min(pause, 10))

def main():
    a = argparse.ArgumentParser(description='Collect how often moves are played in the London study. The token is asked for, or read from LICHESS_TOKEN.')
    a.add_argument('--wait', type=float, default=1, help='seconds between requests (default 1)')
    a.add_argument('--groups', type=int, default=len(GROUPS), choices=range(1, len(GROUPS) + 1), help='how many rating groups, in this order: ' + ' '.join(GROUPS))
    a.add_argument('--check', action='store_true', help='only count what is left to do')
    a.add_argument('--server', default='https://explorer.lichess.org', help=argparse.SUPPRESS); a.add_argument('--pause', type=float, default=60, help=argparse.SUPPRESS)  # for trying this out
    o = a.parse_args()
    if not re.match(r'https://explorer\.lichess\.org$|http://(localhost|127\.0\.0\.1):\d+$', o.server): a.error('unknown server')
    print('reading the lines'); pos = positions(); done = {}
    if OUT.exists():
        old = json.loads(OUT.read_text(encoding='utf-8'))
        done = {k: [dict(zip(old['groups'], v)).get(g, '') for g in GROUPS] for k, v in old['pos'].items() if k in pos}
    todo = [(k, i) for k in pos for i in range(o.groups) if not (k in done and done[k][i])]
    print(f'{len(pos)} positions, {o.groups} rating groups, at most {len(todo)} requests left')
    if o.check or not todo: return
    token = os.environ.get('LICHESS_TOKEN', '').strip() or getpass.getpass('Lichess token (nothing shows while you paste): ').strip()
    if not token.isascii() or not token.isprintable() or not token: sys.exit('That is not a token.')
    began, asked, gone = time.time(), 0, set()
    try:
        for n, (k, i) in enumerate(todo, 1):
            if rare(pos, k, i, done, gone): gone.add((k, i)); continue
            if asked: time.sleep(o.wait)
            done.setdefault(k, [''] * len(GROUPS))[i] = pack(ask(o.server, token, k, GROUPS[i], o.pause), pos[k]['moves']); asked += 1
            if asked % 50 == 0: store(done, pos)
            left = (time.time() - began) / n * (len(todo) - n) / 60
            print(f'\r{n} of {len(todo)} ({len(gone)} skipped, too few games), at most {left:.0f} minutes left   ', end='', flush=True)
        print('\ndone')
    except KeyboardInterrupt: print('\nstopped; run this again to go on from here')
    finally: store(done, pos)

if __name__ == '__main__': main()
