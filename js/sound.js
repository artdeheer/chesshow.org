// Small sounds, made by the browser itself, so there are no files. They can be turned off in the settings.
import { cfg } from './state.js';

const SOUNDS = { solved: [523.25, 659.25, 783.99, 1046.5], right: [783.99, 1046.5] }; // notes in hertz, one after the other
let ctx;
export function play(name) {
  if (cfg.quiet) return;
  try {
    ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume();
    SOUNDS[name].forEach((hz, i, all) => {
      const t = ctx.currentTime + .02 + i * .075, long = i === all.length - 1 ? .7 : .3;
      for (const [k, loud] of [[1, .11], [2, .03]]) { // the note, and a softer one an octave up that makes it ring
        const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz * k;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + long);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + long + .02);
      }
    });
  } catch {} // no sound is no problem
}
