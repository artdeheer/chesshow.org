"""Make data/puzzles.json: positions from the London lines and data/openings.json where the other side has just gone wrong.

Usage: python3 tools/build_puzzles.py   (needs `pip install chess` and node, takes about half an hour)

A puzzle is only kept if, on every move of the solver, Stockfish finds one move that wins (2 pawns or more, or mate)
and is at least 2 pawns better than the second best. Taking back a piece or just taking a loose one doesn't count.
"""
import chess,json,random,sys
from build_lines_engine import E,ROOT
WORTH={chess.PAWN:1,chess.KNIGHT:3,chess.BISHOP:3,chess.ROOK:5,chess.QUEEN:9,chess.KING:0}
WANT,MATE=40,9000
e=E();random.seed(4)
load=lambda f:json.loads((ROOT/'data'/f).read_text())
def positions():
    london=[l['m'] for c in load('repertoire.json')['ch'] for l in c['lines']]+[l['m'] for l in load('replies.json')['lines']]
    named=[v[2].split() for f in load('openings.json') for v in f['v']]
    seen,groups=set(),[[],[]]
    for g,games in zip(groups,(london,named)):
        for m in games:
            for n in range(5,len(m)+1,2 if g is groups[0] else 1): # in the London only Black goes wrong
                b=chess.Board()
                for s in m[:n]: b.push_san(s)
                if b.epd() not in seen: seen.add(b.epd());g.append((m[:n],b))
    return random.sample(groups[0],min(300,len(groups[0])))+random.sample(groups[1],1300)
def balance(b,side): return sum(WORTH[p.piece_type]*(1 if p.color==side else -1) for p in b.piece_map().values())
def dull(b,m): # taking back, or taking something for free
    if not b.is_capture(m): return False
    a=b.copy();a.push(m)
    if a.is_checkmate(): return False
    if b.move_stack and b.peek().to_square==m.to_square: return True
    t=b.piece_type_at(m.to_square)
    return not b.is_en_passant(m) and (WORTH[t]>=WORTH[b.piece_type_at(m.from_square)] or not b.is_attacked_by(not b.turn,m.to_square))
def only(b,ms): # the one good move here, or None
    r=e.go(b,2,ms)
    if not r or r[0][0]<200 or len(r)>1 and (r[1][0]>r[0][0]-200 or r[1][0]>MATE or r[0][0]<MATE and r[1][0]>150): return None
    m=chess.Move.from_uci(r[0][1][0])
    return None if m.promotion not in (None,chess.QUEEN) else (r[0][0],m)
def solve(b,ms):
    b=b.copy();side=b.turn;start=balance(b,side);out=[]
    for i in range(3):
        o=only(b,ms)
        if not o: # several good moves: stop one move earlier if the material can't be saved any more
            r=e.go(b,1,ms) if i else None
            if not r or r[0][0]<200 or len(r[0][1])<2: return None
            for m in r[0][1][:2]: b.push_uci(m)
            return out[:-1] if balance(b,side)-start>=2 else None
        if i==0 and dull(b,o[1]): return None
        b.push(o[1]);out.append(o[1].uci())
        if b.is_checkmate(): return out
        r=e.go(b,1,ms)
        if not r: return None
        b.push_uci(r[0][1][0])
        if o[0]<MATE and balance(b,side)-start>=2: return out # the material is won and stays won
        out.append(r[0][1][0])
    return None
todo=positions();found=[]
print(len(todo),'positions',flush=True)
for n,(game,b) in enumerate(todo):
    r=e.go(b,25,300)
    if len(r)<2: continue
    hits=[]
    for v,pv in r[1:]:
        m=chess.Move.from_uci(pv[0])
        if v>min(-200,r[0][0]-200) or len(pv)<2 or b.piece_type_at(m.from_square)==chess.KING or m.promotion: continue
        a=b.copy();a.push(m)
        if not dull(a,chess.Move.from_uci(pv[1])): hits.append((game+[b.san(m)],a))
    for g,a in hits[:6]:
        s=solve(a,300)
        if s: found.append((g,a,s));print(n,' '.join(g),'|',*s,flush=True);break
# No two with the same answer, first the ones with more moves, White and Black in turn. Then look at each much longer.
random.shuffle(found);found.sort(key=lambda x:-len(x[2]))
side={True:[],False:[]};seen=set()
for x in found:
    k=(x[1].turn,x[2][0])
    if k not in seen: seen.add(k);side[x[1].turn].append(x)
out=[];count={True:0,False:0}
for t in side:
    for g,a,_ in side[t]:
        if count[t]==WANT//2: break
        s=solve(a,2500)
        if s: count[t]+=1;out.append(dict(id=f'{"w" if t else "b"}{count[t]}',fen=a.fen(),game=' '.join(g),moves=s));print('kept',out[-1],flush=True)
(ROOT/'data/puzzles.json').write_text('[\n'+',\n'.join(json.dumps(p) for p in out)+'\n]\n')
print(len(out),'puzzles, White',count[True],'Black',count[False],'from',len(found))
