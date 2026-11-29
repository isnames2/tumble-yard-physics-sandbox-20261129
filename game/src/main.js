// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between three screens: title, play and paused. The DOM toolbar
// in index.html calls the same world methods as the keyboard, so both stay in sync.
//
// ?seed=N fixes the random pattern. ?shot=start|play|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for
// a screenshot.
import { BEST_KEY, FIELD, STEP, TOOL } from './config.js';
import { createRandom } from './random.js';
import { createWorld, PRESET } from './world.js';
import { ACTION_CLEAR, ACTION_PAUSE, ACTION_SOUND, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

const TOOL_BUTTONS = [
  ['tool-drag', TOOL.DRAG],
  ['tool-box', TOOL.BOX],
  ['tool-ball', TOOL.BALL],
  ['tool-plank', TOOL.PLANK],
  ['tool-wheel', TOOL.WHEEL],
  ['tool-rope', TOOL.ROPE],
  ['tool-pin', TOOL.PIN],
  ['tool-bomb', TOOL.BOMB],
  ['tool-erase', TOOL.ERASE],
];
const PRESET_BUTTONS = [
  ['preset-tower', PRESET.TOWER],
  ['preset-bridge', PRESET.BRIDGE],
  ['preset-dominoes', PRESET.DOMINOES],
  ['preset-catapult', PRESET.CATAPULT],
  ['preset-wrecking', PRESET.WRECKING],
  ['preset-pyramid', PRESET.PYRAMID],
];

function markToolButtons() {
  for (const [id, tool] of TOOL_BUTTONS) {
    const button = document.getElementById(id);
    if (button) button.classList.toggle('active', world.tool === tool);
  }
}

function wireToolbar() {
  for (const [id, tool] of TOOL_BUTTONS) {
    const button = document.getElementById(id);
    if (!button) continue;
    button.addEventListener('click', () => {
      audio.unlock();
      world.setTool(tool);
      markToolButtons();
      announce(`Tool: ${button.textContent.trim()}.`);
    });
  }
  for (const [id, preset] of PRESET_BUTTONS) {
    const button = document.getElementById(id);
    if (!button) continue;
    button.addEventListener('click', () => {
      audio.unlock();
      world.buildPreset(preset);
      audio.chime();
      announce(`${button.textContent.trim()} built.`);
    });
  }
  const pauseButton = document.getElementById('btn-pause');
  if (pauseButton) {
    pauseButton.addEventListener('click', () => {
      audio.unlock();
      togglePause();
    });
  }
  const clearButton = document.getElementById('btn-clear');
  if (clearButton) {
    clearButton.addEventListener('click', () => {
      audio.unlock();
      world.clearAll();
      announce('Yard cleared.');
    });
  }
  const soundButton = document.getElementById('btn-sound');
  if (soundButton) {
    soundButton.addEventListener('click', () => {
      world.soundOn = !world.soundOn;
      soundButton.textContent = world.soundOn ? 'Sound: on' : 'Sound: off';
      if (world.soundOn) audio.unlock();
    });
  }
  const gravity = document.getElementById('gravity');
  const gravityLabel = document.getElementById('gravity-label');
  if (gravity) {
    gravity.addEventListener('input', () => {
      world.physics.gravityScale = Number(gravity.value);
      if (gravityLabel) gravityLabel.textContent = `${Number(gravity.value).toFixed(1)}x`;
    });
  }
  const wind = document.getElementById('wind');
  const windLabel = document.getElementById('wind-label');
  if (wind) {
    wind.addEventListener('input', () => {
      world.physics.wind = Number(wind.value);
      if (windLabel) windLabel.textContent = `${Number(wind.value)}`;
    });
  }
  markToolButtons();
}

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

let screen = SCREEN_TITLE;
let best = readBest();
let pausedFromTitle = false;

function announce(message) {
  status.textContent = message;
}

function togglePause() {
  if (screen === SCREEN_PLAY) {
    screen = SCREEN_PAUSED;
    world.paused = true;
    announce('Paused.');
  } else if (screen === SCREEN_PAUSED) {
    screen = SCREEN_PLAY;
    world.paused = false;
    announce('Playing.');
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, world.stats());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, world);
  wireToolbar();
  let accumulator = 0;
  let last = performance.now();
  const prevSpeed = new Map();

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_PAUSE) togglePause();
    if (actions & ACTION_CLEAR) {
      world.clearAll();
      announce('Yard cleared.');
    }
    if (actions & ACTION_SOUND) {
      world.soundOn = !world.soundOn;
      const button = document.getElementById('btn-sound');
      if (button) button.textContent = world.soundOn ? 'Sound: on' : 'Sound: off';
    }
  }

  // A hard landing makes a thud: a body's speed fell sharply in one step.
  function listenForImpacts() {
    if (!world.soundOn) return;
    for (const body of world.physics.bodies) {
      if (body.static || body.removed) continue;
      const speed = Math.hypot(body.vx, body.vy);
      const prev = prevSpeed.get(body.id) ?? speed;
      if (prev > 220 && speed < prev - 170) {
        audio.thud(Math.min(1, prev / 700));
      }
      prevSpeed.set(body.id, speed);
    }
    if (prevSpeed.size > 400) prevSpeed.clear();
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP);
      return;
    }
    world.step(STEP);
    listenForImpacts();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, world.stats());
    const chaos = world.stats().chaos;
    if (chaos > best) {
      best = chaos;
      saveBest(best);
    }
  }

  // Clicking anywhere on the title screen starts play.
  canvas.addEventListener('pointerdown', () => {
    if (screen === SCREEN_TITLE) {
      screen = SCREEN_PLAY;
      audio.unlock();
      announce('Playing. Pick a tool or a preset and build something.');
    }
  });

  // Leaving the tab pauses a running game rather than letting things fall unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) togglePause();
  });

  // The title screen's backdrop: a tower already standing, so the first frame is alive.
  world.buildPreset(PRESET.TOWER);
  world.buildPreset(PRESET.DOMINOES);
  announce('Tumble Yard. Click to start, then build with the toolbar.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
