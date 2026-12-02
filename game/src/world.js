// The game's rules and state, with no drawing and no browser in it: the keeper,
// the beacon beam, the enemies, bullets, embers, particles and floating scores,
// waves, score, combo, lives. step() advances one fixed step and returns what
// happened as bit flags, so the caller can react (sound, shake) without the
// world knowing about screens. Pools are allocated once, at boot; nothing here
// allocates after createWorld returns.
import { BEAM, EMBER, ENEMY, FIELD, LIVES, PLAYER, POOL, WAVE } from './config.js';
import { edgePoint, randomAngle } from './rng.js';

export const EVENT_SHOOT = 1;
export const EVENT_KILL = 2;
export const EVENT_EMBER = 4;
export const EVENT_HIT = 8;
export const EVENT_OVER = 16;
export const EVENT_WAVE = 32;
export const EVENT_CLEAR = 64;

const TAU = Math.PI * 2;
const CENTRE = { x: FIELD.width / 2, y: FIELD.height / 2 };

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Smallest signed turn from `from` toward `to`, in radians. */
function angleDelta(from, to) {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

function angleTo(a, b) {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export function createWorld(random) {
  const player = {
    x: CENTRE.x, y: CENTRE.y + 150, angle: -Math.PI / 2,
    fireTimer: 0, invulnerable: 0, thrust: 0,
  };
  const enemies = [];
  const bullets = [];
  const particles = [];
  const embers = [];
  const popups = [];
  for (let i = 0; i < POOL.enemies; i += 1) enemies.push({ active: false, kind: 'mote', x: 0, y: 0, vx: 0, vy: 0, hp: 1, maxHp: 1, radius: 10, speed: 0, score: 0, embers: 0, phase: 0, lit: false, spawnIn: 0 });
  for (let i = 0; i < POOL.bullets; i += 1) bullets.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  for (let i = 0; i < POOL.particles; i += 1) particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#fff' });
  for (let i = 0; i < POOL.embers; i += 1) embers.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  for (let i = 0; i < POOL.popups; i += 1) popups.push({ active: false, x: 0, y: 0, life: 0, text: '' });

  const state = {
    player, enemies, bullets, particles, embers, popups,
    score: 0, best: 0, lives: LIVES, wave: 1,
    combo: 0, comboTimer: 0, emberCount: 0,
    beamAngle: -Math.PI / 2, beamSweep: BEAM.sweep,
    spawnQueue: 0, spawnTimer: 0, spawnedThisWave: 0, waveTotal: 0,
    waveBanner: 0, waveBannerText: '',
    shake: 0, flash: 0, elapsed: 0, kills: 0,
  };

  function free(pool) {
    for (let i = 0; i < pool.length; i += 1) if (!pool[i].active) return pool[i];
    return null;
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const p = free(particles);
      if (p === null) return;
      const a = randomAngle(random);
      const v = speed * (0.3 + random() * 0.7);
      p.active = true;
      p.x = x; p.y = y;
      p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v;
      p.maxLife = 0.4 + random() * 0.5;
      p.life = p.maxLife;
      p.size = 2 + random() * 3;
      p.color = color;
    }
  }

  function popup(x, y, text) {
    const p = free(popups);
    if (p === null) return;
    p.active = true;
    p.x = x; p.y = y;
    p.life = 1.0;
    p.text = text;
  }

  function waveSize(n) {
    return WAVE.base + WAVE.perWave * n;
  }

  function startWave(n) {
    state.wave = n;
    state.waveTotal = waveSize(n);
    state.spawnedThisWave = 0;
    state.spawnQueue = state.waveTotal;
    state.spawnTimer = 0.4;
    state.waveBanner = 2.2;
    state.waveBannerText = n % 3 === 0 ? `WAVE ${n} — THE DREAD MOTH STIRS` : `WAVE ${n}`;
  }

  function pickKind() {
    const roll = random();
    const wave = state.wave;
    if (wave >= 3 && state.spawnedThisWave === Math.floor(state.waveTotal / 2) && !state.mothSpawned) {
      state.mothSpawned = true;
      return 'moth';
    }
    if (wave >= 4 && roll < 0.18) return 'wraith';
    if (wave >= 2 && roll < 0.45) return 'shard';
    return 'mote';
  }

  function spawnEnemy() {
    const e = free(enemies);
    if (e === null) return;
    const kind = pickKind();
    const def = ENEMY[kind];
    const at = edgePoint(random, FIELD.width, FIELD.height, 30);
    e.active = true;
    e.kind = kind;
    e.x = at.x; e.y = at.y;
    e.vx = 0; e.vy = 0;
    e.hp = def.hp; e.maxHp = def.hp;
    e.radius = def.radius;
    e.speed = def.speed * (1 + (state.wave - 1) * 0.06) * (0.85 + random() * 0.3);
    e.score = def.score;
    e.embers = def.embers;
    e.phase = random() * TAU;
    e.lit = false;
    e.spawnIn = 0.35;
    state.spawnedThisWave += 1;
  }

  function dropEmbers(x, y, count) {
    for (let i = 0; i < count; i += 1) {
      const m = free(embers);
      if (m === null) return;
      const a = randomAngle(random);
      m.active = true;
      m.x = x; m.y = y;
      m.vx = Math.cos(a) * 60; m.vy = Math.sin(a) * 60;
      m.life = EMBER.life;
    }
  }

  function killEnemy(e, byBullet) {
    e.active = false;
    const def = ENEMY[e.kind];
    const mult = state.combo >= 10 ? 5 : state.combo >= 6 ? 4 : state.combo >= 3 ? 3 : state.combo >= 1 ? 2 : 1;
    const gained = e.score * (e.lit ? BEAM.litScoreMult : 1) * mult;
    state.score += gained;
    state.kills += 1;
    state.combo += 1;
    state.comboTimer = 4;
    burst(e.x, e.y, def.color, e.kind === 'moth' ? 26 : 12, e.kind === 'moth' ? 260 : 170);
    popup(e.x, e.y - 10, `+${gained}${e.lit ? ' LIT x2' : ''}`);
    dropEmbers(e.x, e.y, e.embers);
    if (byBullet) state.lastKillLit = e.lit;
  }

  function reset() {
    player.x = CENTRE.x;
    player.y = CENTRE.y + 150;
    player.angle = -Math.PI / 2;
    player.fireTimer = 0;
    player.invulnerable = 0;
    player.thrust = 0;
    for (const e of enemies) e.active = false;
    for (const b of bullets) b.active = false;
    for (const p of particles) p.active = false;
    for (const m of embers) m.active = false;
    for (const p of popups) p.active = false;
    state.score = 0;
    state.lives = LIVES;
    state.wave = 1;
    state.combo = 0;
    state.comboTimer = 0;
    state.emberCount = 0;
    state.beamAngle = -Math.PI / 2;
    state.spawnQueue = 0;
    state.spawnTimer = 0;
    state.spawnedThisWave = 0;
    state.waveTotal = 0;
    state.waveBanner = 0;
    state.waveBannerText = '';
    state.shake = 0;
    state.flash = 0;
    state.elapsed = 0;
    state.kills = 0;
    state.mothSpawned = false;
    state.lastKillLit = false;
    startWave(1);
  }

  /**
   * One fixed step. `input` is { moveX, moveY, aimX, aimY, firing }.
   * With `harmless` set (the title screen's backdrop) enemies drift and the beam
   * sweeps, but nothing can touch the player and nothing scores.
   */
  function step(dt, input, harmless) {
    let events = 0;
    state.elapsed += dt;
    state.beamAngle = (state.beamAngle + state.beamSweep * dt) % TAU;
    if (state.waveBanner > 0) state.waveBanner = Math.max(0, state.waveBanner - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.2);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.5);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);

    // Steering: normalise diagonals so they are no faster than straight lines.
    const len = Math.hypot(input.moveX, input.moveY);
    const mx = len > 0 ? input.moveX / len : 0;
    const my = len > 0 ? input.moveY / len : 0;
    player.thrust = len > 0 ? 1 : Math.max(0, player.thrust - dt * 6);
    player.x = Math.min(FIELD.width - PLAYER.radius, Math.max(PLAYER.radius, player.x + mx * PLAYER.speed * dt));
    player.y = Math.min(FIELD.height - PLAYER.radius, Math.max(PLAYER.radius, player.y + my * PLAYER.speed * dt));
    player.angle = angleTo(player, { x: input.aimX, y: input.aimY });

    // Firing: a short stream of light bolts toward the aim point.
    player.fireTimer -= dt;
    if (input.firing && player.fireTimer <= 0 && !harmless) {
      const b = free(bullets);
      if (b !== null) {
        const a = player.angle;
        b.active = true;
        b.x = player.x + Math.cos(a) * (PLAYER.radius + 6);
        b.y = player.y + Math.sin(a) * (PLAYER.radius + 6);
        b.vx = Math.cos(a) * PLAYER.bulletSpeed;
        b.vy = Math.sin(a) * PLAYER.bulletSpeed;
        b.life = 1.1;
        player.fireTimer = PLAYER.fireInterval;
        events |= EVENT_SHOOT;
      }
    }

    // Spawning, one at a time from the queue. Later waves spawn faster, so the
    // swarm thickens as the keeper survives.
    if (state.spawnQueue > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        spawnEnemy();
        state.spawnQueue -= 1;
        const interval = Math.max(0.35, WAVE.spawnInterval * 0.92 ** (state.wave - 1));
        state.spawnTimer = interval * (0.7 + random() * 0.6);
      }
    }
    if (harmless && state.spawnQueue === 0) state.spawnQueue = 6;

    // Enemies: drift in, slowed while the beam catches them.
    let alive = 0;
    for (const e of enemies) {
      if (!e.active) continue;
      alive += 1;
      if (e.spawnIn > 0) {
        e.spawnIn -= dt;
        continue;
      }
      const toPlayer = angleTo(e, player);
      const toCentre = angleTo(e, CENTRE);
      // The beam lights anything inside its cone from the centre crystal.
      const beamHit = Math.abs(angleDelta(state.beamAngle, angleTo(CENTRE, e))) < BEAM.halfAngle
        && distance(CENTRE, e) > 60;
      e.lit = beamHit;
      const slow = beamHit ? BEAM.slow : 1;
      // Behind the title screen the swarm orbits the crystal instead of hunting.
      let steer = toPlayer;
      if (harmless) {
        const orbitA = state.elapsed * 0.35 + e.phase;
        steer = angleTo(e, { x: CENTRE.x + Math.cos(orbitA) * 190, y: CENTRE.y + Math.sin(orbitA) * 150 });
      }
      let speed = e.speed * slow;
      if (e.kind === 'shard') {
        steer = toPlayer + Math.sin(state.elapsed * 3 + e.phase) * 0.7;
      } else if (e.kind === 'wraith') {
        steer = toPlayer + Math.sin(state.elapsed * 1.4 + e.phase) * 0.45;
        speed = e.speed * slow * (1 + 0.25 * Math.sin(state.elapsed * 2 + e.phase));
      } else if (e.kind === 'moth') {
        // The moth circles the crystal and lunges at the keeper in bursts.
        const lunge = (Math.sin(state.elapsed * 0.8 + e.phase) + 1) / 2 > 0.72;
        steer = lunge ? toPlayer : toCentre + Math.PI / 2;
        speed = e.speed * slow * (lunge ? 2.1 : 0.8);
      }
      const turn = Math.min(1, dt * (e.kind === 'moth' ? 2.2 : 3.2));
      const heading = Math.atan2(e.vy, e.vx);
      const hasHeading = Math.hypot(e.vx, e.vy) > 1;
      const newHeading = hasHeading ? heading + angleDelta(heading, steer) * turn : steer;
      e.vx = Math.cos(newHeading) * speed;
      e.vy = Math.sin(newHeading) * speed;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (harmless) continue;
      if (player.invulnerable === 0 && distance(e, player) < e.radius + PLAYER.radius - 2) {
        state.lives -= 1;
        player.invulnerable = PLAYER.invulnerable;
        state.combo = 0;
        state.comboTimer = 0;
        state.shake = 1;
        state.flash = 1;
        burst(player.x, player.y, '#ff5d5d', 18, 240);
        events |= EVENT_HIT;
        if (state.lives === 0) {
          events |= EVENT_OVER;
          return events;
        }
      }
    }

    // Bullets: fly, fade, and pop whatever they touch.
    for (const b of bullets) {
      if (!b.active) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > FIELD.width + 20 || b.y < -20 || b.y > FIELD.height + 20) {
        b.active = false;
        continue;
      }
      for (const e of enemies) {
        if (!e.active || e.spawnIn > 0) continue;
        if (distance(b, e) < e.radius + 5) {
          b.active = false;
          e.hp -= 1;
          burst(b.x, b.y, '#fff6a5', 3, 90);
          if (e.hp <= 0) {
            killEnemy(e, true);
            events |= EVENT_KILL;
          }
          break;
        }
      }
    }

    // Embers: drift, get magnetised close to the keeper, and pay out on pickup.
    for (const m of embers) {
      if (!m.active) continue;
      m.life -= dt;
      if (m.life <= 0) {
        m.active = false;
        continue;
      }
      const d = distance(m, player);
      if (!harmless && d < PLAYER.magnetRadius) {
        const a = angleTo(m, player);
        const pull = 420 * (1 - d / PLAYER.magnetRadius) + 120;
        m.vx += Math.cos(a) * pull * dt * 4;
        m.vy += Math.sin(a) * pull * dt * 4;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vx *= 0.96;
      m.vy *= 0.96;
      if (!harmless && d < PLAYER.radius + EMBER.radius + 4) {
        m.active = false;
        state.emberCount += 1;
        state.score += EMBER.value;
        state.combo += 1;
        state.comboTimer = 4;
        popup(m.x, m.y - 8, `+${EMBER.value}`);
        events |= EVENT_EMBER;
      }
    }

    // Particles and floating scores fade out.
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.985;
      p.vy *= 0.985;
    }
    for (const p of popups) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) p.active = false;
      else p.y -= 34 * dt;
    }

    // Wave clear: everything spawned is dead and the queue is empty.
    if (!harmless && state.spawnQueue === 0 && alive === 0 && state.spawnedThisWave > 0) {
      const bonus = WAVE.clearBonus + state.wave * 25;
      state.score += bonus;
      popup(CENTRE.x, CENTRE.y - 90, `WAVE CLEAR +${bonus}`);
      state.waveBanner = 2.0;
      state.waveBannerText = `WAVE ${state.wave} CLEAR  +${bonus}`;
      state.mothSpawned = false;
      startWave(state.wave + 1);
      events |= EVENT_CLEAR;
    }
    return events;
  }

  reset();
  return { state, reset, step, startWave, CENTRE };
}
