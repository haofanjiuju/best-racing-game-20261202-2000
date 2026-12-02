// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between five screens: title, countdown, race, paused and results.
//
// ?seed=N fixes the race. ?shot=start|race|battle|finish (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
//
// window.__race is a small read-only hook for play-testing: the live lap, speed, position and
// race state, so an automated test can drive the real game through real key events.
import { BEST_KEY, CAR, LAPS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, autopilot, EVENT_FINISH, EVENT_LAP } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;
/** Seconds of lights before the race starts. */
const COUNTDOWN_SECONDS = 3;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, createRandom(seed));
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.countdown, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let countdownLeft = COUNTDOWN_SECONDS;
  let countdownTimer = 0;
  let lastCountdownShown = COUNTDOWN_SECONDS + 1;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startCountdown() {
    world.reset();
    accumulator = 0;
    countdownLeft = COUNTDOWN_SECONDS;
    countdownTimer = 0;
    lastCountdownShown = COUNTDOWN_SECONDS + 1;
    screen = SCREEN_COUNTDOWN;
    announce('Get ready. 3, 2, 1, go.');
  }

  function startRace() {
    screen = SCREEN_PLAY;
    announce('Go! Lap 1 of 3.');
  }

  function endRace() {
    screen = SCREEN_OVER;
    const totalMs = Math.round(world.state.player.finishTime * 1000);
    if (totalMs > 0 && (best === 0 || totalMs < best)) {
      best = totalMs;
      saveBest(best);
    }
    announce(`Race complete. ${world.state.player.position === 1 ? 'You won!' : `You finished P${world.state.player.position}.`} Total ${renderer.formatMs(totalMs)}.`);
    sound.finish();
    sound.engineOff();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER)) {
      startCountdown();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      sound.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startCountdown();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        sound.engineOff();
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
    }
  }

  function step() {
    if (screen === SCREEN_COUNTDOWN) {
      countdownTimer += STEP;
      const shown = Math.max(0, COUNTDOWN_SECONDS - Math.floor(countdownTimer));
      if (shown !== lastCountdownShown) {
        lastCountdownShown = shown;
        sound.count(shown === 0);
      }
      if (countdownTimer >= COUNTDOWN_SECONDS) startRace();
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const playerInput = {
      steer: input.steer(),
      throttle: input.throttle(),
      brake: input.brake(),
    };
    const events = world.step(STEP, playerInput);
    sound.setEngine(Math.min(1, Math.abs(world.state.player.speed) / CAR.topSpeed));
    if (events & EVENT_LAP) {
      const player = world.state.player;
      if (!player.finished) {
        sound.lap();
        announce(player.lap > LAPS ? 'Final lap.' : `Lap ${player.lap} of ${LAPS}.`);
      }
    }
    if (events & EVENT_FINISH) endRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_PLAY)) {
      step();
      accumulator -= STEP;
    }
    if (screen !== SCREEN_COUNTDOWN && screen !== SCREEN_PLAY) accumulator = 0;
    const countdownShown = screen === SCREEN_COUNTDOWN
      ? Math.max(0, COUNTDOWN_SECONDS - Math.floor(countdownTimer))
      : 0;
    renderer.draw(world.state, screen, countdownShown, best);
  }

  // Leaving the tab pauses a running race rather than letting rivals drive off unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      sound.engineOff();
      announce('Paused.');
    }
  });

  // Read-only hook for automated play-testing through real key events.
  window.__race = {
    get screen() { return screen; },
    get lap() { return world.state.player.lap; },
    get position() { return world.state.player.position; },
    get speedKmh() { return Math.round(Math.abs(world.state.player.speed) * 0.5); },
    get raceTimeMs() { return Math.round(world.state.raceTime * 1000); },
    get finished() { return world.state.finished; },
    get results() { return world.state.results; },
    get player() {
      const p = world.state.player;
      return { x: p.x, y: p.y, angle: p.angle, speed: p.speed, lap: p.lap, offTrack: p.offTrack, prog: p.prog };
    },
    // What the game's own autopilot would do right now: the play-test reads this and presses
    // real keys, so input handling, physics and lap counting are all genuinely exercised.
    get auto() {
      return autopilot(world.state.player, () => 0.5);
    },
  };

  announce('Sunset GP. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
