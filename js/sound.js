// Small sounds, made by the browser itself, so there are no files. They can be turned off in the settings.
import { cfg } from './state.js';

// A note that rings, a tap of wood (noise through a filter), and what each sound is made of. at: seconds from now.
function note(ctx, at, hz, loud, long, type = 'sine') {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + .008); g.gain.exponentialRampToValueAtTime(.0001, at + long);
  o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + long + .02);
}
const ring = (ctx, at, hz, loud, long) => { note(ctx, at, hz, loud, long); note(ctx, at, hz * 2, loud * .27, long); };
function tap(ctx, at, hz, loud, long) {
  const n = Math.ceil(ctx.sampleRate * long), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 4;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = 1.2; g.gain.value = loud;
  s.connect(f).connect(g).connect(ctx.destination); s.start(at);
}
const SWEEP = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5]; // one note for every ring of squares the light reaches
export const SOUNDS = {
  move: (c, t) => { tap(c, t, 1500, .5, .05); note(c, t, 190, .1, .07); },
  take: (c, t) => { tap(c, t, 2300, .7, .06); tap(c, t + .035, 1200, .5, .06); note(c, t, 150, .14, .09); },
  wrong: (c, t) => { note(c, t, 196, .11, .16, 'triangle'); note(c, t + .1, 155.56, .11, .26, 'triangle'); },
  right: (c, t) => { ring(c, t, 783.99, .1, .3); ring(c, t + .075, 1046.5, .1, .6); },
  solved: (c, t) => { SWEEP.forEach((hz, i) => ring(c, t + i * .075, hz, .035 + i * .007, .35)); for (const hz of [523.25, 783.99, 1046.5, 1318.5]) ring(c, t + .6, hz, .05, 1.1); }, // as fast as the wave in style.css: 75 milliseconds a square
  tick: (c, t) => tap(c, t, 3200, .22, .025),
  hurry: (c, t) => { tap(c, t, 3200, .5, .03); note(c, t, 880, .035, .05); },
  over: (c, t) => { ring(c, t, 659.25, .09, .5); ring(c, t + .16, 523.25, .09, .5); ring(c, t + .32, 392, .09, .9); },
};
let ctx;
export function play(name) {
  if (cfg.quiet) return;
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); SOUNDS[name](ctx, ctx.currentTime + .02); } catch {} // no sound is no problem
}
