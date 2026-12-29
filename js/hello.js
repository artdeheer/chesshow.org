// The logo when you open the first page: the dot falls and bounces (style.css), then the knight flows out of it like a liquid.
// Every point of its outline hangs on a curve, the spine of the question mark. While the liquid rises along that curve the points
// go with it and turn with it, so at the end all of them are where they belong, and the logo's own path is put back.
import { $ } from './ui.js';

const POP = 560, FLOW = 1400; // milliseconds: when it comes out of the dot, and how long it takes to come to rest
const SPINE = [[238, 396], [239, 360], [250, 318], [270, 280], [284, 240], [281, 196], [258, 158], [214, 146], [170, 168], [136, 202], [104, 230]]; // from the tip of the neck to the nose
const knight = $('#logo .knight'), logo = knight.getAttribute('d'), body = document.body.classList;
let shape = null, run = 0;

const mix = (a, b, t) => a + (b - a) * t;
// The spine as many small steps, evenly spread: { x, y, turn } for u from 0 to 1, and straight on after its end.
function makeSpine() {
  const fine = [], P = SPINE; for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 40; k++) {
    const t = k / 40, [a, b, c, d] = [P[i - 1] || P[i], P[i], P[i + 1], P[i + 2] || P[i + 1]], at = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); fine.push([at(0), at(1)]);
  }
  fine.push(P.at(-1)); const far = [0]; for (let i = 1; i < fine.length; i++) far.push(far[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const N = 240, long = far.at(-1), pts = []; for (let n = 0, i = 0; n <= N; n++) { const l = long * n / N; while (i < far.length - 2 && far[i + 1] < l) i++; const t = (l - far[i]) / (far[i + 1] - far[i] || 1); pts.push([mix(fine[i][0], fine[i + 1][0], t), mix(fine[i][1], fine[i + 1][1], t)]); }
  let last = null; const turn = pts.map((_, i) => { const a = pts[Math.max(0, i - 4)], b = pts[Math.min(N, i + 4)]; let r = Math.atan2(b[1] - a[1], b[0] - a[0]); if (last != null) while (r - last > Math.PI) r -= 2 * Math.PI; if (last != null) while (last - r > Math.PI) r += 2 * Math.PI; return last = r; });
  const at = u => { const x = Math.max(0, Math.min(1, u)) * N, i = Math.min(N - 1, Math.floor(x)), t = x - i, over = (u - Math.max(0, Math.min(1, u))) * long, r = mix(turn[i], turn[i + 1], t); return { x: mix(pts[i][0], pts[i + 1][0], t) + Math.cos(r) * over, y: mix(pts[i][1], pts[i + 1][1], t) + Math.sin(r) * over, turn: r }; };
  return { pts, at, N };
}
// The outline as points, each with its place on the spine (u) and its distance from there.
function makeShape() {
  const spine = makeSpine(), test = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const parts = logo.match(/M[^M]+/g).map(d => {
    test.setAttribute('d', d); const long = test.getTotalLength(), n = Math.max(12, Math.round(long / 5)), pts = Array.from({ length: n }, (_, i) => { const p = test.getPointAtLength(long * i / n); return [p.x, p.y]; });
    const near = pts.map(([x, y]) => { let best = 0, d = Infinity; spine.pts.forEach(([a, b], i) => { const e = (a - x) ** 2 + (b - y) ** 2; if (e < d) { d = e; best = i; } }); return best / spine.N; });
    const w = Math.min(9, n >> 2), smooth = near.map((_, i) => { let s = 0; for (let k = -w; k <= w; k++) s += near[(i + k + n) % n]; return s / (2 * w + 1); }); // neighbours stay together
    const out = pts.map(([x, y], i) => { const s = spine.at(smooth[i]); return { u: smooth[i], dx: x - s.x, dy: y - s.y, turn: s.turn }; }); out.eye = d.startsWith('M166 178'); return out;
  });
  return { spine, parts };
}
// Rounds off an outline: every point goes to the middle of its neighbours. size below 1 makes it smaller around its own centre.
function soft(pts, amount, size) {
  const n = pts.length, w = Math.round(Math.min(26, n / 6) * amount); let out = pts;
  if (w) out = pts.map((_, i) => { let x = 0, y = 0; for (let k = -w; k <= w; k++) { const p = pts[(i + k + n) % n]; x += p[0]; y += p[1]; } return [x / (2 * w + 1), y / (2 * w + 1)]; });
  if (size < 1) { const x = out.reduce((a, p) => a + p[0], 0) / n, y = out.reduce((a, p) => a + p[1], 0) / n; out = out.map(p => [x + (p[0] - x) * size, y + (p[1] - y) * size]); }
  return out;
}
// The outline at t milliseconds after it came out.
function flow(t) {
  const { spine, parts } = shape, x = t / 1000, rise = 1 - Math.exp(-4.6 * x) * Math.cos(6.4 * x), size = 1 - Math.exp(-4 * x) * Math.cos(8 * x) * .8, sink = 52 * Math.exp(-5 * x); // up with a little too much speed and back, like jelly
  const round = Math.exp(-6.5 * x), grown = from => Math.max(0, Math.min(1, (x - from) / .28)); // first a smooth drop, the edges come later, then the mane, and the eye opens last
  return parts.map((p, i) => 'M' + soft(p.map(o => {
    const s = spine.at(o.u * rise), r = s.turn - o.turn, wave = 1 + .16 * Math.exp(-3.6 * x) * Math.sin(11 * x - 8 * o.u), k = size * wave, c = Math.cos(r) * k, n = Math.sin(r) * k;
    return [s.x + o.dx * c - o.dy * n, s.y + o.dx * n + o.dy * c + sink * (1 - o.u)];
  }), round, p.eye ? grown(.24) : i ? grown(.06) : 1).map(q => q.map(v => v.toFixed(1)).join(' ')).join('L') + 'Z').join('');
}
function rest() { run++; knight.setAttribute('d', logo); knight.style.opacity = ''; body.remove('hello'); }
export function hello() {
  rest(); if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  shape ??= makeShape(); const id = run; let start = null; void document.body.offsetWidth; body.add('hello');
  requestAnimationFrame(function draw(now) {
    if (id !== run) return; start ??= now; const t = now - start - POP;
    if (t >= FLOW) return rest();
    if (t >= 0) { knight.style.opacity = 1; knight.setAttribute('d', flow(t)); }
    requestAnimationFrame(draw);
  });
}
export const frame = t => { shape ??= makeShape(); knight.style.opacity = 1; knight.setAttribute('d', flow(t)); }; // to look at one moment
