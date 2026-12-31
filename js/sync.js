// Putting two versions of what someone reached together, as on a laptop and a phone. Logic without any page code, so that it can be tested in Node.
// Nothing gets lost: of every part the furthest one stays, and lists are joined. a is this browser, b the account; where neither is further, a wins.
export const KEYS = ['progress', 'settings', 'puzzles', 'puzzleRating', 'rush', 'missed', 'minigames', 'own', 'ownGone', 'likes']; // the same as in functions/api
export const SETTINGS = ['user', 'liUser', 'months', 'sel', 'side', 'fav', 'ratingBy', 'ownRating', 'queen']; // the theme, the sound and the size of the board belong to a device

const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, arr = x => Array.isArray(x) ? x : [], num = x => typeof x === 'number' && isFinite(x) ? x : 0;
const each = (a, b, f) => { const out = {}; a = obj(a); b = obj(b); for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (k !== '__proto__') out[k] = !(k in b) ? a[k] : !(k in a) ? b[k] : f(a[k], b[k]); return out; };
const further = by => (a, b) => num(obj(b)[by]) > num(obj(a)[by]) ? b : a, highest = (a, b) => each(a, b, (x, y) => Math.max(num(x), num(y)));
const join = (a, b) => [...new Set([...arr(a), ...arr(b)])];

const days = (a, b) => { const [first, second] = further('solved')(a, b) === b ? [a, b] : [b, a]; return [...new Map([...arr(obj(first).days), ...arr(obj(second).days)].filter(d => num(arr(d)[0]) && num(arr(d)[1])).map(d => [d[0], d[1]]))].sort((x, y) => x[0] - y[0]); }; // of a day on both, the one furthest

const HOW = {
  progress: (a, b) => ({ ...obj(b), ...obj(a),
    cards: each(obj(a).cards, obj(b).cards, (x, y) => num(obj(y).n) > num(obj(x).n) || num(obj(y).n) === num(obj(x).n) && num(obj(y).due) > num(obj(x).due) ? y : x),
    done: each(obj(a).done, obj(b).done, (x, y) => Math.min(num(x), num(y))),
    replies: each(obj(a).replies, obj(b).replies, (x, y) => each(x, y, (p, q) => num(arr(q)[0]) > num(arr(p)[0]) ? q : p)) }),
  settings: (a, b) => { const out = { ...obj(b) }; for (const [k, v] of Object.entries(obj(a))) if (v !== '' && v != null) out[k] = v; for (const k of ['sel', 'side']) out[k] = { ...obj(obj(b)[k]), ...obj(obj(a)[k]) }; if (obj(a).fav || obj(b).fav) out.fav = !obj(a).fav ? b.fav : !obj(b).fav ? a.fav : join(a.fav, b.fav); return out; },
  puzzles: join, likes: join, missed: (a, b) => ({ done: join(obj(a).done, obj(b).done).slice(-1000), n: Math.max(num(obj(a).n), num(obj(b).n)) }),
  puzzleRating: (a, b) => ({ ...further('solved')(a, b), best: Math.max(num(obj(a).best), num(obj(b).best)), ...(obj(a).days || obj(b).days ? { days: days(a, b) } : {}) }),
  rush: highest, ownGone: highest,
  minigames: (a, b) => each(a, b, (x, y) => typeof x === 'number' || typeof y === 'number' ? Math.max(num(x), num(y)) : further('total')(x, y)),
  own: (a, b) => { const out = new Map(); for (const d of [...arr(a), ...arr(b)]) if (d?.id) { const had = out.get(d.id); if (!had || num(d.at) > num(had.at)) out.set(d.id, d); } return [...out.values()]; },
};
export function merge(a, b) {
  const out = {}; a = obj(a); b = obj(b);
  for (const k of KEYS) { const v = a[k] == null ? b[k] : b[k] == null ? a[k] : HOW[k](a[k], b[k]); if (v != null) out[k] = v; }
  if (out.own) out.own = out.own.filter(d => !(num(obj(out.ownGone)[d.id]) >= num(d.at) && obj(out.ownGone)[d.id])); // deleted on one of them after it was last changed
  return out;
}
export const onlySettings = s => Object.fromEntries(SETTINGS.filter(k => obj(s)[k] != null).map(k => [k, s[k]]));
// The same text for the same content, whatever the order of the keys.
export const same = x => JSON.stringify(x, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([p], [q]) => p < q ? -1 : 1)) : v);
export const mark = x => { let a = 0xdeadbeef, b = 0x41c6ce57; for (const c of same(x)) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); } return ((a >>> 0).toString(36) + (b >>> 0).toString(36)); };
