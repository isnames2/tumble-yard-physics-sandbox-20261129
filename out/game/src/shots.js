// The screenshot scenes behind ?shot=start|play|end. Each one builds a preset with the
// real tools, then plays the real physics forward a fixed number of steps, so the frame
// is what a short session really looks like and the same seed always gives the same
// frame. start: a yard full of built things, title over it. play: the wrecking ball
// mid-swing into the tower. end: the tower down, rubble and dust everywhere.
import { FIELD, STEP } from './config.js';
import { PRESET } from './world.js';
import { SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

function runSteps(world, seconds) {
  const count = Math.round(seconds / STEP);
  for (let i = 0; i < count; i += 1) world.step(STEP);
}

/** Find the wrecking ball: the biggest dark ball in the world. */
function findWreckingBall(world) {
  let best = null;
  for (const body of world.physics.bodies) {
    if (body.kind === 'ball' && body.r >= 30 && (best === null || body.r > best.r)) best = body;
  }
  return best;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and
 * return the screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    world.buildPreset(PRESET.WRECKING);
    const ball = findWreckingBall(world);
    if (ball) {
      ball.vx = 560;
      ball.vy = -40;
    }
    runSteps(world, 1.15);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'bridge') {
    world.buildPreset(PRESET.BRIDGE);
    world.buildPreset(PRESET.TOWER);
    runSteps(world, 2.0);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    world.buildPreset(PRESET.TOWER);
    world.buildPreset(PRESET.PYRAMID);
    runSteps(world, 1.6);
    // Blow the tower's base and let the rubble fly.
    world.bomb(640, FIELD.groundY - 60);
    runSteps(world, 1.5);
    return { screen: SCREEN_PLAY };
  }
  // start: a full yard, settling, title over it.
  world.buildPreset(PRESET.TOWER);
  world.buildPreset(PRESET.BRIDGE);
  world.buildPreset(PRESET.DOMINOES);
  runSteps(world, 2.2);
  return { screen: SCREEN_TITLE };
}

export { SCREEN_PAUSED };
