/* Delve's sound effects.

   Each row in SOUNDS is a list of numbers for zzfxSamples (zzfx.js), in its
   order: volume, randomness, frequency, attack, sustain, release, shape, shape
   curve, slide, delta slide, pitch jump, jump time, repeat, noise, modulation,
   bit crush, delay, sustain volume, decay, tremolo, filter. Randomness stays 0
   because each sound is made once and kept; the game varies the pitch when it
   plays one instead. */

'use strict';

const Sound = (() => {
  const KEY = 'delve.sound';
  const LEVEL = 0.25;

  const SOUNDS = {
    shot:    [.15, 0, 620, .001, .012, .06, 1, 1, -7],
    hit:     [.17, 0, 240, .001, .008, .05, 2, 1.4, -2],
    kill:    [.36, 0, 700, .002, .08, .16, 1, 1, -6, 0, 0, 0, .055, .1, 0, 0, .07],
    hurt:    [.45, 0, 260, .002, .05, .18, 2, 1.2, -1.2, 0, 0, 0, 0, .1],
    block:   [.75, 0, 1480, .001, .02, .32, 0, 1, 0, 0, 0, 0, 0, 0, 410, 0, .05],
    jump:    [.15, 0, 260, .002, .03, .08, 0, 1, 2.4],
    flutter: [.17, 0, 420, .002, .03, .1, 0, 1, 3],
    pad:     [.32, 0, 200, .002, .06, .2, 0, 1, 4],
    blink:   [.26, 0, 900, .005, .04, .14, 1, 1, -8],
    heal:    [.24, 0, 660, .003, .04, .14, 0, 1, 0, 0, 220, .05],
    crystal: [.3, 0, 1046, .002, .05, .4, 0, 1, 0, 0, 392, .06, 0, 0, 0, 0, .12],
    beacon:  [.34, 0, 330, .03, .3, .6, 0, 1, 0, 0, 165, .16, 0, 0, 0, 0, .1],
    acid:    [.22, 0, 340, .005, .03, .14, 0, 1.2, -1.6, 0, 0, 0, 0, .2],
    snort:   [.4, 0, 130, .02, .14, .12, 2, .8, -1, 0, 0, 0, .045, .5, 0, 0, 0, 1, 0, .7, -700],
    orbs:    [.26, 0, 520, .02, .12, .14, 0, 1, 5, 0, 0, 0, .06],
    roar:    [.9, 0, 160, .12, .45, .5, 2, 1, -.12, 0, 0, 0, .05, .1, 7, 0, .13, .8, .1, .6, -1300],
    slam:    [.55, 0, 180, .001, .03, .32, 0, .6, -.8, 0, 0, 0, 0, .3, 0, 0, .16],
    fall:    [.55, 0, 300, .01, 1, .8, 1, 1, -.8, 0, -14, .1, .2, .3, 0, .1, .18, .7, .2],
    clear:   [.3, 0, 220, .02, .3, .4, 0, 1, 0, 0, 110, .06, .13, 0, 0, 0, .15],
    relic:   [.3, 0, 294, .01, .2, .4, 1, 1, 0, 0, 147, .1, 0, 0, 0, 0, .08],
    win:     [.3, 0, 294, .02, .6, .5, 1, 1, 0, 0, 73, .08, .16, 0, 0, 0, .2],
    die:     [.36, 0, 220, .01, .3, .6, 2, 1, -.25, 0, 0, 0, 0, .05, 0, 0, .08, .7, .1, 0, -1600],
  };

  // The least time between two of the same sound, in ms, where one could
  // otherwise pile up on itself.
  const GAPS = { shot: 60, hit: 45, kill: 40, acid: 80, heal: 50, orbs: 80 };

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
    play('crystal');
  }

  return { play, vary, toggle, get on() { return on; } };
})();
