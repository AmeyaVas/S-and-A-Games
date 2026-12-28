/* Gravity Golf's sound effects.

   Each row in SOUNDS is a list of numbers for zzfxSamples (zzfx.js), in its
   order: volume, randomness, frequency, attack, sustain, release, shape, shape
   curve, slide, delta slide, pitch jump, jump time, repeat, noise, modulation,
   bit crush, delay, sustain volume, decay, tremolo, filter. Randomness stays 0
   because each sound is made once and kept; the game varies the pitch when it
   plays one instead. */

'use strict';

const Sound = (() => {
  const KEY = 'gravity-golf/sound';
  const LEVEL = 0.25;

  const SOUNDS = {
    putt:   [.5, 0, 240, .001, .012, .09, 0, 1.3, -3],
    bounce: [.45, 0, 170, .001, .02, .16, 0, 1.2, -.7],
    wall:   [.3, 0, 330, .001, .01, .09, 1, 1, -1.2],
    burn:   [.5, 0, 120, .01, .08, .5, 4, 1.3, -.1, 0, 0, 0, 0, .4, 0, 0, 0, .6, .1, 0, -2400],
    cup:    [.42, 0, 420, .002, .03, .14, 0, 1, 0, 0, 210, .05],
    under:  [.32, 0, 523, .01, .3, .32, 1, 1, 0, 0, 262, .1, 0, 0, 0, 0, .07],
    par:    [.32, 0, 392, .01, .16, .26, 1, 1, 0, 0, 131, .1],
    over:   [.3, 0, 330, .01, .14, .26, 1, 1, 0, 0, -50, .12],
  };

  // The least time between two of the same sound, in ms, where one could
  // otherwise pile up on itself.
  const GAPS = { bounce: 70, wall: 70 };

  let on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch (_) { /* this visit only */ }

  let ctx = null, out = null, waking = false;
  const made = {}, last = {};

  /* Browsers keep a page silent until the player does something, and phones
     may silence it again after a call or an app switch, so every press checks.
     Capture, so it runs before the press itself makes a sound. */
  function wake() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !on) return;
    if (!ctx) {
      try { ctx = new Ctx(); } catch (_) { return; }   // no sound device: play on silently
      out = ctx.createGain();
      out.gain.value = LEVEL;
      // Evens out the moments when many sounds land at once.
      const limit = ctx.createDynamicsCompressor();
      out.connect(limit);
      limit.connect(ctx.destination);
    }
    if (ctx.state === 'running') return;
    waking = true;
    const done = () => { waking = false; };
    ctx.resume().then(done, done);
  }
  for (const type of ['keydown', 'pointerup', 'click']) addEventListener(type, wake, true);

  // rate shifts the pitch, gain the loudness; 1 is the sound as written.
  function play(name, rate = 1, gain = 1) {
    // A sound started while paused waits, and would go off late with the rest.
    if (!ctx || !on || document.hidden || (ctx.state !== 'running' && !waking)) return;
    const now = performance.now();
    if (now - (last[name] ?? -1e9) < (GAPS[name] || 0)) return;
    last[name] = now;
    if (!made[name]) {
      const samples = zzfxSamples(...SOUNDS[name]);
      made[name] = ctx.createBuffer(1, samples.length, 44100);
      made[name].getChannelData(0).set(samples);
    }
    const src = ctx.createBufferSource(), vol = ctx.createGain();
    src.buffer = made[name];
    src.playbackRate.value = rate;
    vol.gain.value = gain;
    src.connect(vol);
    vol.connect(out);
    src.start();
  }

  // A little off-pitch each time, so a repeated sound does not seem stamped out.
  const vary = () => 0.94 + Math.random() * 0.12;

  function toggle() {
    on = !on;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (_) { /* this visit only */ }
    wake();
    if (out) out.gain.value = on ? LEVEL : 0;   // cuts off whatever is still ringing
    play('cup');
  }

  return { play, vary, toggle, get on() { return on; } };
})();
