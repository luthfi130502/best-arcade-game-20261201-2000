// The screenshot scenes behind ?shot=start|play|fury|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a
// simple autopilot, so the frame is what a real game looks like and the same
// seed always gives the same frame. The play pilot aims at the nearest foe and
// fires while keeping its distance; the fury pilot does the same deeper into
// wave 4; the end pilot never fires and drifts into the swarm, so its lanterns
// run out as a hurried player's would.
import { FIELD, PLAYER, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 9;
const PLAY_SECONDS = 13;
const FURY_SECONDS = 14;
const END_LIMIT_SECONDS = 300;
const END_WARMUP_SECONDS = 18;

/** Steer toward `target` while backing away from any foe closer than 130 px. */
function autopilot(state, firing) {
  const player = state.player;
  let foe = null;
  let foeDist = Infinity;
  for (const e of state.enemies) {
    if (!e.active || e.spawnIn > 0) continue;
    const d = Math.hypot(e.x - player.x, e.y - player.y);
    if (d < foeDist) {
      foeDist = d;
      foe = e;
    }
  }
  let ember = null;
  let emberDist = Infinity;
  for (const m of state.embers) {
    if (!m.active) continue;
    const d = Math.hypot(m.x - player.x, m.y - player.y);
    if (d < emberDist) {
      emberDist = d;
      ember = m;
    }
  }
  let moveX = 0;
  let moveY = 0;
  if (foe !== null && foeDist < 130) {
    moveX = (player.x - foe.x) / foeDist;
    moveY = (player.y - foe.y) / foeDist;
  } else if (ember !== null && emberDist > 30) {
    moveX = (ember.x - player.x) / emberDist;
    moveY = (ember.y - player.y) / emberDist;
  } else if (foe !== null) {
    // Hold a firing lane: sidestep slowly around the foe.
    moveX = -(foe.y - player.y) / foeDist * 0.4;
    moveY = (foe.x - player.x) / foeDist * 0.4;
  }
  const aim = foe !== null ? { x: foe.x, y: foe.y } : { x: FIELD.width / 2, y: FIELD.height / 2 };
  return { moveX, moveY, aimX: aim.x, aimY: aim.y, firing: firing && foe !== null };
}

/** The end pilot: no fire, a slow drift toward the middle — the swarm catches it. */
function doomedPilot(state) {
  const player = state.player;
  const dx = FIELD.width / 2 - player.x;
  const dy = FIELD.height / 2 - player.y;
  const d = Math.hypot(dx, dy) || 1;
  return { moveX: dx / d * 0.3, moveY: dy / d * 0.3, aimX: FIELD.width / 2, aimY: FIELD.height / 2, firing: false };
}

function runSteps(world, seconds, pilot) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const input = pilot(world.state);
    if (world.step(STEP, input, false) & EVENT_OVER) return true;
  }
  return world.state.lives === 0;
}

function skipToWave(world, wave) {
  // Fast-forward: clear the current wave instantly by killing what spawned.
  while (world.state.wave < wave) {
    for (const e of world.state.enemies) {
      if (e.active) {
        e.hp = 0;
        // Reuse the world's own kill path through a zero-damage step is awkward;
        // instead retire the foe directly and count it as cleared below.
        e.active = false;
        world.state.kills += 1;
      }
    }
    world.state.spawnQueue = 0;
    world.state.spawnedThisWave = Math.max(world.state.spawnedThisWave, 1);
    world.step(STEP, { moveX: 0, moveY: 0, aimX: FIELD.width / 2, aimY: FIELD.height / 2, firing: false }, false);
  }
}

/**
 * Set `world` to the named scene (start, play, fury or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'fury' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) {
      world.step(STEP, { moveX: 0, moveY: 0, aimX: FIELD.width / 2, aimY: FIELD.height / 2, firing: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'fury') {
    // Wave 6 is a Dread Moth wave; 14 s in, the moth is up and the swarm is thick.
    skipToWave(world, 6);
    runSteps(world, FURY_SECONDS, (s) => autopilot(s, true));
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'end') {
    // Play well first, so the final score is a real one, then stop fighting
    // and let the swarm take the keeper; a few harmless steps soften the
    // red hit-flash so the panel reads cleanly.
    runSteps(world, END_WARMUP_SECONDS, (s) => autopilot(s, true));
    runSteps(world, END_LIMIT_SECONDS, doomedPilot);
    for (let i = 0; i < 12; i += 1) {
      world.step(STEP, { moveX: 0, moveY: 0, aimX: FIELD.width / 2, aimY: FIELD.height / 2, firing: false }, true);
    }
    return { screen: world.state.lives === 0 ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  runSteps(world, PLAY_SECONDS, (s) => autopilot(s, true));
  return { screen: SCREEN_PLAY, best: world.state.score };
}
