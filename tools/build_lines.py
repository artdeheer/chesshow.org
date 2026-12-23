"""Turn data/lines.txt into data/repertoire.json and check every White move with Stockfish.

Needs Node.js and `pip install chess`. Prints a warning for each White move that is more
than 0.25 pawns worse than the best one, and stops on illegal or ambiguous moves.
"""
import re,json
import chess
from build_lines_engine import E,ROOT,CACHE

e=E()
cache=json.loads(CACHE.read_text()) if CACHE.exists() else {}
key=lambda b:' '.join(b.fen().split()[:4])
def san(b,pv): 
    b=b.copy();o=[]
    for m in pv[:6]:
        mv=chess.Move.from_uci(m);o.append(b.san(mv));b.push(mv)
    return o
def top(b):
    k=key(b)
    if k not in cache: cache[k]=[[v,san(b,pv)] for v,pv in e.go(b,3,1100)]
    return cache[k]
def val(b,m):
    k=key(b)+'|'+b.san(m)
    if k not in cache: cache[k]=e.go(b,1,1100,[m.uci()])[0][0]
    return cache[k]
ch=[];rep={};notes={};pos={}
for l in open(ROOT/'data/lines.txt'):
    l=l.strip()
    if l[0]=='#':
        t,g,short=l[2:].split(' | ');ch.append(dict(t=t,g=g,s=short,lines=[]))
    elif l[0]=='=':
        t,i,g=l[2:].split(' | ');cur=dict(id=i,t=t,g=g);ch[-1]['lines'].append(cur)
    else:
        b=chess.Board();mv=[]
        for s,n in re.findall(r'([^\s{}]+)(?:\{([^}]*)\})?',l):
            k=key(b);m=b.parse_san(s);assert b.san(m)==s,(s,b.san(m),cur['id'])
            if b.turn:
                if rep.setdefault(k,s)!=s: print('CONFLICT',cur['id'],rep[k],s)
                if n:
                    if k in notes and notes[k]!=n: print('dupnote',cur['id'],s)
                    notes.setdefault(k,n)
                T=top(b);v=next((x for x,p in T if p[0]==s),None)
                if v is None: v=val(b,m)
                loss=T[0][0]-v
                if loss>25: print(f"{cur['id']:14} W {b.fullmove_number}.{s} val {v} loss {loss} best {T[0]}")
                pos[k]=dict(m=s,v=v,top=T)
            b.push(m);mv.append(s)
        assert not b.turn,cur['id'] 
        cur['m']=mv
        if not b.is_game_over():
            T=top(b);cur['end']=-T[0][0]; print(f"   {cur['id']:14} end {-T[0][0]} black best {T[0][1]}")
        else: cur['end']='mate'
json.dump(cache,open(CACHE,'w'))
miss=[k for k in pos if k not in notes];print('missing notes',[(pos[k]['m'],k) for k in miss])
for k in pos: pos[k]['n']=notes.get(k,'')
json.dump(dict(ch=ch,pos=pos),open(ROOT/'data/repertoire.json','w'),ensure_ascii=False)
print(sum(len(c['lines']) for c in ch),'lines',len(pos),'positions')
