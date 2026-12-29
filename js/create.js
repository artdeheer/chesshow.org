// The page where you make your own study: play moves on the board, and every way you go becomes a line. Everything is saved at once.
import { evalText } from './core.js';
import * as engine from './engine.js';
import { fromPgn, keyAfter, newId, playMove } from './own.js';
import { byId, deleteOwn, esc, many, saveOwn } from './state.js';
import { $, addPage, here, go, show, at, board, setEval, navRow, moveList, icon, say, messageLine, backButton, keepSide } from './ui.js';
import * as flashplay from './flashplay.js';

// { d, line, ply, undo, sure, paste }: d is the study as it's saved (see own.js), line the one you're working on, undo has earlier versions of d,
// sure asks once more before deleting, paste shows the field for a PGN.
let E = null, token = 0, tips = [];
const HUES = 8, current = () => E.d.lines.find(l => l.id === E.line) || (E.empty ??= { id: newId('l'), t: '', part: '', m: [] }); // empty: a line without moves, not in the study yet
const save = () => { saveOwn(E.d); flashplay.reset(); };
const remember = () => { E.undo.push(JSON.stringify([E.d, E.line, E.ply])); if (E.undo.length > 60) E.undo.shift(); };
function begin(id) { const d = structuredClone(byId[id].own); E = { d, line: d.lines[0]?.id, ply: d.lines[0]?.m.length || 0, undo: [], sure: false, paste: false }; }
function moved(san) {
  const l = current(); if (l.m[E.ply] === san) { E.ply++; return show(); }
  remember(); if (!E.d.lines.includes(l)) { E.d.lines.push(l); E.empty = null; }
  E.line = playMove(E.d, l, E.ply, san).id; E.ply++;
  if (l.m.length === 1 && E.d.lines.some(x => x !== l && x.m[0] === san)) { E.d.lines.splice(E.d.lines.indexOf(l), 1); E.line = E.d.lines.find(x => x.m[0] === san).id; } // a new line that begins like another one: go on from there
  save(); show();
}
const pick = id => { E.line = id; E.ply = current().m.length; };
const nameOf = l => byId[E.d.id].lines.find(x => x.id === l.id)?.t || 'new line';
const preview = l => l.m.length > 6 ? '… ' + l.m.slice(-5).join(' ') : l.m.join(' ');

