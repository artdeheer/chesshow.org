// The branches of a study: a small window over the page with all its lines as one tree. It grows from the left: the trunk is
// what all lines share, and a branch is as thick as the number of lines that go through it.
import { numbered } from './core.js';
import { doneNodes, layout, pathOf, treeRows } from './explore.js';
import { esc, prog, sel } from './state.js';
import { $, icon } from './ui.js';

const COL = 96, ROW = 28, PAD = 14; // pixels
let nodeOf = new Map();
const box = $('#branches');
box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) box.close(); }); // beside it, or the cross
export const close = () => { if (box.open) box.close(); };
// Where a click goes: the moves up to the end of that branch, and which of them is on the board.
export function target(id) { const x = nodeOf.get(id); return x && { moves: pathOf(x.last), ply: x.node.ply, line: x.last.ends[0]?.id || null }; }

export function open(st, tree, A) {
  const chosen = new Set(sel(st).lines), first = st.side === 'w' ? 0 : 1, picked = n => n.lines.some(l => chosen.has(l));
  const done = doneNodes(tree, st.side, l => prog.learned(l), (l, i) => prog.knows(l.cards[(i - first) / 2]));
  const { rows, on } = treeRows(tree, n => n.lines.some(l => !l.small) || done.has(n) || picked(n), A.moves), { all, wide, high } = layout(rows), most = Math.max(...all.map(a => a.r.leaves));
  nodeOf = new Map();
  const X = a => PAD + a.x * COL, Y = a => PAD + a.y * ROW + ROW / 2, state = ({ r: { nodes, off } }) => off ? 'off' : nodes.every(n => done.has(n)) ? 'done' : nodes.some(picked) ? 'sel' : 'rest';
  const thick = a => (2 + 9 * Math.sqrt((a.r.leaves || 1) / most)).toFixed(1);
  const edges = all.flatMap(a => a.kids.map(k => ({ a, k }))).sort((p, q) => q.k.r.leaves - p.k.r.leaves).map(({ a, k }) => { const x = X(a) + COL * .4, x2 = X(k) + 8, m = (x + x2) / 2; return `<path class="${state(k)}" stroke-width="${thick(k)}" d="M${x} ${Y(a)}C${m} ${Y(a)} ${m} ${Y(k)} ${x2} ${Y(k)}"/>`; });
  const nodes = all.map(a => {
    const { nodes, off } = a.r, last = nodes.at(-1), id = String(nodes[0].id), end = !a.kids.length, name = off ? 'not in this study' : nodes.flatMap(n => n.ends).filter(l => !l.small || end).map(l => l.t).join(', ');
    nodeOf.set(id, { node: nodes[0], last });
    const here = nodes.some(n => n.ply === A.ply && (n.off || on.has(n))), s = state(a), said = { done: 'learned', sel: 'selected' }[s];
    return `<button class="node ${s}" data-node="${id}" style="left:${X(a)}px;top:${Y(a)}px"${here ? ' aria-current="step"' : ''} title="${esc(numbered(nodes.map(n => n.san), nodes[0].ply - 1))}" aria-label="${esc([numbered([nodes[0].san], nodes[0].ply - 1), name, said].filter(Boolean).join(', '))}"><b>${esc(numbered([nodes[0].san], nodes[0].ply - 1))}</b>${end && name ? `<span>${esc(name)}</span>` : ''}</button>`;
  });
  const w = PAD * 2 + wide * COL + 170, h = PAD * 2 + high * ROW;
  box.innerHTML = `<div class="sheet"><div class="title"><h2>${esc(st.t)}</h2><div class="legend"><span class="done"><i></i>learned</span><span class="sel"><i></i>selected</span><span class="rest"><i></i>not yet</span></div><button class="tool" data-close aria-label="close">${icon('close')}</button></div>
  <div class="scroll" tabindex="-1"><div class="tree" style="width:${w}px;height:${h}px"><svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${edges.join('')}</svg>${nodes.join('')}</div></div></div>`;
  box.showModal(); (box.querySelector('[aria-current]') || box.querySelector('.node'))?.scrollIntoView({ block: 'center', inline: 'center' });
}
