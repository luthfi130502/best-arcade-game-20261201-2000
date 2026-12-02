// LUMEN KEEPER — tuning and palette. One fixed logical playfield (1280x720); the
// renderer scales it to the window, so no rule below depends on screen size.
// Original game, written fresh in this session: defend the last lighthouse
// crystal in a void sea. A rotating beacon beam from the centre crystal slows
// anything it catches; a slowed ("lit") enemy is worth double when shot down.
export const FIELD = { width: 1280, height: 720 };

/** Fixed simulation step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 16,
  speed: 340,
  fireInterval: 0.16,
  bulletSpeed: 720,
  invulnerable: 2.0,
  magnetRadius: 90,
};

export const LIVES = 3;

/** Enemies: mote (slow drifter), shard (fast zig-zag), wraith (tough, sine), moth (elite). */
export const ENEMY = {
  mote:   { radius: 15, speed: 70,  hp: 1, score: 10,  embers: 1, color: '#b388ff' },
  shard:  { radius: 12, speed: 165, hp: 1, score: 20,  embers: 1, color: '#ff5d8f' },
  wraith: { radius: 22, speed: 95,  hp: 3, score: 40,  embers: 2, color: '#7ef0d4' },
  moth:   { radius: 34, speed: 60,  hp: 7, score: 150, embers: 5, color: '#ffb347' },
};

export const EMBER = { radius: 7, value: 25, life: 9, drift: 26 };

/** Wave N fields 7 + 3N enemies; every 3rd wave adds one Dread Moth elite. */
export const WAVE = { base: 7, perWave: 3, spawnInterval: 0.85, clearBonus: 100 };

/** The beacon beam: half-angle of the cone, sweep speed, slow factor for lit enemies. */
export const BEAM = { halfAngle: 0.16, sweep: 0.55, slow: 0.45, litScoreMult: 2 };

export const POOL = { enemies: 48, bullets: 64, particles: 256, embers: 64, popups: 24 };

export const PALETTE = {
  backdrop: '#070a1a',
  nebulaA: '#1b1150',
  nebulaB: '#0d2b4d',
  star: '#cdd8ff',
  crystal: '#8ff7ff',
  crystalCore: '#eafcff',
  player: '#ffe066',
  playerRing: '#fff3b0',
  bullet: '#fff6a5',
  ember: '#ffb347',
  beam: '#9be8ff',
  text: '#f2f5ff',
  muted: '#93a0c4',
  danger: '#ff5d5d',
  panel: '#101736',
  panelEdge: '#2c3a6e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Best score between visits (this browser only). */
export const BEST_KEY = 'lumen-keeper.best';
