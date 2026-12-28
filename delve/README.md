# Delve

A cave-dweller roguelite platformer, built with plain HTML5 Canvas and vanilla JavaScript — no frameworks, no build step, no dependencies. One run is a descent through five cave depths with a single life: follow the glow-moss down winding tunnels and tall shafts, shoot whatever crawls, flies or spits at you, take a relic at the bottom of every depth, and break the Warden waiting under the fifth.

The levels are hand-made, but marked spots in them reroll every run, so no two descents play quite the same.

## Setup

There's nothing to install. Just open `index.html` in a browser:

- **Windows**: double-click `index.html`, or right-click → Open with → your browser.
- **Or from a terminal**:

  ```
  start index.html       (Windows)
  open index.html        (macOS)
  xdg-open index.html    (Linux)
  ```

Your records (deepest depth, best full run on each difficulty, total kills) are kept in `localStorage`. Some browsers refuse that to `file://` pages; the game still plays, it just won't remember. Serving the repo root over HTTP avoids it — see the [top-level README](../README.md).

## Tutorial

The first time you press **Begin descent** you go through *The Training Tunnel*
instead: one long cave of lesson rooms with the instructions painted on the
walls. It walks through moving, jumping, planks, pits, shooting, spikes, lava,
life sparks, beacons, every enemy, every crystal, pads and staircases, lifts,
glow-moss, every relic and the Warden. Dying there puts you back at the last
sign you passed, and nothing in it counts towards your records.

Finishing it (or **Skip tutorial** from the pause menu) is remembered, so later
visits go straight to Depth 1. Anyone who had already played before the
tutorial existed skips it too. The **Tutorial** button on the title screen
replays it whenever you like.

## How to play

| Key | Does |
|---|---|
| <kbd>A</kbd> <kbd>D</kbd> or <kbd>&larr;</kbd> <kbd>&rarr;</kbd> | Move |
| <kbd>W</kbd>, <kbd>&uarr;</kbd> or <kbd>Space</kbd> | Jump — hold for higher |
| <kbd>S</kbd> or <kbd>&darr;</kbd> | Drop through a plank |
| Mouse | Aim |
| Click / hold, or <kbd>F</kbd> | Fire |
| <kbd>Shift</kbd> | Blink dash (while you have charges) |
| <kbd>Esc</kbd> | Pause |

Jumps forgive a late press off a ledge and an early press before landing.

### On a phone or tablet

Touch controls appear by themselves on a touch screen. Hold the phone sideways
(portrait asks you to turn it).

| Touch | Does |
|---|---|
| Left thumb, drag sideways | Move |
| Left thumb, push up | Jump — hold it up to jump higher and keep jumping |
| Left thumb, pull down | Drop through a plank |
| Right thumb, drag | Aim — it fires while you hold |
| **Blink** button | Blink dash (while you have charges) |
| Pause button, top corner | Pause |

The game fills the screen and draws the cave larger than on a computer, so it
shows a little less of the cave above and below you. **All games** moves into
the title, pause and end-of-run menus.

Each stick appears wherever that thumb lands, so there is no exact spot to hit.
The tutorial's signs switch to describing these controls too. Active powerups
sit in the top-left corner of the cave; the relics you hold are listed in the
pause menu.

1. **Follow the moss.** Glow-moss lines the main route and lights up as you come near, so the way deeper is always the lit one. Side pockets off the tunnel hold crystals and tougher nests.
2. **Stay alive.** Spikes and lava hurt badly but don't kill outright; only a bottomless pit does. Life sparks drift out of some kills and float toward you. Each beacon heals you to full once — there are no respawn points.
3. **Walk through the doorway** at the end of a depth, then pick one of three relics. Relics last for the rest of the run.
4. **Break the Warden.** Depth 5 ends in its hollow, and the doorway out stays barred until it falls.

Dying ends the run. The next one starts again at Depth 1 with fresh rolls and no relics.

## Difficulty

Pick one on the title screen (or after a run) before you begin. It is
remembered, and best times are kept separately for each.

| Difficulty | Starting HP | Damage you take | Enemy health |
|---|---|---|---|
| Noob | 200 | 40% | 60% |
| Easy | 140 | 70% | 80% |
| Medium | 100 | 100% | 100% |
| Hard | 100 | 135% | 125% |
| Expert | 75 | 170% | 150% |

