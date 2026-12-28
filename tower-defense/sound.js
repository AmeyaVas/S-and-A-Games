/* Castle Defense's sound effects.

   Most are short recordings, listed in CLIPS and kept in sounds/. The rest are
   made by code: each row in SOUNDS is a list of numbers for zzfxSamples
   (zzfx.js), in its order: volume, randomness, frequency, attack, sustain,
   release, shape, shape curve, slide, delta slide, pitch jump, jump time, repeat,
   noise, modulation, bit crush, delay, sustain volume, decay, tremolo, filter.
   Randomness stays 0 because each sound is made once and kept; the game varies
   the pitch when it plays one instead. */

'use strict';

const Sound = (() => {
  const KEY = 'castle.sound';
  const LEVEL = 0.25;

  const SOUNDS = {
    wave:    [.3, 0, 196, .03, .3, .25, 2, 1, 0, 0, 98, .16, 0, 0, 0, 0, 0, 1, 0, 0, -1400],
    bosswave: [.42, 0, 98, .04, .5, .4, 2, 1, 0, 0, -16, .28, 0, 0, 0, 0, .06, 1, 0, 0, -1200],
    clear:   [.28, 0, 392, .01, .2, .25, 1, 1, 0, 0, 196, .1],
    lose:    [.32, 0, 262, .01, .5, .5, 5, 1, 0, 0, -45, .2, 0, 0, 0, 0, .08],
  };

  // Recorded sounds: how loud to play each take. The first take of archer, say, is
  // sounds/archer-1.mp3. With several, a random one plays each time.
  const CLIPS = {
    archer:  [0.52, 0.5],
    cannon:  [0.96, 1.72],
    mage:    [0.63, 0.65],
    blast:   [0.96, 0.96],
    kill:    [0.72],
    boss:    [1.6],
    leak:    [1.13],
    coin:    [0.46, 0.5],
    build:   [1.12],
    upgrade: [0.88],
    deny:    [0.8],
    win:     [1.12],
  };

  // The least time between two of the same sound, in ms, where one could
  // otherwise pile up on itself.
  const GAPS = { archer: 90, cannon: 60, mage: 60, blast: 60, kill: 60, coin: 400, leak: 120, deny: 120 };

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
    play('build');
  }

  return { play, vary, toggle, get on() { return on; } };
})();
