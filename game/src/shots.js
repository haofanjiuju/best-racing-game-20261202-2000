// The screenshot scenes behind ?shot=start|race|battle|finish. Each one plays the real rules
// forward from a fresh grid, the player car driven by the same autopilot the AI uses, so the
// frame is what a real race looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { autopilot } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const RACE_SECONDS = 42;
const BATTLE_LIMIT_SECONDS = 150;
const FINISH_LIMIT_SECONDS = 600;

/** Run the race forward until `stop` says so, the player steered by the autopilot. */
function runFor(world, random, limitSeconds, stop) {
  const steps = Math.floor(limitSeconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    world.step(STEP, autopilot(world.state.player, random));
    if (stop && stop(world.state)) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the best time
 * to show. Any unknown name is the title scene.
 */
export function stageShot(name, world, random) {
  world.reset();
  if (name === 'race') {
    runFor(world, random, RACE_SECONDS, (state) => state.player.lap >= 2);
    return { screen: SCREEN_PLAY, countdown: 0, best: 0 };
  }
  if (name === 'battle') {
    // Only after the pack has spread out: at the grid the cars start bumper to bumper.
    runFor(world, random, BATTLE_LIMIT_SECONDS, (state) => {
      if (state.raceTime < 8) return false;
      const player = state.player;
      for (const car of state.cars) {
        if (car.driver.human) continue;
        if (Math.hypot(car.x - player.x, car.y - player.y) < 70) return true;
      }
      return false;
    });
    return { screen: SCREEN_PLAY, countdown: 0, best: 0 };
  }
  if (name === 'finish') {
    runFor(world, random, FINISH_LIMIT_SECONDS, (state) => state.finished);
    return { screen: SCREEN_OVER, countdown: 0, best: Math.round(world.state.player.finishTime * 1000) };
  }
  // The title shot is the grid itself: four cars lined up behind the chequered line.
  return { screen: SCREEN_TITLE, countdown: 0, best: 0 };
}