function lineRow(l, i, all) {
  const on = l.id === current().id;
  return `<li class="own${on ? ' here' : ''}"><button class="item" data-line="${l.id}"${on ? ' aria-current="true"' : ''}><span class="nm">${esc(nameOf(l))}</span><small>${esc(preview(l))}</small></button>${on ? `<div class="fields"><label>name<input data-field="t" maxlength="80" autocomplete="off" value="${esc(l.t)}" placeholder="${esc(l.t ? '' : nameOf(l))}"></label><label>group<input data-field="part" maxlength="80" autocomplete="off" list="parts" value="${esc(l.part)}" placeholder="none"></label>
  <div class="row"><button class="tool" data-do="up" aria-label="move up" title="move up"${i ? '' : ' disabled'}>${icon('up')}</button><button class="tool turned" data-do="down" aria-label="move down" title="move down"${i < all.length - 1 ? '' : ' disabled'}>${icon('up')}</button><button class="tool" data-do="remove" aria-label="delete this line" title="delete this line">${icon('trash')}</button></div></div>` : ''}</li>`;
}
function panel() {
  const { d } = E, empty = !d.lines.length, parts = [...new Set(d.lines.map(l => l.part).filter(Boolean))];
  return `<div class="stack${d.colour == null ? '' : ` tinted c${d.colour}`}" id="about"><input id="ownName" maxlength="80" autocomplete="off" aria-label="name of your study" placeholder="name your study" value="${esc(d.t)}">
  <textarea id="ownAbout" rows="1" maxlength="600" aria-label="what is it about?" placeholder="what is it about?">${esc(d.about)}</textarea>
  <div class="row"><div class="joined" role="group" aria-label="you play">${[['w', 'white'], ['b', 'black']].map(([v, t]) => `<button data-side="${v}" aria-pressed="${d.side === v}">${t}</button>`).join('')}</div><div class="hues" role="group" aria-label="colour">${['', ...Array(HUES - 1).keys()].map(n => n === '' ? n : n + 1).map(n => `<button data-hue="${n}" class="${n === '' ? 'usual' : 'c' + n}" aria-label="${n === '' ? 'the usual colour' : 'colour ' + n}" aria-pressed="${(d.colour ?? '') === n}"></button>`).join('')}</div></div></div>
  ${messageLine('err')}
  <div id="view">${empty ? `<div class="first"><p>Play the first moves on the board.</p><p class="soft">Go back and play something else, and it becomes a new line. So you can try every answer.</p></div>` : `<ul>${d.lines.map(lineRow).join('')}</ul>`}<datalist id="parts">${parts.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
  ${E.paste ? `<label>paste a PGN, also one with variations<textarea id="ownPgn" rows="6"></textarea></label><div class="row"><button class="go" data-do="addPgn">add the lines</button><button class="bare" data-do="paste">cancel</button></div>` : `<div class="row"><button class="press" data-do="fresh">${icon('plus')}new line</button><button class="press" data-do="paste">${icon('paste')}paste a PGN</button></div>`}
  <button class="bare err fit" data-do="erase">${E.sure ? 'click again to delete this study' : 'delete this study'}</button></div>
  <button class="go" data-do="study"${empty ? ' disabled' : ''}>study it</button>`;
}
function under() {
  const l = current(), n = l.m.length - E.ply, note = E.ply ? E.d.notes[keyAfter(l.m.slice(0, E.ply))] || '' : '';
  return `${navRow()}<div class="tips" id="tips">${tipsHtml()}</div>${l.m.length ? moveList({ moves: l.m, ply: E.ply }) : ''}
  ${E.ply ? `<textarea id="ownNote" rows="2" maxlength="1000" aria-label="note for ${esc(l.m[E.ply - 1])}" placeholder="why ${esc(l.m[E.ply - 1])}? write a note">${esc(note)}</textarea>` : ''}
  <div class="row small"><button class="press" data-do="undo"${E.undo.length ? '' : ' disabled'}>${icon('takeback')}undo</button><button class="press" data-do="cut"${E.ply ? '' : ' disabled'} title="delete this move and what follows">${icon('cut')}delete from ${E.ply ? esc(l.m[E.ply - 1]) : 'here'}</button><button class="press" data-do="cover" aria-pressed="${E.d.cover?.join() === l.m.slice(0, E.ply).join()}" title="show this position on the card">${icon('picture')}use as picture</button></div>
  <p class="soft">draw arrows and circles with the right mouse button, they are saved with the position${n > 0 ? `. ${many(n, 'move')} to go in this line` : ''}</p>`;
}
const tipsHtml = () => tips.length ? `<small class="soft">engine</small>${tips.map(([v, m]) => `<button data-san="${esc(m[0])}"><b>${esc(m[0])}</b><small>${evalText(v)}</small></button>`).join('')}` : '<small class="soft">engine is looking</small>';
function after() {
  const g = at({ moves: current().m, ply: E.ply }), fen = g.fen(), id = ++token, now = () => id === token && here().name === 'edit'; if (E.fen !== fen) { E.fen = fen; tips = []; $('#tips').innerHTML = tipsHtml(); }
  if (g.isGameOver()) { engine.stop(); $('#tips').innerHTML = ''; return setEval(g.isCheckmate() ? (g.turn() === 'w' ? -9999 : 9999) : 0, g.isCheckmate() ? 'mate' : 'draw'); }
  const began = Date.now(), put = t => { if (!now() || !t?.length) return; setEval(t[0][0]); if (tips.length && Date.now() - began < 1500) return; tips = t.filter(x => x[1].length).slice(0, 3); $('#tips').innerHTML = tipsHtml(); };
  engine.analyse(fen, { show: t => { if (Date.now() - began > 400) put(t); } }).then(t => { tips = []; put(t); }).catch(() => { if (now()) $('#tips').innerHTML = ''; });
}
const change = f => { remember(); f(); save(); show(); };
const swap = by => change(() => { const l = E.d.lines, i = l.indexOf(current()), j = i + by; if (l[j]) [l[i], l[j]] = [l[j], l[i]]; });

