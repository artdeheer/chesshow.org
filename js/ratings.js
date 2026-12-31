// The graph of a rating, without page code: which points belong to a period, and the picture. Points are [day, rating], a day counted from 1970.
export const DAY = 864e5, today = (now = Date.now()) => Math.floor(now / DAY);
export const SPANS = { 30: ['30d', 'in 30 days'], 90: ['90d', 'in 90 days'], 183: ['half a year', 'in half a year'], 365: ['year', 'in a year'], all: ['all time', ''] };
export const start = (span, now = today()) => span === 'all' ? -Infinity : now - span;

// The rating at the end of each day, from { t, rating } in any order.
export const daily = list => [...new Map(list.sort((a, b) => a.t - b.t).map(x => [today(x.t), x.rating]))];

// Your puzzle rating at the end of each day, with today's added. It starts with what it was before, so there's a line from the first day on.
export const dayRatings = (days, before, after, now = today()) => [...(Array.isArray(days) && days.length ? days : [[now - 1, before]]).filter(d => d[0] !== now), [now, after]].slice(-3000);

// Between the points nothing was played, so the rating stayed what it was: the line starts at the left edge and ends today where that's known.
export function period(points, span, current, now = today()) {
  const from = start(span, now), before = points.findLast(p => p[0] < from), out = points.filter(p => p[0] >= from && p[0] <= now);
  if (before && out[0]?.[0] !== from) out.unshift([from, before[1]]);
  if (out.length && current) { if (out.at(-1)[0] === now) out[out.length - 1] = [now, current]; else out.push([now, current]); }
  return out;
}
// Round numbers for the lines behind the graph, at most five.
export function scale(values) {
  const lo = Math.min(...values), hi = Math.max(...values), step = [10, 20, 50, 100, 200, 500, 1000].find(s => Math.ceil(hi / s) - Math.floor(lo / s) <= 4) || 2000, out = [];
  for (let v = Math.floor(lo / step) * step; out.length < 2 || out.at(-1) < hi; v += step) out.push(v);
  return out;
}
const words = (day, o) => new Date(day * DAY).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' }).toLowerCase();
export const date = day => words(day, { day: 'numeric', month: 'short', year: 'numeric' });
export const signed = n => n > 0 ? '+' + n : n < 0 ? '−' + -n : '±0';

// Everything is placed in percentages, so the graph fits every width without measuring.
export function graph(points, span, now = today()) {
  const from = span === 'all' ? Math.min(points[0][0], now - 1) : start(span, now), ticks = scale(points.map(p => p[1])), lo = ticks[0], hi = ticks.at(-1);
  const x = d => +((d - from) / (now - from) * 100).toFixed(2), y = v => +((hi - v) / (hi - lo) * 100).toFixed(2);
  const spots = points.map(([d, v]) => [x(d), y(v), v, date(d)]), long = now - from > 200;
  const html = `${ticks.map(v => `<i class="rule" style="top:${y(v)}%"><small>${v}</small></i>`).join('')}
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${spots.map(s => s[0] + ' ' + s[1]).join('L')}"/></svg>
  ${[0, 1, 2, 3].map(i => `<small class="day${[' mid', ' day-to', ' day-from'][i === 0 ? 2 : i === 3 ? 1 : 0]}" style="left:${i / 3 * 100}%">${words(Math.round(from + (now - from) * i / 3), long ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' })}</small>`).join('')}
  <i class="cross" hidden></i><i class="spot" hidden></i>`;
  return { html, spots };
}
