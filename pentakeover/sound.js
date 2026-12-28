/* Pentakeover's sound effects.

   Each row in SOUNDS is a list of numbers for zzfxSamples (zzfx.js), in its
   order: volume, randomness, frequency, attack, sustain, release, shape, shape
   curve, slide, delta slide, pitch jump, jump time, repeat, noise, modulation,
   bit crush, delay, sustain volume, decay, tremolo, filter. Randomness stays 0
   because each sound is made once and kept; the game varies the pitch when it
   plays one instead. */

'use strict';

const Sound = (() => {
  const KEY = 'pentakeover.sound';
  const LEVEL = 0.25;

  const SOUNDS = {
    tick:     [.18, 0, 620, .001, .006, .03, 1],
    march:    [.3, 0, 120, .002, .03, .08, 4, 1.4, 0, 0, 0, 0, .09, .2, 0, 0, 0, 1, 0, 0, -1400],
    claim:    [.28, 0, 330, .005, .1, .18, 1, 1, 0, 0, 110, .08],
    expand:   [.25, 0, 660, .002, .08, .2, 0, 1, 0, 0, 330, .06],
    recruit:  [.26, 0, 262, .005, .1, .14, 2, 1, 0, 0, 131, .08, 0, 0, 0, 0, 0, 1, 0, 0, -1800],
    battle:   [.5, 0, 90, .003, .08, .4, 4, 1.3, -.05, 0, 0, 0, .12, .5, 0, 0, 0, .7, .06, 0, -2600],
    taken:    [.3, 0, 294, .01, .22, .26, 2, 1, 0, 0, 147, .12, 0, 0, 0, 0, .05, 1, 0, 0, -2000],
    repulsed: [.3, 0, 220, .01, .16, .24, 2, 1, 0, 0, -44, .12, 0, 0, 0, 0, 0, 1, 0, 0, -1600],
    bombard:  [.5, 0, 70, .004, .06, .5, 4, 1.2, -.06, 0, 0, 0, 0, .6, 0, .2, 0, .6, .08],
    turn:     [.28, 0, 523, .004, .04, .5, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, .6, .1],
    win:      [.32, 0, 392, .01, .5, .5, 5, 1, 0, 0, 131, .16, 0, 0, 0, 0, .08],
    lose:     [.32, 0, 262, .01, .5, .5, 5, 1, 0, 0, -45, .2, 0, 0, 0, 0, .08],
  };

  // The least time between two of the same sound, in ms, where one could
  // otherwise pile up on itself.
  const GAPS = { tick: 30, march: 80, battle: 80 };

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
    play('tick');
  }

  return { play, vary, toggle, get on() { return on; } };
})();
