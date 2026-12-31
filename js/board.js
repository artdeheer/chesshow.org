import { PIECES } from './pieces.js';

const FILES = 'abcdefgh', PROMOTE = { q: 'queen', n: 'knight', r: 'rook', b: 'bishop' };

const line = (from, to, w, side = 0) => { // an arrow between two squares as SVG, w: thickness, side: how far beside the middle
  const [x1, y1] = from.map(v => v + .5), [x2, y2] = to.map(v => v + .5), d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
  const bx = x2 - ux * .42, by = y2 - uy * .42, h = w / 2 + (side ? .1 : .185);
  return `<g transform="translate(${-uy * side} ${ux * side})"><line x1="${x1 + ux * .25}" y1="${y1 + uy * .25}" x2="${bx}" y2="${by}" stroke-width="${w}"/><path d="M${x2 - ux * .04} ${y2 - uy * .04}L${bx - uy * h} ${by + ux * h}L${bx + uy * h} ${by - ux * h}Z"/></g>`;
};
const pen = e => e.shiftKey ? e.altKey ? 'yellow' : 'red' : e.altKey ? 'blue' : 'green'; // the same keys as on Lichess

// A small chessboard: drag or click to move, highlights and arrows. With the right mouse button you draw
// your own arrows, and circles on squares; they go when you click or when the pieces move.
export class Board {
  constructor(el, onMove) {
    this.el = el; this.onMove = onMove; this.flipped = false;
    this.chess = null; this.movable = false; this.sel = null; this.arrows = []; this.last = null; this.tip = null; this.soon = null; this.pre = null; this.drawn = []; this.pen = null; this.placed = '';
    this.pieces = new Map();
    el.innerHTML = '<div class="squares"></div><div class="pcs"></div><svg id="arrows" viewBox="0 0 8 8" aria-hidden="true"></svg><svg id="drawn" viewBox="0 0 8 8" aria-hidden="true"></svg><span id="badge" aria-hidden="true"></span><div id="promote" role="group" aria-label="promote to" hidden></div>';
    [this.sqEl, this.pcEl, this.arEl, this.drEl, this.bdEl, this.prEl] = el.children; this.asking = null; this.toQueen = this.heard = null; // heard('move' | 'take' | 'wrong'): for the sounds
    // toQueen(): true when a pawn becomes a queen without asking
    this.prEl.addEventListener('click', e => { // the click that opened it doesn't count: the press has to start on a piece too
      e.stopPropagation(); const t = e.target.closest('button')?.dataset.promo; if (!t || e.detail && this.pressed !== t) return;
      const m = this.asking.find(m => m.promotion === t); this.settle(); this.onMove(m);
    });
    this.drawSquares();
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', () => this.cancel());
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  xy(sq) {
    const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
    return this.flipped ? [7 - f, r] : [f, 7 - r];
  }
  at(e) {
    const b = this.el.getBoundingClientRect();
    const x = Math.floor((e.clientX - b.left) / b.width * 8), y = Math.floor((e.clientY - b.top) / b.height * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return this.flipped ? FILES[7 - x] + (y + 1) : FILES[x] + (8 - y);
  }
  drawSquares() {
    let h = '';
    for (let r = 1; r <= 8; r++) for (let f = 0; f < 8; f++) {
      const sq = FILES[f] + r, [x, y] = this.xy(sq);
      h += `<div class="sq${(f + r) % 2 ? ' d' : ''}" data-sq="${sq}" style="left:${x * 12.5}%;top:${y * 12.5}%">${y === 7 ? `<i class="f">${FILES[f]}</i>` : ''}${x === 0 ? `<i class="r">${r}</i>` : ''}</div>`;
    }
    this.sqEl.innerHTML = h;
  }
  sq(s) { return this.sqEl.querySelector(`[data-sq="${s}"]`); }
  set(chess, { last = null, arrows = [], movable = false, badge = null, tip = null, marks = [], keep = false, soon = null } = {}) { // soon: your colour while the other side is about to move. You can pick up and play a piece already; the move is made when it's your turn
    // tip: a square to point at, marks: saved drawings of this position, keep: a click doesn't remove drawings
    this.badge = badge; this.tip = tip;
    this.chess = chess; this.last = last; this.arrows = arrows; this.movable = movable;
    if (this.soon && (movable || soon)) { const p = this.sel && chess.get(this.sel); if (p?.color !== this.soon) { this.sel = null; this.drop(); } } else { this.sel = this.pre = null; this.drop(); }
    this.soon = movable ? null : soon;
    const want = new Map();
    for (const row of chess.board()) for (const p of row) if (p) want.set(p.square, p.color + p.type);
    const placed = [...want].join(); if (this.asking && (!movable || placed !== this.placed)) this.settle(); if (placed !== this.placed) { this.placed = placed; this.drawn = [...marks]; this.pen = null; }
    this.keep = keep;
    const fresh = [...want].filter(([s, p]) => this.pieces.get(s)?.dataset.p !== p); // one move forward: one piece somewhere new, or two when castling
    if (last && this.pieces.size && fresh.length && fresh.length < 3 && fresh.some(([s]) => s === last.to) && want.size <= this.pieces.size) this.heard?.(want.size < this.pieces.size ? 'take' : 'move');
    const spare = [];
    for (const [s, el] of this.pieces) if (want.get(s) !== el.dataset.p) { spare.push(el); this.pieces.delete(s); }
    for (const [s, p] of want) {
      if (this.pieces.has(s)) continue;
      // Reuse the piece that just moved so that it slides.
      let i = last && last.to === s ? spare.findIndex(e => e.dataset.p === p && e.dataset.s === last.from) : -1;
      if (i < 0) i = spare.findIndex(e => e.dataset.p === p);
      let el = i >= 0 ? spare.splice(i, 1)[0] : null;
      if (!el) {
        el = document.createElement('div'); el.className = 'pc'; el.dataset.p = p;
        el.innerHTML = `<svg viewBox="0 0 45 45">${PIECES[p]}</svg>`; this.pcEl.append(el);
      }
      this.pieces.set(s, el);
    }
    spare.forEach(e => e.remove());
    this.place(); this.marks();
    if (movable && this.pre) { const { from, to } = this.pre; this.pre = null; this.marks(); setTimeout(() => { if (this.movable && this.placed === placed && this.own(from)) this.try(from, to); }); } // after the page is drawn
  }
  place() {
    for (const [s, el] of this.pieces) {
      const [x, y] = this.xy(s); el.dataset.s = s; if (this.drag?.on && this.drag.el === el) continue; // still in your hand
      el.style.left = x * 12.5 + '%'; el.style.top = y * 12.5 + '%';
    }
  }
  marks() {
    for (const q of this.sqEl.children) q.classList.remove('lm', 'sel', 'goal', 'take', 'bad', 'tip', 'pre');
    if (this.last) for (const s of [this.last.from, this.last.to]) this.sq(s).classList.add('lm');
    if (this.tip) this.sq(this.tip).classList.add('tip');
    if (this.pre) for (const s of [this.pre.from, this.pre.to]) this.sq(s).classList.add('pre');
    if (this.sel) {
      this.sq(this.sel).classList.add('sel');
      if (this.movable) for (const m of this.chess.moves({ square: this.sel, verbose: true })) this.sq(m.to).classList.add(this.chess.get(m.to) ? 'take' : 'goal');
    }
    const b = this.badge; this.bdEl.hidden = !b;
    if (b) { const [x, y] = this.xy(b.sq); this.bdEl.className = b.cls; this.bdEl.innerHTML = b.html; this.bdEl.style.left = Math.min(x + 1, 7.8) * 12.5 + '%'; this.bdEl.style.top = Math.max(y, .2) * 12.5 + '%'; }
    this.arEl.innerHTML = this.arrows.map(a => `<g class="${a.cls || ''}"${a.san ? ` data-arrow="${a.san}"` : ''} opacity="${a.o ?? 1}">${line(this.xy(a.from), this.xy(a.to), a.w ?? .17, a.side)}</g>`).join(''); // w: thickness, o: opacity
    this.sketch();
  }
  sketch() {
    this.drEl.innerHTML = [...this.drawn, ...(this.pen ? [this.pen] : [])].map(d => { const [x, y] = this.xy(d.from);
      return `<g class="${d.pen}">${d.from === d.to ? `<circle cx="${x + .5}" cy="${y + .5}" r=".455" stroke-width=".07"/>` : line(this.xy(d.from), this.xy(d.to), .16)}</g>`; }).join('');
  }
  // A wave of light over the board, starting at this square: for something you solved.
  celebrate(sq) {
    const [x, y] = this.xy(sq); for (const q of this.sqEl.children) { const [a, b] = this.xy(q.dataset.sq); q.style.setProperty('--far', Math.hypot(a - x, b - y).toFixed(2)); }
    this.el.classList.remove('wave'); void this.el.offsetWidth; this.el.classList.add('wave');
    clearTimeout(this.calm); this.calm = setTimeout(() => this.el.classList.remove('wave'), 1500);
  }
  wipe() { this.placed = ''; this.drawn = []; this.pen = null; this.sketch(); } // your own arrows
  point(arrows) { this.arrows = arrows; this.marks(); } // only other arrows; a piece you picked up stays picked up
  bad(sq) { this.heard?.('wrong'); this.sq(sq).classList.add('bad'); setTimeout(() => this.sq(sq).classList.remove('bad'), 700); }
  flip() { this.settle(); this.flipped = !this.flipped; this.drawSquares(); this.place(); this.marks(); }
  orient(flipped) { if (this.flipped !== flipped) this.flip(); }
  own(s) { const p = s && this.chess.get(s); return p && p.color === (this.movable ? this.chess.turn() : this.soon); }
  down(e) {
    if (this.asking) { this.pressed = e.target.closest('[data-promo]')?.dataset.promo; if (!this.pressed) this.settle(); return; } // beside the pieces: you don't play it after all
    const s = this.at(e); if (!s) return;
    if (e.button === 2) { this.pen = { from: s, to: s, pen: pen(e) }; try { this.el.setPointerCapture(e.pointerId); } catch {} return this.sketch(); }
    if (e.button) return;
    if (this.drawn.length && !this.keep) this.wipe();
    if (!this.movable && !this.soon) return;
    this.pre = null;
    if (this.sel && this.sel !== s && this.try(this.sel, s)) return;
    if (!this.own(s)) { this.sel = null; return this.marks(); }
    this.was = this.sel === s; this.sel = s; this.marks();
    this.drag = { s, el: this.pieces.get(s), x: e.clientX, y: e.clientY, on: false };
    try { this.el.setPointerCapture(e.pointerId); } catch {}
  }
  move(e) {
    if (this.pen) { const s = this.at(e); if (s && s !== this.pen.to) { this.pen.to = s; this.sketch(); } return; }
    const d = this.drag; if (!d) return;
    if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    d.on = true; d.el.classList.add('drag');
    const b = this.el.getBoundingClientRect();
    d.el.style.left = (e.clientX - b.left) / b.width * 100 - 6.25 + '%'; d.el.style.top = (e.clientY - b.top) / b.height * 100 - 6.25 + '%';
  }
  up(e) {
    if (this.pen) { // the same one again removes it
      const n = this.pen, same = d => d.from === n.from && d.to === n.to, old = this.drawn.find(same); this.pen = null;
      this.drawn = this.drawn.filter(d => !same(d)); if (old?.pen !== n.pen) this.drawn.push(n); this.sketch(); return this.onDraw?.(this.drawn.map(({ from, to, pen }) => ({ from, to, pen })));
    }
    const d = this.drag; if (!d) return; this.drag = null;
    d.el.classList.remove('drag');
    if (d.on) { const t = this.at(e); if (!(t && t !== d.s && this.try(d.s, t, true))) { this.sel = null; this.place(); this.marks(); } }
    else if (this.was) { this.sel = null; this.marks(); }
  }
  drop() { if (this.drag) { this.drag.el.classList.remove('drag'); this.drag = null; } }
  forget() { this.settle(); this.soon = this.pre = this.sel = null; this.drop(); } // another position: nothing you were doing goes on
  cancel() { this.pen = null; this.sketch(); if (this.drag) { this.drag.el.classList.remove('drag'); this.drag = null; this.place(); } }
  // Which piece a pawn becomes: four pieces over the board, the queen on the square the pawn goes to.
  ask(moves) {
    const { from, to, color } = moves[0], [x, y] = this.xy(to); this.asking = moves; this.pressed = null; this.place(); this.marks(); this.pieces.get(from).style.visibility = 'hidden';
    this.prEl.innerHTML = Object.entries(PROMOTE).map(([t, name]) => `<button data-promo="${t}" aria-label="${name}"><svg viewBox="0 0 45 45" aria-hidden="true">${PIECES[color + t]}</svg></button>`).join('');
    this.prEl.className = y ? 'up' : ''; this.prEl.style.left = x * 12.5 + '%'; this.prEl.hidden = false;
  }
  settle() { if (!this.asking) return; this.pieces.get(this.asking[0].from)?.style.removeProperty('visibility'); this.asking = null; this.prEl.hidden = true; }
  try(from, to, dragged) {
    if (!this.movable) { // too early: remember it
      if (!this.soon || !dragged && this.own(to)) return false;
      this.pre = { from, to }; this.sel = null; this.place(); this.marks(); return true;
    }
    const m = this.chess.moves({ square: from, verbose: true }).filter(m => m.to === to);
    if (!m.length) return false;
    this.sel = null;
    if (m[0].promotion && !this.toQueen?.()) this.ask(m); else this.onMove(m.find(x => x.promotion === 'q') || m[0]);
    return true;
  }
}
