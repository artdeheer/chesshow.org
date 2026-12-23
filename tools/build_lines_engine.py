"""Small wrapper around the bundled Stockfish, used by the build tools."""
import subprocess,chess,re,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parent.parent
CACHE=ROOT/'tools/.engine-cache.json'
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

