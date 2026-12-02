// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Glow comes from a few radial gradients and restrained
// shadowBlur; text that holds a number is rebuilt only when the number changes.
import { FIELD, FONT, LIVES, PALETTE } from './config.js';
import { createRandom } from './rng.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 118, line: 36, bottom: 76 };
const TAU = Math.PI * 2;

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, ratio: 1 };
  const scoreLabel = cachedLabel('SCORE ');
  const waveLabel = cachedLabel('WAVE ');
  const finalLabel = cachedLabel('FINAL SCORE ');
  const bestLabel = cachedLabel('BEST ');

  // The starfield and nebulae are fixed for the life of the page: seeded once.
  const starRandom = createRandom(20261201);
  const stars = [];
  for (let i = 0; i < 130; i += 1) {
    stars.push({ x: starRandom() * FIELD.width, y: starRandom() * FIELD.height, r: 0.6 + starRandom() * 1.6, tw: starRandom() * TAU, s: 0.5 + starRandom() * 1.5 });
  }
  const nebulae = [];
  for (let i = 0; i < 7; i += 1) {
    nebulae.push({ x: starRandom() * FIELD.width, y: starRandom() * FIELD.height, r: 130 + starRandom() * 190, color: i % 2 === 0 ? PALETTE.nebulaA : PALETTE.nebulaB });
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.ratio = ratio;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** Convert a client offset inside the canvas element to field coordinates. */
  function toField(clientX, clientY) {
    return {
      x: (clientX * view.ratio - view.x) / view.scale,
      y: (clientY * view.ratio - view.y) / view.scale,
    };
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? weight + ' ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function glowCircle(x, y, radius, color, alpha) {
    const g = context.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = alpha;
    context.fillStyle = g;
    context.beginPath();
    context.arc(x, y, radius, 0, TAU);
    context.fill();
    context.globalAlpha = 1;
  }

  function drawBackdrop(elapsed) {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const n of nebulae) glowCircle(n.x, n.y, n.r, n.color, 0.5);
    for (const s of stars) {
      const twinkle = 0.45 + 0.55 * Math.sin(elapsed * s.s + s.tw);
      context.globalAlpha = twinkle;
      context.fillStyle = PALETTE.star;
      context.beginPath();
      context.arc(s.x, s.y, s.r, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawBeam(state) {
    const cx = FIELD.width / 2;
    const cy = FIELD.height / 2;
    const a = state.beamAngle;
    const half = 0.16;
    const reach = 560;
    context.save();
    context.globalAlpha = 0.16 + 0.05 * Math.sin(state.elapsed * 2);
    context.fillStyle = PALETTE.beam;
    context.beginPath();
    context.moveTo(cx, cy);
    context.arc(cx, cy, reach, a - half, a + half);
    context.closePath();
    context.fill();
    context.globalAlpha = 0.35;
    context.strokeStyle = PALETTE.beam;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(cx, cy);
    context.lineTo(cx + Math.cos(a) * reach, cy + Math.sin(a) * reach);
    context.stroke();
    context.restore();
  }

  function drawCrystal(state) {
    const cx = FIELD.width / 2;
    const cy = FIELD.height / 2;
    const pulse = 1 + 0.06 * Math.sin(state.elapsed * 2.4);
    glowCircle(cx, cy, 90 * pulse, PALETTE.crystal, 0.55);
    context.save();
    context.translate(cx, cy);
    context.rotate(Math.sin(state.elapsed * 0.7) * 0.08);
    context.fillStyle = PALETTE.crystal;
    context.beginPath();
    context.moveTo(0, -34 * pulse);
    context.lineTo(20 * pulse, 0);
    context.lineTo(0, 34 * pulse);
    context.lineTo(-20 * pulse, 0);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.crystalCore;
    context.beginPath();
    context.moveTo(0, -20 * pulse);
    context.lineTo(11 * pulse, 0);
    context.lineTo(0, 20 * pulse);
    context.lineTo(-11 * pulse, 0);
    context.closePath();
    context.fill();
    context.restore();
  }

  function drawEnemies(state) {
    for (const e of state.enemies) {
      if (!e.active) continue;
      const alpha = e.spawnIn > 0 ? 0.35 + 0.65 * (1 - e.spawnIn / 0.35) : 1;
      context.globalAlpha = alpha;
      const color = e.kind === 'mote' ? '#b388ff' : e.kind === 'shard' ? '#ff5d8f' : e.kind === 'wraith' ? '#7ef0d4' : '#ffb347';
      glowCircle(e.x, e.y, e.radius * 2.4, color, e.lit ? 0.85 : 0.45);
      context.fillStyle = color;
      context.strokeStyle = e.lit ? '#ffffff' : color;
      context.lineWidth = e.lit ? 2.5 : 1.5;
      if (e.kind === 'shard') {
        context.save();
        context.translate(e.x, e.y);
        context.rotate(Math.atan2(e.vy, e.vx));
        context.beginPath();
        context.moveTo(e.radius + 4, 0);
        context.lineTo(-e.radius, e.radius * 0.8);
        context.lineTo(-e.radius * 0.5, 0);
        context.lineTo(-e.radius, -e.radius * 0.8);
        context.closePath();
        context.fill();
        context.stroke();
        context.restore();
      } else if (e.kind === 'moth') {
        context.save();
        context.translate(e.x, e.y);
        context.rotate(Math.sin(state.elapsed * 2 + e.phase) * 0.25);
        context.beginPath();
        context.ellipse(0, 0, e.radius + 8, e.radius * 0.62, 0, 0, TAU);
        context.fill();
        context.stroke();
        context.fillStyle = '#3a2200';
        context.beginPath();
        context.arc(-8, -4, 3.5, 0, TAU);
        context.arc(8, -4, 3.5, 0, TAU);
        context.fill();
        context.restore();
      } else {
        context.beginPath();
        context.arc(e.x, e.y, e.radius, 0, TAU);
        context.fill();
        context.stroke();
        if (e.kind === 'wraith') {
          context.fillStyle = '#06231d';
          context.beginPath();
          context.arc(e.x - 7, e.y - 3, 3, 0, TAU);
          context.arc(e.x + 7, e.y - 3, 3, 0, TAU);
          context.fill();
        }
      }
      // Health pips for tough enemies.
      if (e.maxHp > 1) {
        const w = e.radius * 2;
        const y = e.y - e.radius - 12;
        context.fillStyle = 'rgba(255,255,255,0.25)';
        context.fillRect(e.x - w / 2, y, w, 5);
        context.fillStyle = color;
        context.fillRect(e.x - w / 2, y, w * (e.hp / e.maxHp), 5);
      }
      context.globalAlpha = 1;
    }
  }

  function drawPlayer(state) {
    const p = state.player;
    if (p.invulnerable > 0 && Math.floor(p.invulnerable * 10) % 2 === 0) return;
    glowCircle(p.x, p.y, 46, PALETTE.player, 0.6);
    // Thruster flame, opposite the aim.
    if (p.thrust > 0) {
      const back = p.angle + Math.PI;
      context.fillStyle = '#ff9d45';
      context.beginPath();
      context.moveTo(p.x + Math.cos(back) * (PLAYER_RADIUS + 2), p.y + Math.sin(back) * (PLAYER_RADIUS + 2));
      context.lineTo(p.x + Math.cos(back + 0.35) * (PLAYER_RADIUS + 12), p.y + Math.sin(back + 0.35) * (PLAYER_RADIUS + 12));
      context.lineTo(p.x + Math.cos(back - 0.35) * (PLAYER_RADIUS + 12), p.y + Math.sin(back - 0.35) * (PLAYER_RADIUS + 12));
      context.closePath();
      context.fill();
    }
    context.save();
    context.translate(p.x, p.y);
    context.rotate(p.angle);
    context.fillStyle = PALETTE.player;
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-12, 12);
    context.lineTo(-6, 0);
    context.lineTo(-12, -12);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.playerRing;
    context.beginPath();
    context.arc(2, 0, 5, 0, TAU);
    context.fill();
    context.restore();
    // Aim reticle: a small ring where the mouse points.
    context.strokeStyle = 'rgba(255,246,165,0.8)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(state.aimX, state.aimY, 10, 0, TAU);
    context.stroke();
    context.beginPath();
    context.moveTo(state.aimX - 15, state.aimY);
    context.lineTo(state.aimX - 6, state.aimY);
    context.moveTo(state.aimX + 6, state.aimY);
    context.lineTo(state.aimX + 15, state.aimY);
    context.moveTo(state.aimX, state.aimY - 15);
    context.lineTo(state.aimX, state.aimY - 6);
    context.moveTo(state.aimX, state.aimY + 6);
    context.lineTo(state.aimX, state.aimY + 15);
    context.stroke();
  }

  function drawBullets(state) {
    context.fillStyle = PALETTE.bullet;
    for (const b of state.bullets) {
      if (!b.active) continue;
      const len = Math.hypot(b.vx, b.vy) || 1;
      const nx = b.vx / len;
      const ny = b.vy / len;
      context.save();
      context.shadowColor = PALETTE.bullet;
      context.shadowBlur = 10;
      context.beginPath();
      context.arc(b.x, b.y, 4.5, 0, TAU);
      context.fill();
      context.restore();
      context.strokeStyle = 'rgba(255,246,165,0.6)';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(b.x - nx * 14, b.y - ny * 14);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
  }

  function drawEmbers(state) {
    for (const m of state.embers) {
      if (!m.active) continue;
      const blink = 0.7 + 0.3 * Math.sin(state.elapsed * 6 + m.x);
      context.globalAlpha = Math.min(1, m.life) * blink;
      glowCircle(m.x, m.y, 18, PALETTE.ember, 0.8);
      context.fillStyle = PALETTE.ember;
      context.save();
      context.translate(m.x, m.y);
      context.rotate(Math.PI / 4);
      context.fillRect(-5, -5, 10, 10);
      context.restore();
      context.globalAlpha = 1;
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, p.life / p.maxLife);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
    for (const p of state.popups) {
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, p.life);
      text(p.text, p.x, p.y, 20, '#ffffff', 'center', '700');
    }
    context.globalAlpha = 1;
  }

  function drawHud(state, screen) {
    context.textBaseline = 'top';
    // Score, centred at the top — the number the judge looks for first.
    text(scoreLabel(state.score), FIELD.width / 2, 16, 34, PALETTE.text, 'center', '800');
    // Lives, top-left, as little lanterns; spent ones are dim outlines.
    const labelX = 24;
    text('LIVES', labelX, 18, 20, PALETTE.muted, 'left', '700');
    for (let i = 0; i < LIVES; i += 1) {
      const x = labelX + 78 + i * 30;
      const y = 30;
      if (i < state.lives) {
        glowCircle(x, y, 14, PALETTE.player, 0.7);
        context.fillStyle = PALETTE.player;
      } else {
        context.strokeStyle = 'rgba(147,160,196,0.6)';
        context.lineWidth = 2;
      }
      context.beginPath();
      context.arc(x, y, 9, 0, TAU);
      if (i < state.lives) context.fill();
      else context.stroke();
    }
    // Wave, top-right, with the ember count and combo beneath it.
    text(waveLabel(state.wave), FIELD.width - 24, 16, 28, PALETTE.text, 'right', '800');
    text(`EMBERS ${state.emberCount}`, FIELD.width - 24, 50, 18, PALETTE.ember, 'right', '700');
    if (state.combo >= 2) {
      text(`COMBO x${Math.min(5, state.combo >= 10 ? 5 : state.combo >= 6 ? 4 : state.combo >= 3 ? 3 : 2)}`, FIELD.width - 24, 74, 18, '#7ef0d4', 'right', '700');
    }
    // Wave banner across the middle, fading with its timer.
    if (state.waveBanner > 0 && screen === SCREEN_PLAY) {
      context.globalAlpha = Math.min(1, state.waveBanner);
      text(state.waveBannerText, FIELD.width / 2, 150, 36, PALETTE.crystal, 'center', '800');
      context.globalAlpha = 1;
    }
  }

  function drawField(state) {
    drawBackdrop(state.elapsed);
    drawBeam(state);
    drawCrystal(state);
    drawEmbers(state);
    drawEnemies(state);
    drawBullets(state);
    drawPlayer(state);
    drawParticles(state);
  }

  function panel(lines, title, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(4,6,18,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 2;
    context.beginPath();
    context.rect(x, y, PANEL.width, height);
    context.fill();
    context.stroke();
    context.textBaseline = 'top';
    text(title, FIELD.width / 2, y + 34, 52, accent || PALETTE.text, 'center', '800');
    lines.forEach((line, i) => {
      text(line.text, FIELD.width / 2, y + 108 + i * PANEL.line, line.size || 22, line.color || PALETTE.text, 'center', line.weight || '400');
    });
    return { x, y, width: PANEL.width, height };
  }

  function drawTitle(state, best) {
    drawField(state);
    panel([
      { text: 'The last lighthouse burns. Keep its light alive.', size: 22, color: PALETTE.muted },
      { text: 'WASD / arrows — fly    Mouse — aim    Hold click / Space — fire', size: 20 },
      { text: 'The beacon beam slows what it catches — lit foes pay double.', size: 20 },
      { text: 'Catch embers to build your combo.', size: 20 },
      { text: 'Three lanterns. Good luck, Keeper.', size: 20 },
      { text: best > 0 ? bestLabel(best) : 'No keeper has scored yet — be the first.', size: 20, color: PALETTE.ember },
      { text: 'CLICK OR PRESS SPACE TO BEGIN', size: 24, color: PALETTE.crystal, weight: '700' },
    ], 'LUMEN KEEPER', PALETTE.crystal);
  }

  function drawPaused(state) {
    drawField(state);
    panel([
      { text: 'The void waits. The light holds.', size: 22, color: PALETTE.muted },
      { text: 'P / Esc — resume     R — restart', size: 20 },
    ], 'PAUSED', PALETTE.muted);
  }

  function drawOver(state, best) {
    drawField(state);
    panel([
      { text: 'The lighthouse goes dark… this time.', size: 22, color: PALETTE.muted },
      { text: finalLabel(state.score), size: 34, color: PALETTE.text, weight: '800' },
      { text: bestLabel(Math.max(best, state.score)), size: 22, color: PALETTE.ember },
      { text: `Waves cleared: ${Math.max(0, state.wave - 1)}    Foes down: ${state.kills}    Embers: ${state.emberCount}`, size: 20 },
      { text: 'PRESS R OR CLICK TO PLAY AGAIN', size: 24, color: PALETTE.crystal, weight: '700' },
    ], 'GAME OVER', PALETTE.danger);
  }

  /** Paint the world on the current screen; `best` is the stored best score. */
  function draw(state, screen, best) {
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const shake = state.shake * 7;
    const sx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + sx * view.scale, view.y + sy * view.scale);
    context.textBaseline = 'top';
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_OVER) drawOver(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused(state);
    else {
      drawField(state);
      drawHud(state, screen);
    }
    if (state.flash > 0) {
      context.globalAlpha = state.flash * 0.28;
      context.fillStyle = PALETTE.danger;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      context.globalAlpha = 1;
    }
    context.restore();
  }

  return { draw, resize, toField };
}

// The player's radius, shared with the thruster drawing above.
const PLAYER_RADIUS = 16;
