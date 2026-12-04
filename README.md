[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/faaatopoa-byte/makefun-space-game/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/faaatopoa-byte/makefun-space-game/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

# Farlight Survey

A space exploration game about a small survey ship in a sector nobody has charted. You scan planets, load samples, and try to get home before your fuel or oxygen runs out.

The sector holds ten planets. The near ones pay two or three samples. The far ones pay six or seven, and getting there and back takes most of a tank. Two planets sit inside nebulae, where your sensors only pick them up at close range, so they stay off your chart until you blunder near them. Scanning a planet can also reveal a fuel cache nearby, and that one find often decides whether the long run home is brave or foolish.

Your ship drifts. Thrust pushes it, momentum carries it, and stopping means thrusting against your own motion. Asteroid fields drag on the hull and slow you down, and a hard hit costs hull plating. Click any planet to set a course: the chart draws the route and estimates the fuel it will burn, so the route choice is yours to make with the numbers in front of you.

Every scan writes a line in the discovery log and adds samples to the hold. Dock at Homeport to end the survey. Your score counts samples, planets scanned, and whatever fuel and hull you bring back. Run the tanks dry, lose your oxygen, or break the hull, and the ship drifts silent with whatever it found still aboard.

Sounds are synthesized with WebAudio: a low thrust hum, a rising scan sweep, a two-note chime when a discovery lands, a dull thud on rock contact, and a short jingle when you dock. There are no audio files, no images, and no libraries. The whole game is canvas drawing and arithmetic.

## Controls

- W A S D or arrow keys: thrust
- Shift: boost, burns fuel fast
- E or Space: hold to scan a planet, hold to dock at Homeport
- Mouse: click a planet, cache, or Homeport to set a course
- P or Esc: pause

## Run it

Open `game/index.html` in a desktop browser, or serve the folder:

```
node serve.ts
```

then visit http://localhost:8080. Everything runs offline from the files in `game/`.

## Layout

- `game/src/config.js` tuning numbers, layout measures, and colour tokens
- `game/src/sector.js` the sector chart: planets, caches, asteroid fields, nebulae
- `game/src/ship.js` thrust and drift physics, engine trail, rock collisions
- `game/src/mission.js` resources, scanning, caches, docking, failure, score
- `game/src/input.js` keyboard and mouse input
- `game/src/audio.js` synthesized thrust, scan, discovery, and dock sounds
- `game/src/render.js` the sector view, HUD, discovery log, minimap, and screens
- `game/src/shots.js` the deterministic scenes behind the screenshots
- `game/src/main.js` boot, the loop, course picking, and screen changes
- `main.ts` hands the game in: copies `game/` and `screenshots/` out and writes the dossier

Built for the make.fun space exploration game bounty. MIT licensed.
