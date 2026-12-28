/* Tank Duel — two tanks, one hill, one keyboard.

   Turn-based artillery. Set an angle, set a power, fire, and watch the shell
   arc over the ridge or into it. The ground is a heightmap that craters where
   shells land, so a long match slowly digs the field out from under both tanks
   and a shot that was safe on turn one can be lethal on turn ten.

   Controls are shared rather than split between the players. Only one tank
   acts per turn, so a second set of keys would be dead half the time; the
   dash says whose turn it is instead. */

(() => {
  'use strict';

  const cv = document.getElementById('canvas');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;

  // ---- tuning ----------------------------------------------------------
  const GRAVITY   = 0.22;   // px per step squared
  /* Wind has to be felt without taking over. At 0.0015 a full-strength 20
     blows a long shot about 50px off line — a correction you learn to make —
     whereas 0.012 accelerated the shell sideways harder than gravity pulled it
     down, which made aiming guesswork. */
  const WIND_ACC  = 0.0014; // sideways px per step squared, per unit of wind

  /* Wind is the one thing players argue about, so it is adjustable rather than
     baked in. windMax is the most it can ever blow; windStep is how far it may
     move between shots, never below 1 so the wind is never simply static.
     These survive a restart and a reload — you set them for the group, not for
     the round. */
  const cfg = { windOn: true, windMax: 12, windStep: 4, foe: 'human', volume: 5 };
  const SPEED      = 0.18;  // muzzle px per step, per unit of power
  const SUBSTEPS   = 4;     // collision accuracy within one animation frame
  const BLAST_R    = 30;    // crater radius
  const HURT_R     = 48;    // damage reaches further than the crater
  const MAX_DMG    = 42;
  const DIRECT_R   = 15;    // closer than this counts as a direct hit
  const DIRECT_DMG = 16;    // added on top of the blast damage

  const ANGLE_MIN = 5, ANGLE_MAX = 175;
  const POWER_MIN = 10, POWER_MAX = 100;

  // ---- state -----------------------------------------------------------
  let ground;        // Float32Array(W): surface y for each column
  let tanks;         // two of them, index 0 left and 1 right
  let turn;          // 0 or 1
  let wind;          // -20..20, positive blows right
  let shell;         // null when nobody is mid-flight
  let phase;         // 'aim' | 'fly' | 'over'
  let shake;         // screen-shake frames left
  let puffs;         // short-lived explosion marks

  const held = new Set();

  // ---- sound -----------------------------------------------------------

  /* Recorded sounds, and how loud to play each. The file is sounds/<name>.mp3. */
  const CLIPS = { tick: 0.56, fire: 1.46, blast: 1.52, clang: 1.52, flight: 0.18 };

  /* The two tunes are made by code: a row of numbers for zzfxSamples (zzfx.js),
     in its order: volume, randomness, frequency, attack, sustain, release, shape,
     shape curve, slide, delta slide, pitch jump, jump time, repeat, noise,
     modulation, bit crush, delay, sustain volume, decay, tremolo, filter. */
  const SOUNDS = {
    win:   [.32, 0, 392, .01, .3, .3, 5, 1, 0, 0, 131, .11, 0, 0, 0, 0, .06],
    lose:  [.32, 0, 294, .01, .32, .34, 5, 1, 0, 0, -55, .16, 0, 0, 0, 0, .06],
  };

  const audio = { ctx: null, out: null, made: {}, waking: false, lastTick: 0, ending: 0, wind: null };

  /* Load the recordings straight away, so the first one is ready in time. A page
     opened as a file may not fetch them; play() then uses an audio element. */
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (Offline && location.protocol !== 'file:') {
    const decoder = new Offline(1, 1, 44100);
    for (const name in CLIPS) {
      fetch(`sounds/${name}.mp3`)
        .then(res => { if (!res.ok) throw new Error(res.status); return res.arrayBuffer(); })
        .then(data => new Promise((ok, no) => decoder.decodeAudioData(data, ok, no)))
        .then(buffer => { audio.made[name] = buffer; })
        .catch(() => { /* this one stays silent */ });
    }
  }

  /* Browsers keep a page silent until the player does something, and phones
     may silence it again after a call or an app switch, so every press checks.
     Capture, so it runs before the press itself makes a sound. */
  function wakeAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !cfg.volume) return;
    if (!audio.ctx) {
      try { audio.ctx = new Ctx(); } catch (_) { return; }   // no sound device: play on silently
      audio.out = audio.ctx.createGain();
      audio.out.connect(audio.ctx.destination);
      syncVolume();
    }
    if (audio.ctx.state === 'running') return;
    audio.waking = true;
    const done = () => { audio.waking = false; };
    audio.ctx.resume().then(done, done);
  }
  for (const type of ['keydown', 'pointerup', 'click']) addEventListener(type, wakeAudio, true);

  // Squared, because loudness is heard that way: halfway sounds like half.
  const loudness = () => (cfg.volume / 10) ** 2;
  function syncVolume() {
    if (audio.out) audio.out.gain.value = loudness();
  }

  function playFile(name, rate) {
    const clip = new Audio(`sounds/${name}.mp3`);
    clip.preservesPitch = false;
    clip.playbackRate = rate;
    clip.volume = Math.min(1, loudness() * CLIPS[name]);
    clip.play().catch(() => { /* carry on without it */ });
  }

  function play(name, rate = 1) {
    const ctx = audio.ctx;
    // A sound started while paused waits, and would go off late with the rest.
    if (!ctx || !cfg.volume || (ctx.state !== 'running' && !audio.waking)) return;
    if (CLIPS[name]) {
      if (location.protocol === 'file:') { playFile(name, rate); return; }
      if (!audio.made[name]) return;       // not loaded yet
    } else if (!audio.made[name]) {
      const samples = zzfxSamples(...SOUNDS[name]);
      audio.made[name] = ctx.createBuffer(1, samples.length, 44100);
      audio.made[name].getChannelData(0).set(samples);
    }
    const src = ctx.createBufferSource(), vol = ctx.createGain();
    src.buffer = audio.made[name];
    src.playbackRate.value = rate;
    vol.gain.value = CLIPS[name] ?? 1;
    src.connect(vol);
    vol.connect(audio.out);
    src.start();
  }

  // A little off-pitch each time, so repeated shots do not sound stamped out.
  const vary = () => 0.94 + Math.random() * 0.12;

  /* Clicks while the barrel or the power moves, higher as the number climbs.
     Spaced by the clock, not by frames, so a fast screen does not buzz. */
  function tickAim(level) {
    const now = performance.now();
    if (now - audio.lastTick < 70) return;
    audio.lastTick = now;
    play('tick', 0.8 + level * 0.6);
  }

  /* Wind that rushes past for as long as a shell is in the air, higher in pitch
     on the way up and lower on the way down. Called every frame with the shell,
     or null, so it stops however the flight ends. */
  function syncFlight(shell) {
    const ctx = audio.ctx;
    if (!shell || !ctx || !cfg.volume || document.hidden) {
      if (audio.wind) audio.wind.stop();
      audio.wind = null;
      return;
    }
    const rate = Math.max(0.7, Math.min(1.3, 1 - shell.vy * 0.017));
    if (!audio.wind) {
      if (location.protocol === 'file:') audio.wind = flightFile();
      else if (audio.made.flight && ctx.state === 'running') audio.wind = flightLoop(ctx);
      else return;
    }
    audio.wind.rate(rate);
  }
  // No frames run while the tab is hidden, so nothing else would stop it.
  document.addEventListener('visibilitychange', () => { if (document.hidden) syncFlight(null); });

  function flightLoop(ctx) {
    const src = ctx.createBufferSource(), vol = ctx.createGain();
    src.buffer = audio.made.flight;
    src.loop = true;
    vol.gain.value = 0;
    vol.gain.setTargetAtTime(CLIPS.flight, ctx.currentTime, 0.04);
    src.connect(vol);
    vol.connect(audio.out);
    src.start();
    return {
      rate(r) { src.playbackRate.value = r; },
      stop() {
        vol.gain.setTargetAtTime(0, ctx.currentTime, 0.015);   // a hard cut would click
        src.stop(ctx.currentTime + 0.1);
      },
    };
  }

  function flightFile() {
    const clip = new Audio('sounds/flight.mp3');
    clip.loop = true;
    clip.preservesPitch = false;
    clip.volume = loudness() * CLIPS.flight;
    clip.play().catch(() => { /* carry on without it */ });
    return { rate(r) { clip.playbackRate = r; }, stop() { clip.pause(); } };
  }

  // ---- terrain ---------------------------------------------------------

  /* Three sine layers plus a centre ridge. The ridge is the point of the
     game — without something in the middle, every shot is a flat lob and
     angle stops mattering. */
  function makeGround() {
    ground = new Float32Array(W);
    const base = H * 0.72;
    const p1 = Math.random() * Math.PI * 2;
    const p2 = Math.random() * Math.PI * 2;
    const p3 = Math.random() * Math.PI * 2;
    // One height for the whole ridge. Rolling this inside the column loop
    // gives every column its own random offset, which renders as grass.
    const ridge = 90 + Math.random() * 30;

    for (let x = 0; x < W; x++) {
      const t = x / W;
      let y = base
        + Math.sin(t * Math.PI * 2 + p1) * 26
        + Math.sin(t * Math.PI * 5.5 + p2) * 13
        + Math.sin(t * Math.PI * 11 + p3) * 5;

      // A hill in the middle, tapering to nothing by the time it reaches
      // either tank's platform.
      const d = Math.abs(t - 0.5) / 0.32;
      if (d < 1) y -= Math.cos(d * Math.PI / 2) * ridge;

      ground[x] = Math.max(70, Math.min(H - 24, y));
    }

    // Flatten a short shelf under each tank so neither starts on a slope.
    flatten(90, 26);
    flatten(W - 90, 26);
  }

  function flatten(cx, half) {
    const y = ground[Math.round(cx)];
    for (let x = Math.max(0, cx - half); x <= Math.min(W - 1, cx + half); x++) {
      ground[x] = y;
    }
  }

  function groundAt(x) {
    const i = Math.round(x);
    if (i < 0 || i >= W) return H + 999;   // off-field: nothing to hit
    return ground[i];
  }

  // ---- setup -----------------------------------------------------------

  function reset() {
    clearTimeout(audio.ending);
    makeGround();
    tanks = [
      { x: 90,     hp: 100, angle: 45,  power: 55, colour: '#e0683c', name: 'Player 1' },
      { x: W - 90, hp: 100, angle: 135, power: 55, colour: '#4f9fd4', name: foeName() },
    ];
    for (const t of tanks) t.y = groundAt(t.x);
    turn = 0;
    shell = null;
    phase = 'aim';
    shake = 0;
    puffs = [];
    cpu.plan = null;
    cpu.shots = 0;
    wind = cfg.windOn ? Math.round((Math.random() * 2 - 1) * cfg.windMax) : 0;
    document.getElementById('overlay').hidden = true;
    syncHud();
  }

  /* Wind drifts rather than being re-rolled. An independent draw each turn
     meant it could go from 10 left to 15 right between two shots, which threw
     away everything the last shot taught you — and with a shell that leaves
     the field quickly, that could happen inside a second. Nudging it by a few
     points keeps a reading useful for a turn or two while still turning right
     round over the course of a match. */
  /* The drift bounces off the limits rather than stopping dead at them.
     Clamping made a random walk pile up against the cap and sit there for
     turns on end — technically still moving, but reading the same every shot.
     Reflecting sends it back the way it came, so the wind keeps circulating
     through the whole range. The loop is bounded and backed by a clamp because
     a single reflection is not enough when the step is wide relative to the
     cap, which it is once strength is turned right down. */
  function newWind() {
    if (!cfg.windOn) { wind = 0; return; }
    if (admin.freezeWind) return;
    let next = wind + (Math.random() * 2 - 1) * cfg.windStep;
    for (let i = 0; i < 4 && Math.abs(next) > cfg.windMax; i++) {
      next = (next > 0 ? 2 : -2) * cfg.windMax - next;
    }
    wind = Math.round(Math.max(-cfg.windMax, Math.min(cfg.windMax, next)));
  }

  /* Called when a setting changes mid-match: bring the wind now in play inside
     whatever the new limits are, rather than waiting a turn to take effect. */
  function applyCfg() {
    if (!cfg.windOn) wind = 0;
    else wind = Math.round(Math.max(-cfg.windMax, Math.min(cfg.windMax, wind)));
    syncHud();
  }

  // ---- firing ----------------------------------------------------------

  function fire() {
    if (phase !== 'aim') return;
    const t = tanks[turn];
    const rad = t.angle * Math.PI / 180;
    const v = t.power * SPEED;
    const muzzle = barrelTip(t);
    shell = {
      x: muzzle.x,
      y: muzzle.y,
      vx: Math.cos(rad) * v,
      vy: -Math.sin(rad) * v,
      trail: [],
    };
    phase = 'fly';
    play('fire', vary());
    syncHud();
  }

  function barrelTip(t) {
    const rad = t.angle * Math.PI / 180;
    return {
      x: t.x + Math.cos(rad) * 24,
      y: t.y - 11 - Math.sin(rad) * 24,
    };
  }

  function stepShell() {
    for (let s = 0; s < SUBSTEPS; s++) {
      shell.vy += GRAVITY / SUBSTEPS;
      shell.vx += wind * WIND_ACC / SUBSTEPS;
      shell.x += shell.vx / SUBSTEPS;
      shell.y += shell.vy / SUBSTEPS;

      // A shell that leaves the sides is simply gone. Leaving the top is
      // fine — high lobs are a legitimate way over the ridge.
      if (shell.x < -40 || shell.x > W + 40) { endTurn(); return; }

      for (const t of tanks) {
        if (Math.hypot(shell.x - t.x, shell.y - (t.y - 10)) < DIRECT_R) {
          boom(shell.x, shell.y, true);
          return;
        }
      }

      if (shell.y >= groundAt(shell.x)) { boom(shell.x, shell.y, false); return; }
    }

    shell.trail.push({ x: shell.x, y: shell.y });
    if (shell.trail.length > 90) shell.trail.shift();
  }

  /* Carve the crater, hurt whoever was standing near it, then let both tanks
     fall onto whatever ground is left. */
  function boom(x, y, direct) {
    for (let i = Math.max(0, Math.round(x - BLAST_R)); i <= Math.min(W - 1, Math.round(x + BLAST_R)); i++) {
      const dx = i - x;
      const bite = Math.sqrt(Math.max(0, BLAST_R * BLAST_R - dx * dx));
      ground[i] = Math.min(H - 6, Math.max(ground[i], y + bite));
    }

    for (const t of tanks) {
      const d = Math.hypot(x - t.x, y - (t.y - 10));
      if (d < HURT_R && !admin.god[tanks.indexOf(t)]) {
        let dmg = MAX_DMG * (1 - d / HURT_R);
        if (direct && d < DIRECT_R) dmg += DIRECT_DMG;
        t.hp = Math.max(0, Math.round(t.hp - dmg));
      }
    }

    for (const t of tanks) t.y = groundAt(t.x);

    play('blast', vary());
    if (direct) play('clang', vary());

    puffs.push({ x, y, r: 4, life: 18 });
    shake = 9;
    shell = null;

    const dead = tanks.filter(t => t.hp <= 0);
    if (dead.length) {
      phase = 'over';
      const winner = dead.length === 2 ? null : tanks[dead[0] === tanks[0] ? 1 : 0];
      showOver(winner);
    } else {
      endTurn();
    }
    syncHud();
  }

  function endTurn() {
    shell = null;
    if (phase === 'over') return;
    turn = 1 - turn;
    cpu.plan = null;
    newWind();
    phase = 'aim';
    syncHud();
  }

  function showOver(winner) {
    // Let the last explosion die down first. Losing to the computer, or a
    // draw, gets the falling tune.
    const won = winner && !(cfg.foe !== 'human' && winner === tanks[1]);
    clearTimeout(audio.ending);
    audio.ending = setTimeout(() => play(won ? 'win' : 'lose'), 600);

    const o = document.getElementById('overlay');
    document.getElementById('overlayTitle').textContent =
      winner ? winner.name + ' wins' : 'Both destroyed';
    document.getElementById('overlaySub').textContent =
      winner ? 'Direct hits and a dug-up hill did the rest.' : 'A draw, of sorts.';
    o.hidden = false;
    document.getElementById('again').focus();
  }

  // ---- input -----------------------------------------------------------

  const AIM_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ']);

  addEventListener('keydown', e => {
    // Typing into the testing panel is not play.
    if (e.target.closest && e.target.closest('#admin')) return;
    /* While the panel is open the sliders own the arrow keys and Space, so
       stealing either here would leave the controls unusable. */
    if (settingsOpen()) {
      if (e.key === 'Escape') closeSettings();
      return;
    }
    if (e.key === 'r' || e.key === 'R') { reset(); return; }
    if (AIM_KEYS.has(e.key)) e.preventDefault();
    if (cpuTurn()) return;   // the computer is aiming; hands off
    if (e.key === ' ') { fire(); return; }
    held.add(e.key);
  });

  addEventListener('keyup', e => held.delete(e.key));
  addEventListener('blur', () => held.clear());

  document.getElementById('again').addEventListener('click', reset);

  // ---- touch pad -------------------------------------------------------

  /* Each aim button holds its arrow key for as long as the finger stays on
     it, so the numbers sweep just as they do from the keyboard. Pointer
     capture keeps the hold even if the finger slides off the button. */
  for (const btn of document.querySelectorAll('#pad [data-key]')) {
    const key = btn.dataset.key;
    const release = () => { held.delete(key); btn.classList.remove('down'); };
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (settingsOpen() || cpuTurn()) return;
      held.add(key); btn.classList.add('down');
      try { btn.setPointerCapture(e.pointerId); } catch (_) { /* no capture */ }
    });
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', e => e.preventDefault());
  }
  document.getElementById('padFire').addEventListener('click', () => { if (!settingsOpen() && !cpuTurn()) fire(); });
  document.getElementById('padNew').addEventListener('click', reset);

  // ---- settings --------------------------------------------------------

  const panel = document.getElementById('settings');
  const onBox = document.getElementById('setWindOn');
  const maxRange = document.getElementById('setWindMax');
  const stepRange = document.getElementById('setWindStep');
  const foeSelect = document.getElementById('setFoe');
  const volRange = document.getElementById('setVolume');

  const settingsOpen = () => !panel.hidden;

  function openSettings() {
    held.clear();   // a key still down as the panel opens would otherwise stick
    panel.hidden = false;
    /* Focus Done, not the checkbox. Space is fire everywhere else in this
       game, and Space on a focused checkbox silently flips it — so a player
       reaching for the key they have been pressing all match would turn the
       wind off without meaning to. On Done it just closes the panel. */
    // Without scrolling to it, so a short screen still opens at the top.
    document.getElementById('closeSettings').focus({ preventScroll: true });
    panel.scrollTop = 0;
  }

  function closeSettings() {
    panel.hidden = true;
    document.getElementById('openSettings').focus();
  }

  /* Grey the sliders out when wind is off. They keep their values — turning
     wind back on should restore what you had, not a default. */
  function syncPanel() {
    document.getElementById('outVolume').textContent = cfg.volume || 'off';
    document.getElementById('outWindMax').textContent = cfg.windMax;
    document.getElementById('outWindStep').textContent = cfg.windStep;
    maxRange.disabled = stepRange.disabled = !cfg.windOn;
    maxRange.closest('.row').classList.toggle('off', !cfg.windOn);
    stepRange.closest('.row').classList.toggle('off', !cfg.windOn);
  }

  document.getElementById('openSettings').addEventListener('click', openSettings);
  document.getElementById('closeSettings').addEventListener('click', closeSettings);

  onBox.addEventListener('change', () => {
    cfg.windOn = onBox.checked; syncPanel(); applyCfg();
  });
  maxRange.addEventListener('input', () => {
    cfg.windMax = Number(maxRange.value); syncPanel(); applyCfg();
  });
  stepRange.addEventListener('input', () => {
    // Floor it here as well as on the input, so the rule holds whatever
    // route the value arrives by.
    cfg.windStep = Math.max(1, Number(stepRange.value)); syncPanel(); applyCfg();
  });

  volRange.addEventListener('input', () => {
    cfg.volume = Number(volRange.value); syncPanel(); wakeAudio(); syncVolume();
  });
  // Letting go of the slider fires a sample shot, to judge the level by.
  volRange.addEventListener('change', () => play('fire'));

  /* Switching opponent takes effect at once, mid-match included: if it is
     player 2's turn the computer simply picks the controls up. */
  foeSelect.addEventListener('change', () => {
    cfg.foe = foeSelect.value;
    tanks[1].name = foeName();
    cpu.plan = null;
    held.clear();
    syncHud();
  });

  /* What was picked last time, put back before the first match is dealt. Each
     value is checked on its own, so one that is missing or out of range falls
     back to its default without taking the others with it. */
  const SETTINGS_KEY = 'tankduel.settings';

  function saveCfg() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(cfg)); } catch (_) { /* this visit only */ }
  }

  function loadCfg() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch (_) { /* defaults */ }
    if (!d) return;
    const fits = (v, range) => Number.isInteger(v) && v >= Number(range.min) && v <= Number(range.max);
    if (typeof d.windOn === 'boolean') cfg.windOn = d.windOn;
    if (fits(d.windMax, maxRange)) cfg.windMax = d.windMax;
    if (fits(d.windStep, stepRange)) cfg.windStep = d.windStep;
    if (fits(d.volume, volRange)) cfg.volume = d.volume;
    if ([...foeSelect.options].some(o => o.value === d.foe)) cfg.foe = d.foe;
  }

  loadCfg();
  onBox.checked = cfg.windOn;
  maxRange.value = cfg.windMax;
  stepRange.value = cfg.windStep;
  foeSelect.value = cfg.foe;
  volRange.value = cfg.volume;
  syncPanel();

  // Every control in the panel is a setting, so one listener saves them all.
  // It runs after the control's own, once cfg holds the new value.
  panel.addEventListener('change', saveCfg);

  /* Held keys nudge the numbers every frame, so a long press sweeps smoothly
     instead of stepping once per key repeat. */
  function readAim() {
    if (phase !== 'aim' || settingsOpen()) return;
    if (cpuTurn()) { driveCpu(); return; }
    const t = tanks[turn];

    /* Up raises the barrel and down drops it, for whichever tank is firing.
       That needs a sign: angles run counter-clockwise from the right, so the
       left tank raises by counting up towards 90 and the right tank, aiming
       back the other way from 135, raises by counting down towards it. Without
       the flip, up would lower player 2's barrel. */
    const raise = turn === 0 ? 1 : -1;
    if (held.has('ArrowUp'))    t.angle += 0.9 * raise;
    if (held.has('ArrowDown'))  t.angle -= 0.9 * raise;
    t.angle = Math.max(ANGLE_MIN, Math.min(ANGLE_MAX, t.angle));

    if (held.has('ArrowRight')) t.power = Math.min(POWER_MAX, t.power + 0.8);
    if (held.has('ArrowLeft'))  t.power = Math.max(POWER_MIN, t.power - 0.8);
  }

  // ---- computer opponent ----------------------------------------------

  /* The computer always plays the right-hand tank. It can work out a perfect
     shot — simulate() is the real flight — so its skill lies entirely in the
     mistakes it makes on purpose, and those are modelled on a person's:

     - It carries an error: how far from your tank it is really aiming, in
       pixels along the ground. The first shot is a rough guess.
     - After each shot it sees where that one landed and corrects, but not
       exactly: it may fix only part of the miss, or overshoot the other way,
       so it brackets in rather than walking straight onto you.
     - Every shot also gets a fresh wobble, a slip of the hand, and a further
       wobble for every point the wind moved since its last shot, because a
       new wind reading spoils the correction it had worked out.
     - Now and then it simply fumbles one and the shot goes well wide.
     - Its pause before moving varies, so it does not tick like a metronome.

     Distances are pixels; the blast hurts within 48 and only inside 15 is a
     direct hit. Tuned from simulated matches: over its first eight shots easy
     does about 45 damage, normal 120 and hard 190. The levels differ in how
     well they learn as much as how steady they are, because with luck alone
     separating them an easy match out-damaged a normal one one time in three.
     Easy barely corrects and keeps a wide wobble, so it rarely settles on you;
     normal and hard reliably close in, hard more tightly. */
  const CPU_LEVELS = {
    //        first guess  correct this share of a miss  wobble  per wind pt  fumble
    easy:   { first: 280, fix: [0, 0.5],    wobble: 110, wind: 9,   fumble: 0.22 },
    normal: { first: 160, fix: [0.5, 1.2],  wobble: 48,  wind: 5,   fumble: 0.07 },
    hard:   { first: 115, fix: [0.7, 1.15], wobble: 32,  wind: 3.5, fumble: 0.04 },
  };
  const CPU_THINK = [25, 75];  // frames of pause before the barrel moves
  const CPU_SETTLE = 18;       // and after it arrives, before it fires

  const cpu = { plan: null, shots: 0, err: 0, lastMiss: 0, lastWind: 0 };

  const cpuTurn = () => cfg.foe !== 'human' && turn === 1 && phase !== 'over';
  function foeName() { return cfg.foe === 'human' ? 'Player 2' : 'Computer'; }

  function gauss() {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* Search every angle the right-hand tank would sensibly use and every power
     for the shot that comes down nearest the chosen spot. Ties go to the angle
     nearest 135, so it prefers a normal arc to a freak skim or a mortar. */
  function planCpuShot() {
    const t = tanks[1], foe = tanks[0];
    const lv = CPU_LEVELS[cfg.foe] || CPU_LEVELS.normal;
    const rand = (a, b) => a + Math.random() * (b - a);

    let err;
    if (cpu.shots === 0) {
      err = gauss() * lv.first;
    } else {
      // Fix part of the last miss (or too much of it), then wobble.
      err = cpu.lastMiss * (1 - rand(lv.fix[0], lv.fix[1]))
          + gauss() * lv.wobble
          + gauss() * lv.wind * Math.abs(wind - cpu.lastWind);
    }
    if (Math.random() < lv.fumble) err += (Math.random() < 0.5 ? -1 : 1) * rand(110, 220);
    cpu.err = err;

    const tx = Math.max(0, Math.min(W - 1, foe.x + err));
    const ty = Math.abs(tx - foe.x) < DIRECT_R ? foe.y - 10 : groundAt(tx);

    let best = null;
    for (let ang = 95; ang <= 172; ang += 1) {
      for (let pw = POWER_MIN; pw <= POWER_MAX; pw += 0.5) {
        const r = simulate(t, ang, pw);
        if (r.out) continue;
        const d = Math.hypot(r.x - tx, r.y - ty) + Math.abs(ang - 135) * 0.05;
        if (!best || d < best.d) best = { d, ang, pw };
      }
    }
    // Walled in with nothing that lands: lob it hard and high.
    if (!best) best = { ang: 120, pw: POWER_MAX };

    /* What it will see land: the miss it corrects from next turn. A shot that
       leaves the field reads as a big miss in that direction. */
    const r = simulate(t, best.ang, best.pw);
    cpu.lastMiss = r.out ? Math.sign(r.x - foe.x) * 300 : r.x - foe.x;
    cpu.lastWind = wind;

    const wait = Math.round(rand(CPU_THINK[0], CPU_THINK[1]));
    cpu.plan = { angle: best.ang, power: best.pw, wait, settle: CPU_SETTLE };
  }

  /* Swing the barrel and sweep the power at the same pace a held key does, so
     you can watch it line up, then fire. */
  function driveCpu() {
    if (!cpu.plan) planCpuShot();
    const p = cpu.plan, t = tanks[1];
    if (p.wait > 0) { p.wait--; return; }
    // Snap the last step onto the target: adding the remainder in floating
    // point can leave a residue that never quite reaches zero.
    const toward = (v, goal, rate) => Math.abs(goal - v) <= rate ? goal : v + Math.sign(goal - v) * rate;
    const moving = t.angle !== p.angle || t.power !== p.power;
    t.angle = toward(t.angle, p.angle, 0.9);
    t.power = toward(t.power, p.power, 0.8);
    if (moving) return;
    if (p.settle-- > 0) return;
    cpu.shots++;
    fire();
  }

  // ---- HUD -------------------------------------------------------------

  function syncHud() {
    const t = tanks[turn];
    document.getElementById('hp1').style.width = tanks[0].hp + '%';
    document.getElementById('hp2').style.width = tanks[1].hp + '%';
    document.getElementById('angleVal').textContent = Math.round(t.angle) + '°';
    document.getElementById('powerVal').textContent = Math.round(t.power);
    document.getElementById('turnWho').textContent = t.name;
    document.getElementById('turnWho').style.color = t.colour;
    document.getElementById('name2').textContent = tanks[1].name;
    document.getElementById('turn').lastChild.textContent = cpuTurn() ? ' is aiming' : ' to fire';

    const arrow = wind === 0 ? '—' : (wind > 0 ? '→' : '←');
    document.getElementById('windVal').textContent =
      cfg.windOn ? arrow + ' ' + Math.abs(wind) : 'off';
  }

  // ---- drawing ---------------------------------------------------------

  function draw() {
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      shake--;
    }

    // Sky: dusk, lighter at the horizon.
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0b0d07');
    sky.addColorStop(0.72, '#2b2f1d');
    sky.addColorStop(1, '#3a3a22');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, H + 40);

    // Ground, with a lit top edge so the surface reads clearly.
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x < W; x++) ctx.lineTo(x, ground[x]);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = '#3c4529';
    ctx.fill();

    ctx.beginPath();
    for (let x = 0; x < W; x++) x ? ctx.lineTo(x, ground[x]) : ctx.moveTo(x, ground[x]);
    ctx.strokeStyle = '#5c6b3c';
    ctx.lineWidth = 2;
    ctx.stroke();

    for (const t of tanks) drawTank(t);

    if (shell) {
      ctx.beginPath();
      shell.trail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.strokeStyle = '#f0a52c66';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(shell.x, shell.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd98a';
      ctx.fill();
    }

    if (admin.preview && phase === 'aim') drawPreview();

    puffs = puffs.filter(p => p.life > 0);
    for (const p of puffs) {
      p.r += 3.4;
      p.life--;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(240,165,44,' + (p.life / 26) + ')';
      ctx.fill();
    }

    ctx.restore();
  }

  function drawTank(t) {
    const dead = t.hp <= 0;
    ctx.save();
    ctx.translate(t.x, t.y);

    // Barrel first, so the hull covers where it joins.
    if (!dead) {
      const tip = barrelTip(t);
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(tip.x - t.x, tip.y - t.y);
      ctx.strokeStyle = t.colour;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.fillStyle = dead ? '#4a4a3c' : t.colour;
    ctx.fillRect(-15, -9, 30, 9);               // hull
    ctx.beginPath();                            // turret
    ctx.arc(0, -9, 7, Math.PI, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1b1d13';                  // tracks
    for (let i = -12; i <= 12; i += 6) {
      ctx.fillRect(i - 2, -2, 4, 3);
    }

    // A marker above whoever is about to fire, so you never lose your turn.
    if (!dead && turn === tanks.indexOf(t) && phase === 'aim') {
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(-5, -38);
      ctx.lineTo(5, -38);
      ctx.closePath();
      ctx.fillStyle = '#f0a52c';
      ctx.fill();
    }

    ctx.restore();
  }

  // ---- loop ------------------------------------------------------------

  function frame() {
    const t = tanks[turn], angle = t.angle, power = t.power;
    readAim();
    if (t.power !== power) tickAim(t.power / POWER_MAX);
    else if (t.angle !== angle) tickAim(Math.sin(t.angle * Math.PI / 180));
    if (phase === 'fly' && shell) stepShell();
    syncFlight(phase === 'fly' ? shell : null);
    if (phase === 'aim') syncHud();
    draw();
    if (adminOn && (admin.tick = (admin.tick + 1) % 10) === 0) refreshAdmin();
    requestAnimationFrame(frame);
  }

  // ---- testing tools ---------------------------------------------------

  const ADMIN_KEY = 'tankduel.admin';
  let adminOn = false;
  try { adminOn = localStorage.getItem(ADMIN_KEY) === '1'; } catch (_) { /* stays off */ }
  const admin = { god: [false, false], freezeWind: false, preview: false, el: null, info: null, btn: null, tick: 0 };

  let typed = '';
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('#admin, #settings')) return;
    if (adminOn && e.code === 'Backquote') { toggleAdmin(); return; }
    if (!adminOn && /^[a-z]$/i.test(e.key)) {
      typed = (typed + e.key.toLowerCase()).slice(-5);
      if (typed === 'admin') unlockAdmin();
    }
  });
  let titleTaps = [];
  document.querySelector('h1').addEventListener('click', () => {
    if (adminOn) return;
    const now = performance.now();
    titleTaps = titleTaps.filter(t => now - t < 3000).concat(now);
    if (titleTaps.length >= 5) unlockAdmin();
  });

  function unlockAdmin() {
    adminOn = true; typed = ''; titleTaps = [];
    try { localStorage.setItem(ADMIN_KEY, '1'); } catch (_) { /* this visit only */ }
    showAdminButton();
    toggleAdmin();
  }
  function lockAdmin() {
    adminOn = false;
    Object.assign(admin, { god: [false, false], freezeWind: false, preview: false });
    try { localStorage.removeItem(ADMIN_KEY); } catch (_) { /* nothing stored */ }
    if (admin.el) admin.el.hidden = true;
    if (admin.btn) admin.btn.hidden = true;
  }
  // Phones have no backtick, so the wind line gets a button while unlocked.
  function showAdminButton() {
    if (!admin.btn) {
      admin.btn = document.createElement('button');
      admin.btn.id = 'openAdmin';
      admin.btn.type = 'button';
      admin.btn.textContent = 'Admin';
      admin.btn.addEventListener('click', toggleAdmin);
      document.getElementById('openSettings').after(admin.btn);
    }
    admin.btn.hidden = false;
  }
  function toggleAdmin() {
    if (!adminOn) return;
    if (!admin.el) buildAdmin();
    admin.el.hidden = !admin.el.hidden;
    held.clear();
    refreshAdmin();
  }

  function buildAdmin() {
    const btn = (act, label, arg = '') => `<button type="button" data-a="${act}" data-arg="${arg}">${label}</button>`;
    const el = document.createElement('aside');
    el.id = 'admin'; el.hidden = true;
    el.innerHTML = `<header><b>Admin</b><span>${btn('lock', 'Lock admin')}<button type="button" data-a="close" aria-label="Close">&times;</button></span></header>
      <section><h3>Tanks</h3>
        ${[0, 1].map(i => `<div class="btns"><span class="who p${i + 1}">P${i + 1}</span>${btn('heal', 'Heal', i)}<input id="adHp${i}" inputmode="numeric" placeholder="hp">${btn('sethp', 'Set', i)}${btn('god', 'No damage', i)}</div>`).join('')}
        <div class="btns">${btn('swap', 'Switch turn')}${btn('move', '◀ Move', -20)}${btn('move', 'Move ▶', 20)}</div></section>
      <section><h3>Aim</h3>
        <div class="btns">${btn('preview', 'Show path')}${btn('aimpow', 'Power to hit')}${btn('aimbest', 'Best shot')}</div></section>
      <section><h3>Wind</h3>
        <div class="btns"><input id="adWind" inputmode="numeric" placeholder="-25…25">${btn('setwind', 'Set')}${btn('calm', 'Calm')}${btn('freeze', 'Freeze')}</div></section>
      <section><h3>Ground</h3>
        <div class="btns">${btn('terrain', 'New terrain')}${btn('flat', 'Flatten')}</div></section>
      <section><h3>Result</h3>
        <div class="btns">${btn('win', 'P1 wins', 0)}${btn('win', 'P2 wins', 1)}${btn('draw', 'Draw')}${btn('new', 'New match')}</div></section>
      <section><h3>Live</h3><pre id="adInfo"></pre></section>`;
    document.body.appendChild(el);
    admin.el = el; admin.info = el.querySelector('#adInfo');
    // A panel button lets go of focus once pressed, or the next Space would
    // press it again instead of firing.
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { b.blur(); adminAct(b.dataset.a, b.dataset.arg); } });
  }

  /* The shell's flight without firing it: the same steps stepShell takes,
     against the current ground and wind. Ends on the ground, a tank or the
     side of the field. */
  function simulate(t, angle, power, keepPath) {
    const rad = angle * Math.PI / 180, v = power * SPEED;
    const tip = { x: t.x + Math.cos(rad) * 24, y: t.y - 11 - Math.sin(rad) * 24 };
    let x = tip.x, y = tip.y, vx = Math.cos(rad) * v, vy = -Math.sin(rad) * v;
    const path = keepPath ? [{ x, y }] : null;
    for (let n = 0; n < 3000; n++) {
      for (let s = 0; s < SUBSTEPS; s++) {
        vy += GRAVITY / SUBSTEPS; vx += wind * WIND_ACC / SUBSTEPS;
        x += vx / SUBSTEPS; y += vy / SUBSTEPS;
        if (x < -40 || x > W + 40) return { x, y, out: true, path };
        for (const k of tanks) if (Math.hypot(x - k.x, y - (k.y - 10)) < DIRECT_R) return { x, y, tank: k, path };
        if (y >= groundAt(x)) return { x, y, path };
      }
      if (path) path.push({ x, y });
    }
    return { x, y, out: true, path };
  }
  const missBy = (r, foe) => r.tank === foe ? 0 : r.out ? 1e6 : Math.hypot(r.x - foe.x, r.y - (foe.y - 10));

  function drawPreview() {
    const t = tanks[turn];
    const r = simulate(t, t.angle, t.power, true);
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    r.path.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.lineTo(r.x, r.y);
    ctx.strokeStyle = 'rgba(255,217,138,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (!r.out) { ctx.setLineDash([]); ctx.beginPath(); ctx.arc(r.x, r.y, BLAST_R, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(240,165,44,0.5)'; ctx.stroke(); }
    ctx.restore();
  }

  function adminAct(a, arg) {
    if (a === 'close') { admin.el.hidden = true; return; }
    if (a === 'lock') { lockAdmin(); return; }
    if (a === 'new') { reset(); refreshAdmin(); return; }
    const t = tanks[turn], foe = tanks[1 - turn], i = +arg;
    if (a === 'god') admin.god[i] = !admin.god[i];
    if (a === 'preview') admin.preview = !admin.preview;
    if (a === 'freeze') admin.freezeWind = !admin.freezeWind;
    if (phase === 'over' && a !== 'god' && a !== 'preview' && a !== 'freeze') { refreshAdmin(); return; }
    if (a === 'heal') tanks[i].hp = 100;
    if (a === 'sethp') {
      const v = Math.round(+document.getElementById('adHp' + i).value);
      if (Number.isFinite(v) && v > 0) tanks[i].hp = Math.min(100, v);
    }
    if (a === 'swap' && phase === 'aim') { turn = 1 - turn; }
    if (a === 'move') {
      t.x = Math.max(20, Math.min(W - 20, t.x + i));
      t.y = groundAt(t.x);
    }
    if (a === 'setwind' && cfg.windOn) {
      const v = Math.round(+document.getElementById('adWind').value);
      if (Number.isFinite(v)) wind = Math.max(-25, Math.min(25, v));
    }
    if (a === 'calm') wind = 0;
    // Search the power for this angle, or every angle and power, for the
    // shot that lands closest to the other tank.
    if ((a === 'aimpow' || a === 'aimbest') && phase === 'aim') {
      let best = null;
      const angles = a === 'aimpow' ? [t.angle] : Array.from({ length: ANGLE_MAX - ANGLE_MIN + 1 }, (_, k) => ANGLE_MIN + k);
      for (const ang of angles) for (let pw = POWER_MIN; pw <= POWER_MAX; pw += 0.5) {
        const d = missBy(simulate(t, ang, pw), foe);
        if (!best || d < best.d) best = { d, ang, pw };
      }
      if (best) { t.angle = best.ang; t.power = best.pw; }
    }
    if (a === 'terrain' || a === 'flat') {
      if (a === 'terrain') makeGround();
      else { const y = H * 0.72; ground.fill(y); }
      for (const k of tanks) k.y = groundAt(k.x);
    }
    if (a === 'win' || a === 'draw') {
      shell = null;
      if (a === 'win') tanks[1 - i].hp = 0; else tanks[0].hp = tanks[1].hp = 0;
      phase = 'over';
      showOver(a === 'win' ? tanks[i] : null);
    }
    syncHud();
    refreshAdmin();
  }

  function refreshAdmin() {
    if (!admin.el || admin.el.hidden) return;
    const on = (sel, v) => { for (const b of admin.el.querySelectorAll(sel)) b.classList.toggle('on', v(b)); };
    on('[data-a=god]', b => admin.god[+b.dataset.arg]);
    on('[data-a=preview]', () => admin.preview);
    on('[data-a=freeze]', () => admin.freezeWind);
    const t = tanks[turn], foe = tanks[1 - turn];
    const shot = phase === 'aim' ? simulate(t, t.angle, t.power) : null;
    admin.info.textContent = [
      `phase ${phase}   turn ${t.name}`,
      `wind ${wind}${cfg.windOn ? '' : ' (off)'}   max ${cfg.windMax} step ${cfg.windStep}${admin.freezeWind ? '   frozen' : ''}`,
      '',
      ...tanks.map((k, n) => `P${n + 1} hp ${k.hp}${admin.god[n] ? ' (no damage)' : ''}  x ${Math.round(k.x)} y ${Math.round(k.y)}  ${Math.round(k.angle)}° pw ${Math.round(k.power)}`),
      '',
      shot ? `this shot lands x ${Math.round(shot.x)}${shot.out ? ' (off field)' : shot.tank ? ' — direct hit on ' + shot.tank.name : `, ${Math.round(missBy(shot, foe))}px from ${foe.name}`}` : '',
      shell ? `shell x ${Math.round(shell.x)} y ${Math.round(shell.y)}  v ${shell.vx.toFixed(1)},${shell.vy.toFixed(1)}` : '',
    ].join('\n');
  }

  if (adminOn) showAdminButton();

  reset();
  frame();
})();
