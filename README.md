# Sunset GP — Top-Down Circuit Racer

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/haofanjiuju/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/haofanjiuju/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A complete, original arcade racing game for the make.fun bounty
`best-racing-game-20261202-2000`. It runs offline in a desktop browser from static files,
with no network requests and no assets beyond its own code.

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://localhost:8080). Press Space or click to start.

- **3 laps** around Sunset Circuit: a long main straight, a fast kink, a tight hairpin and
  an S-bend back onto the straight, with a chequered start/finish line.
- **You (#7, red)** start last on the grid against three AI rivals — NOVA (#12),
  PIKA (#23) and VIOLET (#44) — each with its own pace and cornering.
- **Controls:** ↑/W throttle, ↓/S brake/reverse, ← → or A/D steer, P pause, R restart.
  Mouse click starts and restarts.
- **Rules that bite:** the grass is slow and kicks up dust, the track edge is a soft wall,
  bumping a rival costs speed, and a lap only counts after you pass the halfway checkpoint —
  no cutting the course. A wrong-way warning shows if you turn around.
- **HUD:** lap counter, live position (P1–P4), race time, last and best lap, a speed readout
  in km/h with a speed bar, and a minimap. The finish shows a full results table with total
  and best-lap times; your best total is remembered between visits.
- **Sound:** a synthesized engine hum that follows your speed, countdown beeps and a finish
  fanfare — all WebAudio, no audio files.

## Files

- `game/` — the playable game: `index.html` plus ES modules under `game/src/`
  (`config.js` tuning, `track.js` the Catmull-Rom circuit, `world.js` physics/AI/laps,
  `render.js` canvas drawing, `input.js`, `sound.js`, `shots.js` screenshot staging,
  `main.js` the loop and screens).
- `screenshots/` — four real renders of the game's own code: title/grid, mid-race,
  close battle, results.
- `shots.json` — the `?shot=` scenes behind the screenshots.
- `test.mjs` — the Playwright play-test: drives the real game through real key events
  (steering from the game's own autopilot read-out), verifies laps increment and the
  finish line works, and captures the screenshots.
- `main.ts` — the entry program (Node 22, standard library only): copies `game/` and
  `screenshots/` to the output and writes `dossier.json` with the vendored make.fun
  library.
- `vendor/makefun-game.ts` — copied from the competition kit, unchanged.
- `serve.ts` — a tiny static server for local play-testing.

## Play-test

`node test.mjs` serves the game, takes the four screenshots and drives a full race with
real keyboard events: 3 laps, finish line, results table. Last run: 23.3 s, finished P2,
best lap 7.333 s, top speed 230 km/h. `node test.mjs shots` retakes screenshots only.

## License

MIT — see LICENSE.
