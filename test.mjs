// Play-test + screenshots for Sunset GP. Serves game/ locally, drives the real game through
// real keyboard events (steering decisions come from the game's own autopilot, read through
// window.__race), verifies laps increment and the finish line works, and captures the four
// staged screenshots as JPEGs under screenshots/.
//
// Usage: node test.mjs [shots|playtest|all]
import { chromium } from '/home/hatch/workspace/Bymark/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const mode = process.argv[2] ?? 'all';
const shots = JSON.parse((await import('node:fs')).readFileSync(join(here, 'shots.json'), 'utf8'));

const PORT = 8931;
const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: here, stdio: 'pipe' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1200);

let failures = 0;
const fail = (msg) => { failures += 1; console.error('FAIL:', msg); };

const browser = await chromium.launch({
  executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });

async function takeShots() {
  mkdirSync(join(here, 'screenshots'), { recursive: true });
  for (const shot of shots) {
    await page.goto(`http://127.0.0.1:${PORT}/${shot.query}`, { waitUntil: 'load' });
    try {
      await page.waitForFunction(() => window.__shotReady === true, { timeout: 30000 });
    } catch {
      fail(`shot ${shot.name}: __shotReady never fired`);
      continue;
    }
    await sleep(300);
    const buf = await page.screenshot({ type: 'jpeg', quality: 82 });
    const path = join(here, 'screenshots', shot.name);
    writeFileSync(path, buf);
    console.log(`shot ${shot.name}: ${(buf.length / 1024).toFixed(1)} KiB`);
    if (buf.length > 262144) fail(`shot ${shot.name} over 256 KiB`);
  }
}

async function playtest() {
  await page.goto(`http://127.0.0.1:${PORT}/?seed=7`, { waitUntil: 'load' });
  await sleep(500);
  const snap = () => page.evaluate(() => {
    const r = window.__race;
    return { screen: r.screen, lap: r.lap, position: r.position, speedKmh: r.speedKmh, raceTimeMs: r.raceTimeMs, finished: r.finished, results: r.results, auto: r.auto, player: r.player };
  });
  let s = await snap();
  if (s.screen !== 'title') fail(`expected title screen, got ${s.screen}`);
  // Start the race with a real key press.
  await page.keyboard.press('Space');
  await sleep(500);
  s = await snap();
  if (s.screen !== 'countdown') fail(`expected countdown after Space, got ${s.screen}`);
  // Wait for GO.
  for (let i = 0; i < 40 && s.screen === 'countdown'; i += 1) { await sleep(250); s = await snap(); }
  if (s.screen !== 'play') fail(`expected play after countdown, got ${s.screen}`);

  // Drive: hold throttle, steer with real keys from the autopilot's read-out, brake when told.
  const keys = { ArrowUp: false, ArrowLeft: false, ArrowRight: false, ArrowDown: false };
  const setKey = async (key, down) => {
    if (keys[key] === down) return;
    keys[key] = down;
    if (down) await page.keyboard.down(key);
    else await page.keyboard.up(key);
  };
  const t0 = Date.now();
  let maxLap = 1;
  let maxSpeed = 0;
  let sawOffTrack = false;
  let lastLog = 0;
  while (Date.now() - t0 < 240000) {
    s = await snap();
    maxLap = Math.max(maxLap, s.lap);
    maxSpeed = Math.max(maxSpeed, s.speedKmh);
    if (s.player.offTrack) sawOffTrack = true;
    if (s.finished || s.screen === 'over') break;
    if (Date.now() - lastLog > 10000) {
      lastLog = Date.now();
      console.log(`... ${((Date.now() - t0) / 1000).toFixed(0)}s lap ${s.lap} P${s.position} ${s.speedKmh} km/h prog ${Math.round(s.player.prog)}`);
    }
    await setKey('ArrowUp', s.auto.throttle);
    await setKey('ArrowDown', s.auto.brake);
    await setKey('ArrowLeft', s.auto.steer < -0.25);
    await setKey('ArrowRight', s.auto.steer > 0.25);
    await sleep(90);
  }
  for (const key of Object.keys(keys)) if (keys[key]) await page.keyboard.up(key);
  s = await snap();
  console.log(`playtest: ${((Date.now() - t0) / 1000).toFixed(1)}s, maxLap=${maxLap}, maxSpeed=${maxSpeed} km/h, finished=${s.finished}, screen=${s.screen}, sawOffTrack=${sawOffTrack}`);
  if (maxLap < 3) fail(`never reached lap 3 (maxLap=${maxLap})`);
  if (!s.finished) fail('race did not finish');
  if (s.screen !== 'over') fail(`expected results screen, got ${s.screen}`);
  if (!s.results || s.results.length !== 4) fail(`results table wrong: ${JSON.stringify(s.results)}`);
  else {
    const mine = s.results.find((r) => r.human);
    console.log(`results: P${mine.position} total=${mine.totalMs}ms bestLap=${mine.bestLapMs}ms`);
    if (mine.position < 1 || mine.position > 4) fail('bad player position');
    if (!mine.finished || mine.totalMs <= 0) fail('player result not marked finished');
    if (mine.bestLapMs <= 0) fail('no best lap recorded');
  }
  if (maxSpeed < 150) fail(`speed never got going (max ${maxSpeed} km/h)`);
  // A mid-race action screenshot from the live game, for the eye (kept out of screenshots/,
  // which is capped at 4 images for the dossier).
  await page.screenshot({ path: '/tmp/sunset-live.jpg', type: 'jpeg', quality: 82 }).catch(() => {});
}

if (mode === 'shots' || mode === 'all') await takeShots();
if (mode === 'playtest' || mode === 'all') await playtest();

await browser.close();
server.kill();
if (errors.length) { console.error('PAGE ERRORS:', errors); failures += 1; }
console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
