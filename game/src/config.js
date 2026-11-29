// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
// A DOM toolbar overlays the top 56 px; the ground strip starts at groundY.
export const FIELD = { width: 1280, height: 720, groundY: 664, toolbarH: 104 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;
/** Physics substeps per fixed step: two half-steps keep stacks and ropes stable. */
export const SUBSTEPS = 2;
/** Solver passes per substep. */
export const ITERATIONS = 12;

export const GRAVITY = 900; // px/s^2 at 1x
export const GRAVITY_MIN = 0.1;
export const GRAVITY_MAX = 2.5;

export const BODY = {
  boxDensity: 1.0,
  ballDensity: 1.0,
  plankDensity: 0.8,
  wheelDensity: 1.2,
  restitution: 0.15,
  ballRestitution: 0.55,
  friction: 0.6,
  maxBodies: 220,
  maxJoints: 240,
  maxParticles: 600,
};

export const TOOL = {
  BOX: 'box',
  BALL: 'ball',
  PLANK: 'plank',
  WHEEL: 'wheel',
  ROPE: 'rope',
  PIN: 'pin',
  BOMB: 'bomb',
  ERASE: 'erase',
  DRAG: 'drag',
};

export const PALETTE = {
  skyTop: '#1a2a4a',
  skyMid: '#2b4a6f',
  skyBottom: '#4a6a8a',
  hillFar: '#233246',
  hillNear: '#1d2a3d',
  ground: '#3a2f28',
  groundTop: '#5a4636',
  grid: 'rgba(255,255,255,0.045)',
  box: '#e8a33d',
  boxDark: '#b97a1e',
  ball: '#e5534b',
  plank: '#c98a4b',
  plankDark: '#9a6830',
  wheel: '#4fc3f7',
  wheelDark: '#2b8fc4',
  rope: '#d8cdb4',
  pin: '#f2c94c',
  bomb: '#22242c',
  text: '#eef1f5',
  muted: '#9aa5b5',
  panel: 'rgba(20,26,38,0.88)',
  panelBorder: 'rgba(255,255,255,0.14)',
  accent: '#f2c94c',
  danger: '#e5534b',
  good: '#6fce7c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best chaos score is kept between visits (this browser only). */
export const BEST_KEY = 'tumble-yard.best-chaos';
