// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused
// and game over.
//
// ?seed=N fixes the enemy pattern. ?shot=start|play|fury|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './rng.js';
import { createWorld, EVENT_CLEAR, EVENT_EMBER, EVENT_HIT, EVENT_KILL, EVENT_OVER, EVENT_SHOOT, EVENT_WAVE } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

// Any uncaught error is recorded where a headless run can read it back.
window.__errors = [];
window.addEventListener('error', (event) => {
  window.__errors.push(String(event.message || event.error || 'unknown error'));
  const log = document.getElementById('errlog');
  if (log) log.textContent = window.__errors.join(' | ');
});

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
renderer.resize();
window.addEventListener('resize', renderer.resize);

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
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => renderer.toField(x, y));
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function setStatus(text) {
    status.textContent = text;
  }

  function startGame() {
    world.reset();
    screen = SCREEN_PLAY;
    audio.unlock();
    setStatus('Playing Lumen Keeper.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    audio.over();
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    setStatus(`Game over. Final score ${world.state.score}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_SHOOT) audio.shoot();
    if (events & EVENT_KILL) audio.kill(world.state.lastKillLit);
    if (events & EVENT_EMBER) audio.ember(world.state.combo);
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_WAVE) audio.wave();
    if (events & EVENT_CLEAR) audio.wave();
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    const actions = input.takeActions();
    const move = input.move();
    const aim = input.aim();

    if (screen === SCREEN_TITLE) {
      // Attract mode: the world drifts behind the title, harmless.
      accumulator += elapsed;
      while (accumulator >= STEP) {
        world.step(STEP, { moveX: 0, moveY: 0, aimX: 640, aimY: 360, firing: false }, true);
        accumulator -= STEP;
      }
      if (actions & ACTION_CONFIRM) startGame();
    } else if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        setStatus('Paused.');
      } else if (actions & ACTION_RESTART) {
        startGame();
      } else {
        accumulator += elapsed;
        while (accumulator >= STEP) {
          const events = world.step(STEP, { moveX: move.x, moveY: move.y, aimX: aim.x, aimY: aim.y, firing: input.firing() }, false);
          handleEvents(events);
          accumulator -= STEP;
          if (screen !== SCREEN_PLAY) break;
        }
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PLAY;
        setStatus('Playing Lumen Keeper.');
      } else if (actions & ACTION_RESTART) {
        startGame();
      }
    } else if (screen === SCREEN_OVER) {
      if (actions & (ACTION_CONFIRM | ACTION_RESTART)) startGame();
    }

    world.state.aimX = aim.x;
    world.state.aimY = aim.y;
    renderer.draw(world.state, screen, best);
  }

  setStatus('Lumen Keeper. Press Space or click to begin.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
