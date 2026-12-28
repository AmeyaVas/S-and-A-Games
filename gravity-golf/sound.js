/* Gravity Golf's sound effects.

   Most are short recordings, listed in CLIPS and kept in sounds/. The rest are
   made by code: each row in SOUNDS is a list of numbers for zzfxSamples
   (zzfx.js), in its order: volume, randomness, frequency, attack, sustain,
   release, shape, shape curve, slide, delta slide, pitch jump, jump time, repeat,
   noise, modulation, bit crush, delay, sustain volume, decay, tremolo, filter.
   Randomness stays 0 because each sound is made once and kept; the game varies
   the pitch when it plays one instead. */

'use strict';

const Sound = (() => {
  const KEY = 'gravity-golf/sound';
  const LEVEL = 0.25;

  const SOUNDS = {
    under:  [.32, 0, 523, .01, .3, .32, 1, 1, 0, 0, 262, .1, 0, 0, 0, 0, .07],
    par:    [.32, 0, 392, .01, .16, .26, 1, 1, 0, 0, 131, .1],
    over:   [.3, 0, 330, .01, .14, .26, 1, 1, 0, 0, -50, .12],
  };

  // Recorded sounds: how loud to play each take. The first take of putt, say, is
  // sounds/putt-1.mp3. With several, a random one plays each time.
  const CLIPS = {
    putt:   [1.09, 1.09, 1.44],
    bounce: [1.22, 1.66, 1.47],
    wall:   [0.99, 0.82, 1.1],
    burn:   [1.12],
    cup:    [1.28],
  };

  // The least time between two of the same sound, in ms, where one could
  // otherwise pile up on itself.
  const GAPS = { bounce: 70, wall: 70 };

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

  /* The whoosh of being drawn into a gravity well. It lasts as long as the pull
     does, so it is built from live oscillators instead of a row in SOUNDS: two
     detuned saws and some hiss, through one filter that opens as the pull grows
     and pulses faster. amount is 0 (silent) to 1 (skimming the surface). */
  let well = null;
  function buildWell() {
    const gain = ctx.createGain(), filter = ctx.createBiquadFilter();
    gain.gain.value = 0;
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 9;
    filter.connect(gain);
    gain.connect(out);

    const saws = [-9, 9].map(cents => {
      const saw = ctx.createOscillator(), level = ctx.createGain();
      saw.type = 'sawtooth';
      saw.detune.value = cents;
      level.gain.value = 0.3;
      saw.connect(level);
      level.connect(filter);
      saw.start();
      return saw;
    });

    const hiss = ctx.createBufferSource(), hissLevel = ctx.createGain();
    hiss.buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = hiss.buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    hiss.loop = true;
    hissLevel.gain.value = 0.22;
    hiss.connect(hissLevel);
    hissLevel.connect(filter);
    hiss.start();

    // The techno part: a pulse that opens and closes the filter.
    const pulse = ctx.createOscillator(), depth = ctx.createGain();
    depth.gain.value = 0;
    pulse.connect(depth);
    depth.connect(filter.detune);
    pulse.start();
    return { gain, filter, saws, pulse, depth };
  }

  function whoosh(amount) {
    if (!ctx || !on || document.hidden || ctx.state !== 'running') amount = 0;
    if (!well) {
      if (!amount) return;
      well = buildWell();
    }
    // The pull is weak through most of a well, so lift the low end or only the last
    // moment before the surface would be heard.
    amount = Math.sqrt(amount);
    const t = ctx.currentTime;
    const glide = (param, to, secs) => param.setTargetAtTime(to, t, secs);
    // Swells in quickly, trails off a little slower.
    glide(well.gain.gain, 0.55 * amount, amount ? 0.04 : 0.09);
    if (!amount) return;
    glide(well.filter.frequency, 260 * 13 ** amount, 0.05);   // 260 Hz up to 3400
    for (const saw of well.saws) glide(saw.frequency, 70 * 4 ** amount, 0.06);   // up two octaves
    glide(well.pulse.frequency, 7 + 9 * amount, 0.05);
    glide(well.depth.gain, 1100, 0.05);
  }
  // The game stops drawing in a hidden tab, so nothing else would end the whoosh.
  document.addEventListener('visibilitychange', () => { if (document.hidden) whoosh(0); });

  // A little off-pitch each time, so a repeated sound does not seem stamped out.
  const vary = () => 0.94 + Math.random() * 0.12;

  function toggle() {
    on = !on;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (_) { /* this visit only */ }
    wake();
    if (out) out.gain.value = on ? LEVEL : 0;   // cuts off whatever is still ringing
    play('cup');
  }

  return { play, whoosh, vary, toggle, get on() { return on; } };
})();
