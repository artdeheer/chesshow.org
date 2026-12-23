"""Small wrapper around the bundled Stockfish, used by the build tools."""
import subprocess,sys,chess,re,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parent.parent
CACHE=ROOT/'tools/.engine-cache.json'
# One entry per checked study. side: whose moves are learned. like: moves the small replies prefer when they cost nothing.
STUDIES={
    'london-system':dict(side=chess.WHITE,lines='lines.txt',out='repertoire.json',replies='replies.json',
        like='Bf4 e3 Nf3 c3 Nd2 Nbd2 Ngf3 Bd3 Bg3 h3 Be2 O-O'), # stay in the London when it costs nothing
}
def study():
    name=sys.argv[1] if len(sys.argv)>1 else 'london-system'
    if name not in STUDIES: sys.exit('unknown study, pick one of: '+', '.join(STUDIES))
    return STUDIES[name]
def for_white(b,v): # the engine scores for the side to move, the data files always for White
    return v if b.turn else -v
class E:
    def __init__(s):
        s.p=subprocess.Popen(['node',str(ROOT/'vendor/stockfish/stockfish-19-lite-single.js')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,bufsize=1)
        s.w('uci');s.r('uciok');s.w('setoption name Hash value 64')
    def w(s,x): s.p.stdin.write(x+'\n');s.p.stdin.flush()
    def r(s,t):
        o=[]
        for l in s.p.stdout:
            o.append(l)
            if l.startswith(t): return o
    def go(s,b,mpv=1,ms=700,moves=None):
        s.w(f'setoption name MultiPV value {mpv}');s.w('position fen '+b.fen())
        s.w(f'go movetime {ms}'+(' searchmoves '+' '.join(moves) if moves else ''))
        d={}
        for l in s.r('bestmove'):
            t=l.split()
            if 'pv' in t and 'score' in t:
                k=int(t[t.index('multipv')+1]);i=t.index('score')
                v=int(t[i+2]) if t[i+1]=='cp' else (10000-abs(int(t[i+2])))*(1 if int(t[i+2])>0 else -1)
                d[k]=(v,t[t.index('pv')+1:])
        return [d[k] for k in sorted(d)]

