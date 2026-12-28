"""Makes data/crazy.json: positions that could never happen, with a forced mate.

    pip install chess
    python3 tools/build_crazy.py            # about 13 minutes on 2 cores
    python3 tools/build_crazy.py --quick    # a rough set in 2 minutes, to try a theme
    python3 tools/build_crazy.py --verify   # only checks the file that's there

crazy_search.c looks for positions: it fills a theme (below) at random and keeps changing the position as long as the
solution gets longer, stricter and funnier. What it finds is then searched again without any limit, and checked with
python-chess:
  - it's mate in exactly n against every defence, and only one first move does it;
  - every later move of the solution is the only one too, except the last, where any mate counts;
  - the defence in the file holds out as long as possible.
Half of the puzzles are turned round, so that Black gives mate.
"""
import hashlib, json, os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
import chess

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'data', 'crazy.json')
WISHES = ['quiet', 'kings', 'under', 'pawnmate', 'knightmate', 'promos', 'threat', 'sac']

SHAPES = {  # # is where the losing side stands, all of it
    'wall': '######## #......# #......# #......# #......# #......# #......# ########',
    'heart': '........ .##..##. ######## ######## .######. ..####.. ...##... ........',
    'smile': '..####.. .#....#. #.#..#.# #......# #.#..#.# #..##..# .#....#. ..####..',
    'cross': '#......# .#....#. ..#..#.. ...##... ...##... ..#..#.. .#....#. #......#',
    'guards': '........ .#####.. .#####.. .#####.. .#####.. .#####.. ........ ........',
    'dark': '.#.#.#.# #.#.#.#. .#.#.#.# #.#.#.#. .#.#.#.# #.#.#.#. .#.#.#.# #.#.#.#.',
    'hi': '........ #.#..### ###...#. #.#...#. #.#..### ........ ........ ........',
    'stripes': '######## ........ ######## ........ ######## ........ ........ ........',
    'seventh': '........ ######## ........ ........ ........ ........ ........ ........',
}
# name: winning side, losing side, mate in, wishes and extras, how many to keep, titles (up to 24 letters, for a phone)
THEMES = {
    'ten': ('P2-5 N1-3 B0-1 R0-1', 'Q10 P0-4', '2-3', {}, 3, ['ten queens, no plan', 'too many queens', 'ten bosses, no manager']),
    'twenty': ('P0-5 N2-5 B0-2 R0-2', 'Q18-22 P0-3', '2-3', {}, 2, ['the queens\' convention', 'buy one, get twenty free']),
    'horses': ('N9', 'Q4-8 R0-2 P0-4', '2-3', {}, 3, ['nine horses, no stable', 'the whole herd', 'hold your horses']),
    'promo': ('P8', 'Q3-6 R0-3 B0-3 N1-6 P0-3', '2-3', dict(promos=1, white='seventh'), 3, ['everyone wants a raise', 'eight job interviews', 'annual review day']),
    'under': ('P2-5 N0-1 B0-1 R0-1', 'Q4-9 R0-3 B0-2 N0-3 P0-3', '2-4', dict(under=1), 4, ['enough queens already', 'think smaller', 'a humble career', 'not that hat']),
    'full': ('P4-8 N4-8 B4-7 R3-6 Q1-3', 'P4-8 N4-8 B4-7 R3-6 Q2-6', '2-3', {}, 2, ['rush hour', 'no parking']),
    'needle': ('Q8-9 N0-2 B0-2', 'P3-8 N3-6 B2-5 R2-5 Q1-4', '1-1', {}, 2, ['so many checks, one mate', 'needle in a haystack']),
    'packed': ('P4-8 N5-8 B4-7 R3-6 Q3-5', 'P4-8 N4-8 B4-7 R3-6 Q2-6', '1-1', {}, 2, ['please mind the gap', 'sold out']),
    'walk': ('Q0-2 R1-2 B1-2 N0-2 P0-4', 'Q3-7 R1-3 B2-4 N0-3 P3-8', '3-4', dict(quiet=1, kings=2), 3, ['the king goes for a walk', 'do it yourself, majesty', 'fresh air']),
    'quiet': ('Q1-2 R0-2 N1-2 B0-2 P0-4', 'Q3-6 R1-3 B2-4 N0-3 P3-8', '2-3', dict(quiet=1, threat=1), 4, ['shh', 'no hurry at all', 'everything hangs, relax', 'tea first']),
    'small': ('P5-12', 'Q4-9 R0-3 B0-3 N0-3', '2-4', dict(pawnmate=1), 3, ['the little ones did it', 'small but many', 'kindergarten uprising']),
    'choir': ('B8-10', 'R6-10 Q0-4 N0-4 P0-4', '2-4', {}, 2, ['the bishops\' choir', 'diagonal thinking']),
    'alone': ('P1-2', 'Q2-8 R1-4 B1-4 N1-4 P0-6', '2-5', dict(promos=1), 2, ['me vs the world', 'the last employee']),
    'home': ('N2-5 B0-2 R0-2 Q0-2 P0-3', '', '2-3', dict(fixed='rnbqkbnr/qqqqqqqq/8/8/8/8/8/8 w - - 0 1'), 2, ['the pawns got upgraded', 'who ordered eight queens']),
    'wall': ('Q0-2 R0-2 B0-2 N1-4 P0-4', 'Q4-20 R4-16 B0-6 N0-6 P0-4', '2-3', dict(shape='wall'), 2, ['surrounded, they said', 'the wall']),
    'heart': ('Q0-1 R0-1 B0-1 N1-3 P0-1', 'Q8-24 R0-8 B0-6 N0-6 P0-8', '2-4', dict(shape='heart'), 2, ['love hurts', 'be my valentine']),
    'smile': ('Q0-1 R0-1 B0-1 N1-3 P0-1', 'Q6-24 R0-8 B0-8 N0-6 P0-8', '2-4', dict(shape='smile'), 2, ['smile, you\'re losing', 'keep smiling']),
    'cross': ('Q0-1 R0-1 B0-1 N1-3 P0-1', 'Q4-16 R0-6 B0-6 N0-6 P0-6', '2-4', dict(shape='cross'), 2, ['x marks the king', 'wrong answer']),
    'guards': ('Q0-1 R0-1 B0-1 N1-4 P0-4', 'Q3-24 R0-10 B0-10 N0-8 P0-12', '2-4', dict(shape='guards', knightmate=1), 2, ['twenty-four bodyguards', 'nobody gets in']),
    'dark': ('Q0-2 R0-2 B0-4 N1-6 P0-6', 'Q3-16 R0-10 B0-10 N0-10 P0-16', '2-3', dict(shape='dark'), 2, ['the floor is lava', 'dark squares only']),
    'hi': ('Q0-1 R0-1 B0-1 N1-3 P0-1', 'Q6-22 R0-8 B0-6 N0-6 P0-6', '2-4', dict(shape='hi', upright=1), 1, ['hi']),
    'stripes': ('Q0-1 R0-2 B0-2 N1-5 P0-4', 'Q4-20 R0-10 B0-8 N0-8 P0-16', '2-4', dict(shape='stripes'), 1, ['please form three lines']),
    'towers': ('R8-10', 'Q5-9 N0-4 B0-4 P0-4', '2-3', {}, 2, ['tower defence', 'city planning']),
    'market': ('Q1 B0-2 N0-1 P0-3', 'N14-20 P0-4', '3-4', {}, 2, ['the horse market', 'neigh']),
    'flood': ('R0-2 B0-2 N1-3 P0-2', 'P18-26 Q0-3', '3-5', {}, 2, ['pawn flood', 'the ants are coming']),
}


