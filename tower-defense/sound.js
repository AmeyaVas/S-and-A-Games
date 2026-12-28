/* Castle Defense's sound effects.

   Each row in SOUNDS is a list of numbers for zzfxSamples (zzfx.js), in its
   order: volume, randomness, frequency, attack, sustain, release, shape, shape
   curve, slide, delta slide, pitch jump, jump time, repeat, noise, modulation,
   bit crush, delay, sustain volume, decay, tremolo, filter. Randomness stays 0
   because each sound is made once and kept; the game varies the pitch when it
   plays one instead. */

'use strict';

const Sound = (() => {
  const KEY = 'castle.sound';
  const LEVEL = 0.25;

  const SOUNDS = {
    archer:  [.13, 0, 900, .001, .01, .05, 1, 1, -9],
    cannon:  [.55, 0, 95, .002, .04, .3, 3, .8, -.12, 0, 0, 0, .05, 0, 0, 0, .06, .8, .03, .5, -500],
    mage:    [.24, 0, 760, .005, .05, .2, 0, 1, -3, 0, 0, 0, 0, 0, 24],
    blast:   [.8, 0, 900, .002, .03, .3, 2, 2, -2.4, 0, 0, 0, .06, 2.5, 0, .25, 0, .5, .05, .5],
    kill:    [.24, 0, 300, .001, .02, .1, 2, 1.4, -2, 0, 0, 0, 0, .1],
    boss:    [.45, 0, 420, .005, .5, .5, 2, 1.6, -1.5, 0, -20, .1, .16, 1.2, 0, .2, 0, .8, .1, .5],
    leak:    [.42, 0, 220, .005, .1, .22, 2, 1, -.5, 0, -50, .09],
    coin:    [.12, 0, 988, .001, .05, .14, 0, 1, 0, 0, 330, .05],
    build:   [.5, 0, 900, .001, .24, .08, 1, 1.6, -16, 0, 0, 0, .1, .05, 0, 0, 0, 1, 0, .75],
    upgrade: [.28, 0, 440, .005, .1, .2, 1, 1, 0, 0, 220, .08],
    deny:    [.24, 0, 140, .002, .06, .06, 5, 1],
    wave:    [.3, 0, 196, .03, .3, .25, 2, 1, 0, 0, 98, .16, 0, 0, 0, 0, 0, 1, 0, 0, -1400],
    bosswave: [.42, 0, 98, .04, .5, .4, 2, 1, 0, 0, -16, .28, 0, 0, 0, 0, .06, 1, 0, 0, -1200],
    clear:   [.28, 0, 392, .01, .2, .25, 1, 1, 0, 0, 196, .1],
    win:     [.3, 0, 262, .01, .55, .4, 2, 1, 0, 0, 65, .07, .14, 0, 0, 0, 0, 1, 0, 0, -2200],
    lose:    [.32, 0, 262, .01, .5, .5, 5, 1, 0, 0, -45, .2, 0, 0, 0, 0, .08],
  };

  // The least time between two of the same sound, in ms, where one could
  // otherwise pile up on itself.
  const GAPS = { archer: 90, cannon: 60, mage: 60, blast: 60, kill: 60, coin: 400, leak: 120, deny: 120 };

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
    play('build');
  }

  return { play, vary, toggle, get on() { return on; } };
})();
