"""Find Black replies that data/lines.txt doesn't cover and work out White's answers with Stockfish.

Run after build_lines.py. Writes data/replies.json. Takes about ten minutes; needs Node.js and `pip install chess`.
"""
import json, chess
import build_lines_engine as B
rep = json.loads((B.ROOT / 'data/repertoire.json').read_text())
key = lambda b: ' '.join(b.fen().split()[:4])
e = B.E(); pos = {k: p['m'] for k, p in rep['pos'].items()}; new = {}; nodes = {}; covered = {}
LIKE = 'Bf4 e3 Nf3 c3 Nd2 Nbd2 Ngf3 Bd3 Bg3 h3 Be2 O-O'.split()  # stay in the London when it costs nothing
for c in rep['ch']:
    for l in c['lines']:
        b = chess.Board()
        for i, s in enumerate(l['m']):
            if i % 2: covered.setdefault(key(b), set()).add(s)
            b.push_san(s)
            if i % 2 == 0 and not b.is_game_over(): nodes.setdefault(key(b), l['m'][:i + 1])
def search(b, n, ms): return [(v, b.san(chess.Move.from_uci(pv[0]))) for v, pv in e.go(b, n, ms)]
def white(b):
    k = key(b)
    if k not in pos:
        t = search(b, 6, 450); best = t[0][0]
        pick = next((x for w in LIKE for x in t if x[1] == w and x[0] >= best - 20), t[0])
        pos[k] = pick[1]; new[k] = dict(m=pick[1], v=pick[0], top=[[v, [s]] for v, s in t[:4]], n='')
    return pos[k]
out = []
for n, (k, path) in enumerate(sorted(nodes.items(), key=lambda x: len(x[1]))):
    b = chess.Board(); [b.push_san(s) for s in path]
    t = search(b, 10, 700); best = t[0][0]
    if best < -260: continue  # already winning for White
    more = [s for v, s in t if v >= best - 90 and s not in covered.get(k, ())][:5]
    for s in more:
        g = b.copy(); m = path[:]; g.push_san(s); m.append(s)
        for i in range(3):
            w = white(g); m.append(w); g.push_san(w)
            if i == 2 or g.is_game_over(): break
            r = search(g, 1, 300)[0][1]; m.append(r); g.push_san(r)
        out.append(dict(id='r-' + '-'.join(m[:len(path) + 1]).replace('+', '').replace('#', ''), t=f"{len(path) // 2 + 1}...{s}", m=m, small=True))
    print(n + 1, '/', len(nodes), len(out), flush=True)
(B.ROOT / 'data/replies.json').write_text(json.dumps(dict(lines=out, pos=new), separators=(',', ':')))
