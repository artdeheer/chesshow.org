// Liking an opening. Your own likes are saved in this browser; how many people like one comes from functions/api/likes.js.
// Without that (on your own computer, for example) liking still works, only without numbers.
import { read, save } from './state.js';

let counts = null, asked = null;
const mine = () => { const l = read('likes'); return Array.isArray(l) ? l.filter(x => typeof x === 'string') : []; };
export const liked = id => mine().includes(id);
export const likes = id => counts ? Math.max(counts[id] || 0, +liked(id)) : null; // null: not known
const who = () => { let w = read('likesBy'); if (typeof w !== 'string' || w.length < 20) save('likesBy', w = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('')); return w; }; // a random number, only for this
export const loadLikes = () => asked ??= fetch('api/likes').then(r => r.ok ? r.json() : Promise.reject()).then(d => { counts = d.counts || {}; }).catch(() => { asked = null; });
export async function like(id) {
  const on = !liked(id); save('likes', on ? [...mine(), id] : mine().filter(x => x !== id));
  if (!counts) await loadLikes(); if (!counts) return; // no server
  counts[id] = Math.max(0, (counts[id] || 0) + (on ? 1 : -1));
  try { const r = await fetch('api/likes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, on, who: who() }) }); if (r.ok) counts[id] = (await r.json()).count; } catch {} // offline: it counts on this computer
}
