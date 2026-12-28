# Tank Duel

An artillery duel for two players on one keyboard, or one player against the computer, built with plain HTML5 Canvas and vanilla JavaScript — no frameworks, no build step, no dependencies. Two tanks sit either side of a hill, take turns setting an angle and a power, and fire. The ground is a heightmap that craters where shells land, so the field slowly digs itself out from under both players.

With nobody else in the room, pick a computer opponent under **Settings** and it takes the right-hand tank.

## Setup

There's nothing to install. Just open `index.html` in a browser:

- **Windows**: double-click `index.html`, or right-click → Open with → your browser.
- **Or from a terminal**:

  ```
  start index.html       (Windows)
  open index.html        (macOS)
  xdg-open index.html    (Linux)
  ```

That's it — the game runs entirely client-side.

## How to play

Both players share the same keys, because only one tank acts per turn. The dash
at the bottom says whose turn it is, and an amber arrow sits above the tank that
is about to fire.

| Key | Does |
|---|---|
| <kbd>&uarr;</kbd> <kbd>&darr;</kbd> | Raise and lower the barrel |
| <kbd>&rarr;</kbd> <kbd>&larr;</kbd> | More and less power |
| <kbd>Space</kbd> | Fire |
| <kbd>R</kbd> | Start a new match |

Hold an arrow key rather than tapping it — the numbers sweep while it is held.

On a phone or tablet the same controls appear as buttons under the field (or
beside it, with the phone held sideways): **▲ ▼** for the angle, **− +** for the
power, **Fire**, and **New match**. Hold an aim button and the number sweeps,
just like holding the key. Pass the phone across when the turn changes.

Up always *raises* the firing tank's barrel, whichever side it is on. The two
tanks aim in opposite directions, so the key has to mean "raise" rather than a
fixed direction of rotation, or it would be inverted for player 2.

1. **Read the wind** at the top of the screen. It changes every turn and is the only thing the two numbers don't tell you.
2. **Set an angle and a power**, then fire. The shell arcs under gravity, drifts with the wind, and explodes on whatever it meets first.
3. **Watch where it landed.** A miss still craters the hill, which changes what is possible next turn — including for you.
4. A near miss hurts; a direct hit hurts considerably more. First tank to zero loses.

Shells that fly off the left or right edge are simply gone, and the turn passes. Going off the **top** is fine — lobbing a shell high over the ridge is a legitimate way to reach someone dug in on the far side.

## Playing the computer

Under **Settings → Opponent**, set **Player 2** to *Computer · easy*, *normal*
or *hard*. It plays the right-hand tank, so you always go first. On its turn
the dash reads "Computer is aiming", your keys and buttons do nothing, and you
watch its barrel and power sweep into place before it fires. Switching takes
effect at once, mid-match included, and is remembered for next time.

The computer can work out a perfect shot, so its skill is in the mistakes it
makes on purpose, and those are modelled on a person's. Its first shot is a
rough guess. After that it corrects from where its last shot landed, but not
exactly: sometimes it fixes only part of the miss, sometimes it overshoots the
other way, so it brackets in on you rather than walking straight onto you. Every
shot also gets a slip of the hand, plus a little more for every point the wind
moved since its last turn, and now and then it simply fumbles one wide.

| Level | How it plays | Damage over its first 8 shots (simulated) |
|---|---|---|
| Easy | Barely learns from a miss and has a shaky hand, so it rarely settles on you | About 45 |
| Normal | Brackets in over a few shots, then hurts you about half the time | About 120 |
| Hard | Finds you quickly and stays close, but still misses some | About 190 |

Luck still matters: an easy match will occasionally go worse for you than a
normal one, roughly one time in seven.

The numbers are `CPU_LEVELS` near the middle of `game.js`.

## Settings

**Settings**, beside the wind reading at the top, opens a panel with the
opponent picker, the sound volume and three wind controls. Changes take effect
straight away and survive <kbd>R</kbd>, so you set them once for the group
rather than once per round. They are also saved in the browser, so the next
visit starts with whatever you last picked.

| Setting | Default | What it does |
|---|---|---|
| Volume | 5 | How loud the sound effects are, from 0 to 10. At 0 the game is silent and the readout says `off`. |
| Wind on | on | Switch the wind off entirely. The readout says `off` and shells fly on gravity alone. |
| Strength | 12 | The most the wind can ever blow, either way. At 25 a long shot needs a large correction; at 3 it is barely a nudge. |
| Shift per turn | 4 | How far the wind may move between shots, from **1** to 12. Low keeps it readable between turns; high makes every shot a fresh problem. It cannot be set to 0 — the wind always moves a little. |

Turning wind off leaves the two sliders greyed but keeps their values, so
switching it back on restores what you had.

Pressing <kbd>Space</kbd> with the panel open closes it rather than firing —
the Done button takes focus deliberately, because Space is fire everywhere else
and on a focused checkbox it would silently flip the wind off instead.

## Sound

Aiming, firing, the wind around a flying shell, explosions and direct hits are
short recordings in [`sounds/`](sounds/), with their volumes in `CLIPS` near the top of
[`game.js`](game.js). To change one, replace its MP3 with another of the same name.
They come from the
[game-sound-effects](https://www.npmjs.com/package/game-sound-effects) collection,
which lists its sounds as CC0 (free to use, no credit needed). They are by
[Kenney](https://kenney.nl) and authors on [OpenGameArt](https://opengameart.org)
and [Freesound](https://freesound.org), trimmed and in places combined here.

The winning and losing tunes are generated in the browser by
[`zzfx.js`](zzfx.js), a trimmed copy of
[ZzFX](https://github.com/KilledByAPixel/ZzFX) by Frank Force (MIT licence, kept
at the top of the file). Each is one row of numbers in `SOUNDS` in `game.js`. To
hear or change one, paste it into the
[ZzFX designer](https://killedbyapixel.github.io/ZzFX/) as `zzfx(...[the numbers])`.

Browsers keep a page silent until you press a key or tap, so there is no sound
before your first input.

## Notes on the physics

Gravity, wind and muzzle speed are the three constants at the top of `game.js`, and they interact more than you would expect. Wind in particular is tuned to about an eighth of gravity at full strength: enough that a long shot needs a correction of roughly fifty pixels, but not enough to make aiming guesswork. An earlier build had it accelerating the shell sideways *harder* than gravity pulled it down, and the game was unplayable — a point-blank shot drifted forty pixels off target.

Each frame is stepped four times for collision, so a fast shell cannot tunnel through a thin ridge or past a tank.

## Files

- [`index.html`](index.html) — page structure, health tracks and the dash
- [`style.css`](style.css) — layout and the painted-steel theme
- [`game.js`](game.js) — terrain, ballistics, turns, damage, sound effects and rendering
- [`zzfx.js`](zzfx.js) — the ZzFX sound generator, for the two tunes
- [`sounds/`](sounds/) — the recorded effects
