"""Turn the public-domain opening names from github.com/lichess-org/chess-openings into data/openings.json.

Usage: python3 tools/build_openings.py FOLDER_WITH_A_TO_E_TSV   (needs `pip install chess`)
"""
import csv, io, json, pathlib, re, sys
import chess
root = pathlib.Path(__file__).resolve().parent.parent
fam = {}
for x in 'abcde':
    for r in csv.DictReader(open(pathlib.Path(sys.argv[1]) / f'{x}.tsv'), delimiter='\t'):
        name, _, var = r['name'].partition(': ')
        b = chess.Board(); sans = [t for t in r['pgn'].split() if not re.match(r'\d+\.', t)]
        for s in sans: b.push_san(s)
        fam.setdefault(name, []).append([r['eco'], var, ' '.join(sans)])
out = [dict(t=k, v=sorted(v, key=lambda r: (r[1] != '', r[1], len(r[2])))) for k, v in sorted(fam.items())]
(root / 'data/openings.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
print(len(out), 'openings,', sum(len(f['v']) for f in out), 'variations')