addPage('edit', {
  tab: 'studies', path: true, cur: () => ({ get moves() { return current().m; }, get ply() { return E.ply; }, set ply(n) { E.ply = n; } }), side: st => st.side,
  open(st) { if (!st.own) { go('#study-' + st.id); return true; } if (E?.d.id !== st.id) begin(st.id); },
  top: () => backButton('studies', 'data-go="#studies"'), under, panel, after, move: m => moved(m.san),
  marks: g => E.d.draw[keyAfter(current().m.slice(0, E.ply))] || [],
  drew(l) { remember(); const k = keyAfter(current().m.slice(0, E.ply)); if (l.length) E.d.draw[k] = l; else delete E.d.draw[k]; save(); $('[data-do=undo]').disabled = false; },
  leave() { token++; engine.stop(); E = null; },
  input(e) { // without drawing the page again, or you would lose your place while typing
    if (e.id === 'ownName') E.d.t = e.value; else if (e.id === 'ownAbout') E.d.about = e.value;
    else if (e.id === 'ownNote') { const k = keyAfter(current().m.slice(0, E.ply)); if (e.value.trim()) E.d.notes[k] = e.value; else delete E.d.notes[k]; }
    else if (e.dataset.field) current()[e.dataset.field] = e.value; else return;
    save(); const n = $('.own.here .nm'); if (n && e.dataset.field === 't') n.textContent = nameOf(current());
  },
  click(d) {
    if (d.line) pick(d.line); else if (d.san) return moved(d.san);
    else if (d.side) { change(() => { E.d.side = d.side; }); return board.orient(d.side === 'b'); }
    else if (d.hue != null) return change(() => { E.d.colour = d.hue === '' ? null : +d.hue; });
    else return;
    E.sure = false; show();
  },
  do: {
    undo() { const s = E.undo.pop(); if (!s) return; [E.d, E.line, E.ply] = JSON.parse(s); board.wipe(); save(); show(); },
    cut() { change(() => { const l = current(), k = E.ply - 1; l.m.length = k; if (!k) { const i = E.d.lines.indexOf(l); E.d.lines.splice(i, 1); E.line = (E.d.lines[i] || E.d.lines[i - 1])?.id; } E.ply = Math.min(k, current().m.length); }); },
    cover() { change(() => { E.d.cover = current().m.slice(0, E.ply); }); },
    remove() { change(() => { const i = E.d.lines.indexOf(current()); E.d.lines.splice(i, 1); pick((E.d.lines[i] || E.d.lines[i - 1])?.id); }); },
    up() { swap(-1); }, down() { swap(1); },
    fresh() { E.empty = null; E.line = null; E.ply = 0; show(); }, paste() { E.paste = !E.paste; show(); $('#ownPgn')?.focus(); },
    addPgn() {
      const r = fromPgn($('#ownPgn').value), had = new Set(E.d.lines.map(l => l.m.join(' '))), fresh = r.lines.filter(m => !had.has(m.join(' '))); if (!r.lines.length) return say('No moves found in that text.');
      remember(); const l = fresh.map(m => ({ id: newId('l'), t: '', part: '', m })); E.d.lines.push(...l); E.d.notes = { ...r.notes, ...E.d.notes }; if (!E.d.t.trim()) E.d.t = r.t.slice(0, 80); E.paste = false; if (l[0]) pick(l[0].id); save(); say(); show();
    },
    erase() { if (!E.sure) { E.sure = true; return show(); } deleteOwn(E.d.id); go('#studies'); },
    study() { keepSide(); go('#study-' + E.d.id); },
  },
});