def squares(name):
    rows = SHAPES[name].split()
    return sum(1 << ((7 - r) * 8 + f) for r in range(8) for f in range(8) if rows[r][f] == '#')


def counts(text):
    c = {t: (0, 0) for t in 'PNBRQK'}; c['K'] = (1, 1)
    for t, lo, hi in re.findall(r'([PNBRQ])(\d+)(?:-(\d+))?', text): c[t] = (int(lo), int(hi or lo))
    return [str(x) for t in 'PNBRQK' for x in c[t]]


def find(exe, name, seconds, seed):
    white, black, n, w, *_ = THEMES[name]
    everywhere = (1 << 64) - 1
    black = counts(black)
    if 'fixed' in w: black = ['0'] * 12
    args = [exe, 'find', name, str(seconds), str(seed), '350', '15000', w.get('fixed', '-').split()[0], str(int('shape' in w)),
            f"{squares(w['white']) if 'white' in w else everywhere:x}", f"{squares(w['shape']) if 'shape' in w else everywhere:x}",
            *counts(white), *black, *n.split('-'), *(str(w.get(k, 0)) for k in WISHES), str(int(n != '1-1' and name not in ('alone', 'flood', 'small')))]
    out = subprocess.run(args, capture_output=True, text=True, check=True).stdout
    return [json.loads(l) for l in out.splitlines()]


