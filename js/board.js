import { PIECES } from './pieces.js';

const FILES = 'abcdefgh';

// A small chessboard: drag or click to move, highlights and arrows.
export class Board {
  constructor(el, onMove) {
    this.el = el; this.onMove = onMove; this.flipped = false;
    this.chess = null; this.movable = false; this.sel = null; this.arrows = []; this.last = null;
    this.pieces = new Map();
    el.innerHTML = '<div class="squares"></div><div class="pcs"></div><svg id="arrows" viewBox="0 0 8 8" aria-hidden="true"></svg><span id="badge" aria-hidden="true"></span>';
    [this.sqEl, this.pcEl, this.arEl, this.bdEl] = el.children;
    this.drawSquares();
    el.addEventListener('pointerdown', e => this.down(e));
    el.addEventListener('pointermove', e => this.move(e));
    el.addEventListener('pointerup', e => this.up(e));
    el.addEventListener('pointercancel', () => this.cancel());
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
  set(chess, { last = null, arrows = [], movable = false, badge = null } = {}) {
    this.badge = badge;
    this.chess = chess; this.last = last; this.arrows = arrows; this.movable = movable; this.sel = null;
    const want = new Map();
    for (const row of chess.board()) for (const p of row) if (p) want.set(p.square, p.color + p.type);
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
  }
  place() {
    for (const [s, el] of this.pieces) {
      const [x, y] = this.xy(s); el.dataset.s = s; el.style.left = x * 12.5 + '%'; el.style.top = y * 12.5 + '%';
    }
  }
  marks() {
    for (const q of this.sqEl.children) q.classList.remove('lm', 'sel', 'dot', 'cap', 'bad');
    if (this.last) for (const s of [this.last.from, this.last.to]) this.sq(s).classList.add('lm');
    if (this.sel) {
      this.sq(this.sel).classList.add('sel');
      for (const m of this.chess.moves({ square: this.sel, verbose: true })) this.sq(m.to).classList.add(this.chess.get(m.to) ? 'cap' : 'dot');
    }
    const b = this.badge; this.bdEl.hidden = !b;
    if (b) { const [x, y] = this.xy(b.sq); this.bdEl.className = b.cls; this.bdEl.innerHTML = b.html; this.bdEl.style.left = Math.min(x + 1, 7.8) * 12.5 + '%'; this.bdEl.style.top = Math.max(y, .2) * 12.5 + '%'; }
    this.arEl.innerHTML = this.arrows.map(a => {
      const [x1, y1] = this.xy(a.from).map(v => v + .5), [x2, y2] = this.xy(a.to).map(v => v + .5);
      const d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
      const bx = x2 - ux * .42, by = y2 - uy * .42, w = a.w ?? .17, h = w / 2 + .185; // w: thickness, o: opacity
      return `<g class="${a.cls || ''}"${a.san ? ` data-arrow="${a.san}"` : ''} opacity="${a.o ?? 1}"><line x1="${x1 + ux * .25}" y1="${y1 + uy * .25}" x2="${bx}" y2="${by}" stroke-width="${w}"/><path d="M${x2 - ux * .04} ${y2 - uy * .04}L${bx - uy * h} ${by + ux * h}L${bx + uy * h} ${by - ux * h}Z"/></g>`;
    }).join('');
  }
  point(arrows) { this.arrows = arrows; this.marks(); } // only other arrows; a piece you picked up stays picked up
  bad(sq) { this.sq(sq).classList.add('bad'); setTimeout(() => this.sq(sq).classList.remove('bad'), 700); }
  flip() { this.flipped = !this.flipped; this.drawSquares(); this.place(); this.marks(); }
  orient(flipped) { if (this.flipped !== flipped) this.flip(); }
  own(s) { const p = s && this.chess.get(s); return p && p.color === this.chess.turn(); }
  down(e) {
    if (!this.movable || e.button) return;
    const s = this.at(e); if (!s) return;
    if (this.sel && this.sel !== s && this.try(this.sel, s)) return;
    if (!this.own(s)) { this.sel = null; return this.marks(); }
    this.was = this.sel === s; this.sel = s; this.marks();
    this.drag = { s, el: this.pieces.get(s), x: e.clientX, y: e.clientY, on: false };
    try { this.el.setPointerCapture(e.pointerId); } catch {}
  }
  move(e) {
    const d = this.drag; if (!d) return;
    if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    d.on = true; d.el.classList.add('drag');
    const b = this.el.getBoundingClientRect();
    d.el.style.left = (e.clientX - b.left) / b.width * 100 - 6.25 + '%'; d.el.style.top = (e.clientY - b.top) / b.height * 100 - 6.25 + '%';
  }
  up(e) {
    const d = this.drag; if (!d) return; this.drag = null;
    d.el.classList.remove('drag');
    if (d.on) { const t = this.at(e); if (!(t && t !== d.s && this.try(d.s, t))) { this.sel = null; this.place(); this.marks(); } }
    else if (this.was) { this.sel = null; this.marks(); }
  }
  cancel() { if (this.drag) { this.drag.el.classList.remove('drag'); this.drag = null; this.place(); } }
  try(from, to) {
    const m = this.chess.moves({ square: from, verbose: true }).filter(m => m.to === to);
    if (!m.length) return false;
    this.sel = null;
    this.onMove(m.find(x => x.promotion === 'q') || m[0]); // always promotes to a queen
    return true;
  }
}