"Damage you take" covers everything — enemies, acid, spikes and lava. Enemy
health includes the Warden. The tutorial always plays on Medium.

## Enemies

| Enemy | Does |
|---|---|
| Crawler | Patrols ledges and turns at edges |
| Bat | Hangs until it sees you, then swoops |
| Spitter | Clings to rock and lobs arcing acid |
| Brute | Tanky. Charges when you are level with it |
| Grub nest | Keeps spawning crawlers until destroyed |
| Warden | Three-phase boss: orb fans, then a summoned swarm, then slams |

## Powerups

Crystals sit in the levels and occasionally drop from kills. *Permanent* means for the rest of the run.

Picking up a crystal you already have stacks it: another Splitter adds a shot
(three, then four, then five), another Ricochet adds a bounce, another Blink adds
two dashes, another Aegis blocks two more hits, and a timed one adds its time to
what is left. Splitter and Ricochet stop at three pickups; one past that heals
you instead.

| Crystal | Effect |
|---|---|
| Splitter | Permanent — shots fork into three |
| Ricochet | Permanent — shots bounce off rock twice |
| Overclock | 20 s — fire rate doubled |
| Featherfall | 45 s — double jump, and hold jump to glide |
| Aegis | Absorbs the next two hits |
| Blink | Three dashes through enemies on <kbd>Shift</kbd> |
| Flare | 10 s — a huge light radius that shows side pockets |

Splitter and Ricochet are rarer: at most one fixed spot per depth, plus a small drop chance.

## Relics

Thick Hide (+25 max HP), Knapped Flint (+30% damage), Long Wick (+35% light), Ember Heart (sparks heal more), Slow Candle (timed powerups last longer), Prospector's Eye (kills may drop crystals), Quick Hands (+20% fire rate) and Deep Lungs (heal on reaching each depth). Taking the same relic again stacks it, up to three copies; the pick screen shows how many you already hold, and a relic you have three of is no longer offered.

## What rerolls

The depth maps in `levels.js` carry variant markers, rolled from the run's seed when it starts:

- **`L`** — a rock that turns to lava about 8% of the time. Only ever placed where it is not the sole foothold.
- **`J` / `P`** — a wall climbed by a jump pad *or* a staircase. Both reach the same ledge.
- **`?`** — an enemy slot that may be empty or one of the depth's allowed types.
- **`*`** — a crystal slot that may hold a random timed powerup, or nothing.

Every depth was checked with every variant at its worst — all `L` as lava, every wall both ways — so a run can always be finished. Add `?seed=1234` to the URL to replay a particular set of rolls.

## Sound

Most effects are short recordings in [`sounds/`](sounds/), with their volumes in
`CLIPS` in [`sound.js`](sound.js). To change one, replace its MP3 with another of
the same name. They come from the
[game-sound-effects](https://www.npmjs.com/package/game-sound-effects) collection,
which lists its sounds as CC0 (free to use, no credit needed). They are by
[Kenney](https://kenney.nl) and authors on [OpenGameArt](https://opengameart.org)
and [Freesound](https://freesound.org), trimmed and in places combined here.

The rest are generated in the browser by [`zzfx.js`](zzfx.js), a trimmed copy of
[ZzFX](https://github.com/KilledByAPixel/ZzFX) by Frank Force (MIT licence, kept
at the top of the file). Each is one row of numbers in `SOUNDS` in `sound.js`. To
hear or change one, paste it into the
[ZzFX designer](https://killedbyapixel.github.io/ZzFX/) as `zzfx(...[the numbers])`.

**Sound on**, on the title and pause screens, turns it off. The choice is saved in the browser. Browsers keep a
page silent until you press a key or tap, so there is no sound before your first
input.

## Files

- [`index.html`](index.html) — the canvas, HUD and overlays
- [`style.css`](style.css) — layout and the wet-stone theme
- [`levels.js`](levels.js) — the five depth maps as row strings, with a legend
- [`sound.js`](sound.js) — the sound effects
- [`sounds/`](sounds/) — the recorded clips
- [`zzfx.js`](zzfx.js) — the ZzFX retro sound generator
- [`game.js`](game.js) — input, physics, variant rolling, the run, enemies, powerups, lighting and rendering
