// The game's rules and state, with no drawing and no browser in it: the four cars, arcade
// physics, the AI racing line, laps with a halfway checkpoint, positions and the race clock.
// step() advances one fixed step and returns what happened as bit flags, so the caller can
// react without the world knowing about screens or sound. Nothing here allocates after
// createWorld returns.
import { CAR, DRIVERS, LAPS, STEP, TRACK_HALF } from './config.js';
import {
  TRACK_COUNT,
  TRACK_LENGTH,
  curvatureAt,
  distanceAt,
  headingAt,
  nearestOnTrack,
  pointAt,
} from './track.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;

const SAMPLE_PX = TRACK_LENGTH / TRACK_COUNT;
const DUST_POOL = 120;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function angleDiff(target, current) {
  let d = target - current;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/**
 * The autopilot every AI driver — and the screenshot staging — uses: steer toward a point
 * ahead on the centreline and brake for corners. Returns { steer, throttle, brake }.
 */
export function autopilot(car, random) {
  const lookPx = 70 + Math.abs(car.speed) * 0.28;
  const lookSamples = Math.max(6, Math.round(lookPx / SAMPLE_PX));
  const target = pointAt(car.progress + lookSamples);
  const want = Math.atan2(target[1] - car.y, target[0] - car.x);
  const steer = clamp(angleDiff(want, car.angle) * 2.4, -1, 1);
  // Slow for the sharpest corner in the next stretch of track.
  let worst = 0;
  for (let k = 0; k < 46; k += 2) worst = Math.max(worst, Math.abs(curvatureAt(car.progress + k)));
  const targetSpeed = CAR.topSpeed * car.driver.skill * (1 - Math.min(0.62, worst * 11)) * (0.97 + random() * 0.06);
  return {
    steer,
    throttle: car.speed < targetSpeed,
    brake: car.speed > targetSpeed * 1.06,
  };
}

function makeCar(driver, slot) {
  return {
    driver,
    x: 0, y: 0, angle: 0, speed: 0,
    progress: 0, // nearest centreline sample
    prog: 0, // unwrapped distance travelled along the track, px
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    lastLapMs: 0,
    bestLapMs: 0,
    finishTime: 0,
    finished: false,
    passedHalf: false,
    offTrack: false,
    wrongWay: false,
    position: slot + 1,
    dustTimer: 0,
  };
}

export function createWorld(random) {
  const cars = DRIVERS.map((driver, i) => makeCar(driver, i));
  const dust = [];
  for (let i = 0; i < DUST_POOL; i += 1) dust.push({ active: false, x: 0, y: 0, life: 0, size: 0 });
  // Whether each pair of cars is touching this step (indexed i*4+j), so a bump only bites once.
  const touching = {};
  const state = {
    cars,
    dust,
    raceTime: 0,
    player: cars[0],
    finished: false,
    results: null,
  };

  function placeOnGrid() {
    // Rivals ahead, the player last — a race to win, not a parade.
    const order = [cars[1], cars[2], cars[3], cars[0]];
    for (let slot = 0; slot < order.length; slot += 1) {
      const car = order[slot];
      const sample = TRACK_COUNT - 14 - slot * 12;
      const [cx, cy] = pointAt(sample);
      const heading = headingAt(sample);
      const lateral = slot % 2 === 0 ? -24 : 24;
      const nx = -Math.sin(heading);
      const ny = Math.cos(heading);
      car.x = cx + nx * lateral;
      car.y = cy + ny * lateral;
      car.angle = heading;
      car.speed = 0;
      car.progress = sample;
      car.prog = distanceAt(sample) - TRACK_LENGTH; // behind the line: negative
      car.lap = 1;
      car.lapStart = 0;
      car.lapTimes = [];
      car.lastLapMs = 0;
      car.bestLapMs = 0;
      car.finishTime = 0;
      car.finished = false;
      car.passedHalf = false;
      car.offTrack = false;
      car.wrongWay = false;
      car.position = slot + 1;
    }
    for (const p of dust) p.active = false;
    state.raceTime = 0;
    state.finished = false;
    state.results = null;
  }

  function stepCar(car, input, dt) {
    const steer = input.steer;
    const speedFactor = clamp(car.speed / 200, -1, 1);
    const highSpeedCut = 1 - 0.22 * clamp(Math.abs(car.speed) / CAR.topSpeed, 0, 1);
    car.angle += steer * CAR.steerRate * speedFactor * highSpeedCut * dt;

    const top = car.offTrack ? CAR.grassTopSpeed : CAR.topSpeed;
    if (input.throttle && car.speed < top) car.speed += CAR.accel * (car.offTrack ? 0.55 : 1) * dt;
    if (input.brake) {
      if (car.speed > 0) car.speed -= CAR.brake * dt;
      else car.speed = Math.max(-CAR.reverseTop, car.speed - CAR.accel * 0.7 * dt);
    }
    if (!input.throttle && !input.brake) car.speed -= car.speed * 0.9 * dt;
    car.speed -= car.speed * (car.offTrack ? CAR.grassDrag : CAR.drag) * dt;
    car.speed = clamp(car.speed, -CAR.reverseTop, CAR.topSpeed);

    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;

    const near = nearestOnTrack(car.x, car.y, car.progress);
    car.offTrack = near.dist > TRACK_HALF - 8;
    // A soft wall far outside the track: push back and scrub speed instead of stopping dead.
    if (near.dist > TRACK_HALF + 55) {
      const k = (near.dist - (TRACK_HALF + 55)) / near.dist;
      car.x -= (car.x - near.x) * k;
      car.y -= (car.y - near.y) * k;
      car.speed *= 0.55;
    }
    // Unwrapped progress along the track. The nearest sample can jump several samples ahead
    // where the track bends sharply (the inside of a corner is closer to the samples ahead),
    // so clamp the step: at top speed the car advances ~3 samples a step, and anything more
    // is the search, not the car. The index catches up over the next steps.
    let delta = near.index - car.progress;
    if (delta > TRACK_COUNT / 2) delta -= TRACK_COUNT;
    if (delta < -TRACK_COUNT / 2) delta += TRACK_COUNT;
    delta = clamp(delta, -2, 4);
    car.progress = (car.progress + delta + TRACK_COUNT) % TRACK_COUNT;
    car.prog += delta * SAMPLE_PX;
    car.wrongWay = car.speed > 60 && delta < -0.5;

    // Dust kicked up on the grass.
    car.dustTimer -= dt;
    if (car.offTrack && Math.abs(car.speed) > 90 && car.dustTimer <= 0) {
      car.dustTimer = 0.05;
      for (const p of dust) {
        if (p.active) continue;
        p.active = true;
        p.x = car.x - Math.cos(car.angle) * 16 + (random() - 0.5) * 14;
        p.y = car.y - Math.sin(car.angle) * 16 + (random() - 0.5) * 14;
        p.life = 0.55;
        p.size = 5 + random() * 7;
        break;
      }
    }
  }

  function stepLaps(car, dt) {
    const lapStartDist = (car.lap - 1) * TRACK_LENGTH;
    const intoLap = car.prog - lapStartDist;
    if (intoLap > TRACK_LENGTH / 2) car.passedHalf = true;
    if (intoLap < TRACK_LENGTH * 0.08) car.passedHalf = false;
    if (car.passedHalf && intoLap >= TRACK_LENGTH) {
      const lapMs = Math.round((state.raceTime - car.lapStart) * 1000);
      car.lapTimes.push(lapMs);
      car.lastLapMs = lapMs;
      if (car.bestLapMs === 0 || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lap += 1;
      car.lapStart = state.raceTime;
      if (car.lap > LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = state.raceTime;
        if (car.driver.human) return EVENT_FINISH;
      }
      return EVENT_LAP;
    }
    return 0;
  }

  function collide() {
    // Contact slows a car once, when the touch starts — not every step while the cars rub,
    // or a bunched pack grinds to a halt. Positions still separate every step.
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const key = i * 4 + j;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = 30;
        if (dist >= min || dist === 0) {
          touching[key] = false;
          continue;
        }
        const push = (min - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        if (!touching[key]) {
          a.speed *= 0.9;
          b.speed *= 0.9;
        }
        touching[key] = true;
      }
    }
  }

  function updatePositions() {
    const order = [...cars].sort((a, b) => {
      const sa = a.finished ? 1e9 - a.finishTime : a.prog;
      const sb = b.finished ? 1e9 - b.finishTime : b.prog;
      return sb - sa;
    });
    order.forEach((car, i) => {
      car.position = i + 1;
    });
    return order;
  }

  function reset() {
    placeOnGrid();
  }

  /**
   * One fixed step. `playerInput` is { steer, throttle, brake } for the human car; the AI
   * drives itself. Returns EVENT_* flags.
   */
  function step(dt, playerInput) {
    let events = 0;
    state.raceTime += dt;
    for (const car of cars) {
      const input = car.driver.human ? playerInput : autopilot(car, random);
      stepCar(car, input, dt);
      events |= stepLaps(car, dt);
    }
    collide();
    updatePositions();
    for (const p of dust) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) p.active = false;
    }
    if (state.player.finished && !state.finished) {
      state.finished = true;
      state.results = updatePositions().map((car) => ({
        name: car.driver.name,
        number: car.driver.number,
        color: car.driver.color,
        human: car.driver.human,
        position: car.position,
        finished: car.finished,
        totalMs: car.finished ? Math.round(car.finishTime * 1000) : 0,
        bestLapMs: car.bestLapMs,
        prog: car.prog,
      }));
      events |= EVENT_FINISH;
    }
    return events;
  }

  reset();
  return { state, reset, step };
}

// Re-exported for tests and screenshots.
export { STEP };
