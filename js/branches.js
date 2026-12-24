// The branch view of a study: all its variations as a tree that folds.
import { key, numbered } from './core.js';
import { doneNodes, pathOf, treeRows } from './explore.js';
import { esc, many, prog, sel } from './state.js';
import { at, icon } from './ui.js';

let every = false, rowOf = new Map(), of = null;
const folds = new Map(); // rows you folded in or out yourself, by the id of their first move
const FEW = 24; // up to this many rows are all folded out
export const twist = id => { const r = rowOf.get(id); if (r) folds.set(id, !r.open); };
export const showEvery = on => { every = on; folds.clear(); };
// Where a click goes: the moves up to the end of that row, and which of them is on the board.
export function target(id) { const r = rowOf.get(id); return r && { moves: pathOf(r.last), ply: r.node.ply, line: r.last.ends[0]?.id || null }; }

// tree: lineTree() of the study, A: what's on the board, name(lines): the line they belong to
export function branchesHtml(st, tree, through, A, name) {
  if (of !== st) { of = st; folds.clear(); }
  const selected = new Set(sel(st).lines), first = st.side === 'w' ? 0 : 1;
  const done = doneNodes(tree, st.side, l => prog.learned(l), (l, i) => !!prog.card(l.cards[(i - first) / 2])), chosen = n => n.lines.some(l => selected.has(l));
  const { rows, on } = treeRows(tree, n => every || done.has(n) || chosen(n), A.moves);
  const count = l => l.reduce((a, r) => a + 1 + count(r.rows), 0), few = count(rows) <= FEW; rowOf = new Map();
  const comesBack = () => { const l = through.get(key(at(A).fen())); return l ? 'back in ' + name(l) : 'not in this study'; };
  function row(r) {
    const { nodes } = r, last = nodes.at(-1), id = String(nodes[0].id), start = nodes[0].ply - 1;
    const here = nodes.some(n => n.ply === A.ply && (n.off || on.has(n))), open = folds.get(id) ?? (few || (nodes[0].off || on.has(nodes[0])) && nodes[0].ply <= Math.max(1, A.ply));
    nodes.forEach(n => rowOf.set(String(n.id), { node: n, last, open }));
    const state = r.off ? 'off' : nodes.every(n => done.has(n)) ? 'done' : nodes.some(chosen) ? 'sel' : nodes.some(n => done.has(n)) ? 'part' : 'rest';
    const ends = nodes.flatMap(n => n.ends).filter(l => !(st.checked && l.small)), t = r.off ? (here ? comesBack() : 'not in this study') : ends.map(l => l.t).join(', ');
    const label = t ? `<small>${esc(t)}</small>` : '', said = { done: 'done', sel: 'selected, not done yet' }[state];
    const text = here ? `<div class="run"><div class="stretch">${nodes.map((n, i) => `<button data-node="${n.id}"${n.ply === A.ply ? ' aria-current="step"' : ''}>${esc(i && n.ply % 2 === 0 ? n.san : numbered([n.san], n.ply - 1))}</button>`).join('')}</div>${label}</div>`
      : `<button class="run" data-node="${id}"><span>${esc(numbered(nodes.map(n => n.san), start))}</span>${label}</button>`;
    return `<li class="${state}${here ? ' here' : ''}"><div class="branch">${r.rows.length ? `<button class="twist" data-twist="${id}" aria-expanded="${open}" aria-label="branches after ${esc(last.san)}">${icon('right')}</button>` : '<span></span>'}${text}${r.rows.length && !open ? `<small>${many(r.leaves, 'line')}</small>` : ''}<i class="dot"${said ? ` role="img" aria-label="${said}" title="${said}"` : ''}></i></div>${r.rows.length && open ? `<ul>${r.rows.map(row).join('')}</ul>` : ''}</li>`;
  }
  return `<div class="legend"><span class="done"><i class="dot"></i>done</span><span class="sel"><i class="dot"></i>selected</span><label class="check"><input type="checkbox" data-every${every ? ' checked' : ''}>show everything</label></div><ul class="tree">${rows.map(row).join('')}</ul>`;
}