class Solver:
    """The exhaustive search in crazy_search.c, for any side."""
    def __init__(self, exe): self.p = subprocess.Popen([exe, 'check'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def __call__(self, board, n):  # (mate in, [first moves that do it]); (0, []) without a mate within n
        turned = board.turn == chess.BLACK
        b = board.mirror() if turned else board
        self.p.stdin.write(f"{n} {b.board_fen()} w - - 0 1\n"); self.p.stdin.flush()
        k, _, *moves = self.p.stdout.readline().split()
        ms = [chess.Move.from_uci(m) for m in moves]
        return int(k), [chess.Move(chess.square_mirror(m.from_square), chess.square_mirror(m.to_square), m.promotion) if turned else m for m in ms]


def slow_mate(b, n):
    """The same question answered by python-chess alone, for short mates."""
    for m in list(b.legal_moves):
        if n == 1 and not b.gives_check(m): continue
        b.push(m); ok = lost(b, n - 1); b.pop()
        if ok: return True
    return False


def lost(b, n):
    replies = list(b.legal_moves)
    if not replies: return b.is_check()
    if not n: return False
    for m in replies:
        b.push(m); ok = slow_mate(b, n); b.pop()
        if not ok: return False
    return True


def proof(b, n, solve):
    """Every defence, by python-chess; the search only says which move to answer with."""
    k, moves = solve(b, n); assert k and k <= n, b.fen()
    b.push(moves[0])
    replies = list(b.legal_moves)
    if not replies: assert b.is_checkmate(), b.fen()
    else: assert n > 1, b.fen()
    for r in replies: b.push(r); proof(b, n - 1, solve); b.pop()
    b.pop()


def perft(b, d):
    if d == 1: return b.legal_moves.count()
    n = 0
    for m in list(b.legal_moves): b.push(m); n += perft(b, d - 1); b.pop()
    return n


def verify(p, solve, exe):
    b, n = chess.Board(p['fen']), p['n']; line = [chess.Move.from_uci(m) for m in p['m']]
    S = chess.Status; wrong = b.status() & (S.MISSING_KING | S.TOO_MANY_KINGS | S.PAWNS_ON_BACKRANK | S.OPPOSITE_CHECK)
    assert not wrong and len(line) == 2 * n - 1, p['fen']
    w = b if b.turn else b.mirror()
    got = subprocess.run([exe, 'perft'], input=f"2 {w.board_fen()} w - - 0 1\n", capture_output=True, text=True).stdout
    assert int(got) == perft(b, 2), 'moves differ: ' + p['fen']
    proof(b.copy(), n, solve)
    if n < 3:
        winners = []
        for m in list(b.legal_moves): b.push(m); winners += [m] if lost(b, n - 1) else []; b.pop()
        assert winners == [line[0]] and (n == 1 or not slow_mate(b, 1)), p['fen']
    for i, m in enumerate(line):
        left = n - i // 2
        if i % 2 == 0:
            k, moves = solve(b, left); assert k == left and m in moves, (p['fen'], i)
            assert len(moves) == 1 or (left == 1 and n > 1), (p['fen'], i)
        assert m in b.legal_moves; b.push(m)
    assert b.is_checkmate(), p['fen']


def turn_round(p):
    b = chess.Board(p['fen']).mirror()
    flip = lambda u: u[0] + str(9 - int(u[1])) + u[2] + str(9 - int(u[3])) + u[4:]
    return {**p, 'fen': b.board_fen() + ' b - - 0 1', 'm': [flip(u) for u in p['m']]}


def choose(found):
    """The best ones of each theme, not all of the same length."""
    picked = []
    for name, (*_, keep, titles) in THEMES.items():
        left = sorted({f['fen']: f for f in found if f['theme'] == name}.values(), key=lambda f: -f['score'])
        mine = []
        while left and len(mine) < keep:
            f = max(left, key=lambda f: f['score'] - 130 * sum(f['n'] == g['n'] for g in mine)); left.remove(f); mine.append(f)
        print(f'{name}: {len(mine)} of {sum(f["theme"] == name for f in found)}, mate in {[f["n"] for f in mine]}')
        picked += [{'t': t, 'fen': f['fen'], 'n': f['n'], 'm': f['line'].split(), 'theme': name, 'hard': f['quiet'] * 2 + f['under'] + f['kings']} for f, t in zip(mine, titles)]
    # From easy to hard, without two of the same theme in a row where that's possible.
    out, last = [], None
    for n in sorted({p['n'] for p in picked}):
        group = sorted((p for p in picked if p['n'] == n), key=lambda p: (p['hard'], p['fen']))
        while group: p = next((p for p in group if p['theme'] != last), group[0]); group.remove(p); out.append(p); last = p['theme']
    turned, last = [], 'b'
    for p in out:  # by turns, except for a picture that would come out the wrong way round
        if last == 'w' and not THEMES[p['theme']][3].get('upright'): p = turn_round(p)
        last = p['fen'].split()[1]; turned.append(p)
    return turned


def main():
    tmp = tempfile.mkdtemp(); exe = os.path.join(tmp, 'crazy_search')
    subprocess.run(['gcc', '-O3', '-march=native', '-w', '-o', exe, os.path.join(HERE, 'crazy_search.c')], check=True)
    solve = Solver(exe)
    if '--verify' not in sys.argv:
        only = [a for a in sys.argv[1:] if a in THEMES] or list(THEMES)
        rounds, seconds = (1, 8) if '--quick' in sys.argv else (2, 30)
        jobs = [(name, seconds, 1 + i * 100 + j) for i in range(rounds) for j, name in enumerate(THEMES) if name in only]
        with ThreadPoolExecutor(2) as pool: found = [f for l in pool.map(lambda j: find(exe, *j), jobs) for f in l]
        cache = os.environ.get('FOUND')  # a file that collects what was found, to choose again without searching
        if cache:
            old = [json.loads(l) for l in open(cache)] if os.path.exists(cache) else []; found += old
            with open(cache, 'w') as o: o.writelines(json.dumps(f) + '\n' for f in found)
        puzzles = [{'id': hashlib.sha1(p['fen'].encode()).hexdigest()[:8], **{k: p[k] for k in ('t', 'fen', 'n', 'm')}} for p in choose(found)]
        for p in puzzles: verify(p, solve, exe)
        with open(OUT, 'w') as o: o.write('[\n' + ',\n'.join(json.dumps(p, ensure_ascii=False) for p in puzzles) + '\n]\n')
    puzzles = json.load(open(OUT))
    for p in puzzles: verify(p, solve, exe)
    print(f"{len(puzzles)} puzzles, all checked; mate in: " + ', '.join(f"{n}: {sum(p['n'] == n for p in puzzles)}" for n in range(1, 6)))


if __name__ == '__main__': main()
