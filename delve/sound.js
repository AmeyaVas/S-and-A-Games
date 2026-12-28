/* Delve's sound effects.

   Most are short recordings, listed in CLIPS and kept in sounds/. The rest are
   made by code: each row in SOUNDS is a list of numbers for zzfxSamples
   (zzfx.js), in its order: volume, randomness, frequency, attack, sustain,
   release, shape, shape curve, slide, delta slide, pitch jump, jump time, repeat,
   noise, modulation, bit crush, delay, sustain volume, decay, tremolo, filter.
   Randomness stays 0 because each sound is made once and kept; the game varies
   the pitch when it plays one instead. */

'use strict';

const Sound = (() => {
  const KEY = 'delve.sound';
  const LEVEL = 0.25;

  const SOUNDS = {
    blink:   [.26, 0, 900, .005, .04, .14, 1, 1, -8],
    heal:    [.24, 0, 660, .003, .04, .14, 0, 1, 0, 0, 220, .05],
    beacon:  [.34, 0, 330, .03, .3, .6, 0, 1, 0, 0, 165, .16, 0, 0, 0, 0, .1],
    relic:   [.3, 0, 294, .01, .2, .4, 1, 1, 0, 0, 147, .1, 0, 0, 0, 0, .08],
    win:     [.3, 0, 294, .02, .6, .5, 1, 1, 0, 0, 73, .08, .16, 0, 0, 0, .2],
    die:     [.36, 0, 220, .01, .3, .6, 2, 1, -.25, 0, 0, 0, 0, .05, 0, 0, .08, .7, .1, 0, -1600],
  };

  // Recorded sounds: how loud to play each take. The first take of shot, say, is
  // sounds/shot-1.mp3. With several, a random one plays each time.
  const CLIPS = {
    shot:    [0.43, 0.47],
    hit:     [0.63, 0.65],
    kill:    [0.92, 1.01, 0.95],
    hurt:    [1.45, 1.43],
    block:   [0.95, 0.97],
    jump:    [0.45, 0.51],
    flutter: [0.72],
    pad:     [0.96],
    crystal: [0.8],
    acid:    [0.64],
    snort:   [1.12],
    orbs:    [0.72],
    roar:    [1.35, 1.7],
    slam:    [1.46, 1.76],
    fall:    [1.6],
    clear:   [0.8],
  };

  // The least time between two of the same sound, in ms, where one could
  // otherwise pile up on itself.
  const GAPS = { shot: 60, hit: 45, kill: 40, acid: 80, heal: 50, orbs: 80 };

  let on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch (_) { /* this visit only */ }

  let ctx = null, out = null, waking = false;
  const made = {}, last = {};

  /* Load the recordings straight away, so the first one is ready in time. A page
     opened as a file may not fetch them; play() then uses an audio element. */
  const path = (name, i) => `sounds/${name}-${i + 1}.mp3`;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (Offline && location.protocol !== 'file:') {
    const decoder = new Offline(1, 1, 44100);
    for (const name in CLIPS) CLIPS[name].forEach((_, i) => {
      fetch(path(name, i))
        .then(res => { if (!res.ok) throw new Error(res.status); return res.arrayBuffer(); })
        .then(data => new Promise((ok, no) => decoder.decodeAudioData(data, ok, no)))
        .then(buffer => { made[path(name, i)] = buffer; })
        .catch(() => { /* this one stays silent */ });
    });
  }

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

  function playFile(src, rate, gain) {
    const clip = new Audio(src);
    clip.preservesPitch = false;
    clip.playbackRate = rate;
    clip.volume = Math.min(1, LEVEL * gain);
    clip.play().catch(() => { /* carry on without it */ });
  }

  // rate shifts the pitch, gain the loudness; 1 is the sound as written.
  function play(name, rate = 1, gain = 1) {
    // A sound started while paused waits, and would go off late with the rest.
    if (!ctx || !on || document.hidden || (ctx.state !== 'running' && !waking)) return;
    const now = performance.now();
    if (now - (last[name] ?? -1e9) < (GAPS[name] || 0)) return;
    last[name] = now;
    let key = name;
    if (CLIPS[name]) {
      const take = Math.floor(Math.random() * CLIPS[name].length);
      key = path(name, take);
      gain *= CLIPS[name][take];
      if (location.protocol === 'file:') { playFile(key, rate, gain); return; }
      if (!made[key]) return;              // not loaded yet
    } else if (!made[name]) {
      const samples = zzfxSamples(...SOUNDS[name]);
      made[name] = ctx.createBuffer(1, samples.length, 44100);
      made[name].getChannelData(0).set(samples);
    }
    const src = ctx.createBufferSource(), vol = ctx.createGain();
    src.buffer = made[key];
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
