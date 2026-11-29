// Everything on the canvas: sky, hills, ground, bodies, ropes, particles, and the
// in-canvas overlays (title, pause, rope preview). The toolbar itself is DOM in
// index.html; this file only paints the playfield.
import { FIELD, PALETTE } from './config.js';
import { SHAPE_BOX, SHAPE_CIRCLE } from './physics.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let dpr = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = FIELD.width * dpr;
    canvas.height = FIELD.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  function drawSky() {
    const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.55, PALETTE.skyMid);
    grad.addColorStop(1, PALETTE.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun with a soft halo.
    const halo = ctx.createRadialGradient(1120, 110, 10, 1120, 110, 90);
    halo.addColorStop(0, 'rgba(242,201,76,0.35)');
    halo.addColorStop(1, 'rgba(242,201,76,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(1030, 20, 180, 180);
    ctx.fillStyle = 'rgba(242,201,76,0.9)';
    ctx.beginPath();
    ctx.arc(1120, 110, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    for (const [cx, cy, w] of [
      [220, 120, 150],
      [520, 80, 190],
      [820, 150, 130],
    ]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, w, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Hills.
    ctx.fillStyle = PALETTE.hillFar;
    ctx.beginPath();
    ctx.moveTo(0, FIELD.groundY);
    ctx.quadraticCurveTo(320, 520, 640, FIELD.groundY);
    ctx.quadraticCurveTo(980, 540, 1280, FIELD.groundY);
    ctx.lineTo(1280, FIELD.groundY + 60);
    ctx.lineTo(0, FIELD.groundY + 60);
    ctx.closePath();
    ctx.fill();
    // Faint grid, for judging distances while building.
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= FIELD.width; x += 80) {
      ctx.moveTo(x, FIELD.toolbarH);
      ctx.lineTo(x, FIELD.groundY);
    }
    for (let y = FIELD.toolbarH + 40; y < FIELD.groundY; y += 80) {
      ctx.moveTo(0, y);
      ctx.lineTo(FIELD.width, y);
    }
    ctx.stroke();
  }

  function drawGround() {
    ctx.fillStyle = PALETTE.ground;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    ctx.fillStyle = PALETTE.groundTop;
    ctx.fillRect(0, FIELD.groundY, FIELD.width, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 20; x < FIELD.width; x += 90) {
      ctx.beginPath();
      ctx.ellipse(x, FIELD.groundY + 26, 14, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBody(body) {
    ctx.save();
    ctx.translate(body.x, body.y);
    ctx.rotate(body.angle);
    if (body.shape === SHAPE_CIRCLE) {
      const r = body.r;
      const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      grad.addColorStop(0, body.color);
      grad.addColorStop(1, body.dark);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Spoke, so spin is visible.
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.8, 0);
      ctx.stroke();
      if (body.kind === 'wheel') {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const { hw, hh } = body;
      ctx.fillStyle = body.color;
      roundRect(ctx, -hw, -hh, hw * 2, hh * 2, Math.min(6, hh));
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(-hw + 3, -hh + 3, hw * 2 - 6, 5);
      if (body.kind === 'plank') {
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-hw + 6, 0);
        ctx.lineTo(hw - 6, 0);
        ctx.stroke();
      }
      if (body.pinned) {
        ctx.fillStyle = PALETTE.pin;
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawJoints(world) {
    const { joints } = world.physics;
    ctx.lineWidth = 2;
    for (const joint of joints) {
      if (joint.broken) continue;
      const a = joint.a;
      const c = Math.cos(a.angle);
      const s = Math.sin(a.angle);
      const ax = a.x + joint.ax * c - joint.ay * s;
      const ay = a.y + joint.ax * s + joint.ay * c;
      let bx;
      let by;
      if (joint.b) {
        const b = joint.b;
        const c2 = Math.cos(b.angle);
        const s2 = Math.sin(b.angle);
        bx = b.x + joint.bx * c2 - joint.by * s2;
        by = b.y + joint.bx * s2 + joint.by * c2;
      } else {
        bx = joint.bx;
        by = joint.by;
      }
      if (joint.restLength === 0) {
        // A pin: draw a bolt at the anchor.
        ctx.fillStyle = PALETTE.pin;
        ctx.beginPath();
        ctx.arc(bx, by, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.lineWidth = 2;
      } else {
        ctx.strokeStyle = PALETTE.rope;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }
  }

  function drawParticles(world) {
    for (const p of world.physics.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawOverlay(screen, world, stats) {
    if (screen === SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(10,14,22,0.45)';
      ctx.fillRect(0, FIELD.toolbarH, FIELD.width, FIELD.groundY - FIELD.toolbarH);
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.text;
      ctx.font = '700 64px ' + 'system-ui, sans-serif';
      ctx.fillText('TUMBLE YARD', FIELD.width / 2, 250);
      ctx.font = '400 22px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText('Build towers, bridges and catapults — then knock them down.', FIELD.width / 2, 292);
      ctx.fillStyle = PALETTE.accent;
      ctx.font = '600 20px system-ui, sans-serif';
      ctx.fillText('Click a preset below, or pick a tool and start building.  Space pauses.', FIELD.width / 2, 330);
      ctx.textAlign = 'left';
    } else if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(10,14,22,0.5)';
      ctx.fillRect(0, FIELD.toolbarH, FIELD.width, FIELD.groundY - FIELD.toolbarH);
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.text;
      ctx.font = '700 44px system-ui, sans-serif';
      ctx.fillText('PAUSED', FIELD.width / 2, 330);
      ctx.font = '400 20px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText('Space or P to resume', FIELD.width / 2, 366);
      ctx.textAlign = 'left';
    }
    // Rope preview: from the first anchor to the pointer.
    const ropeStart = world.ropeStart;
    if (ropeStart && world.tool === 'rope') {
      ctx.strokeStyle = 'rgba(242,201,76,0.9)';
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ropeStart.x, ropeStart.y);
      ctx.lineTo(world.mouse.x, world.mouse.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.accent;
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText('Click a second point to finish the rope', world.mouse.x + 14, world.mouse.y - 10);
    }
    // Drag line from the grabbed body to the pointer.
    if (world.grabbed) {
      const { body } = world.grabbed;
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(body.x, body.y);
      ctx.lineTo(world.mouse.x, world.mouse.y);
      ctx.stroke();
    }
    // Stats line, bottom-left above the ground.
    ctx.fillStyle = 'rgba(10,14,22,0.6)';
    roundRect(ctx, 12, FIELD.groundY - 44, 300, 32, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(
      `Parts ${stats.bodies}   Joints ${stats.joints}   Chaos ${stats.chaos}`,
      24,
      FIELD.groundY - 22,
    );
  }

  function draw(world, screen, stats) {
    ctx.clearRect(0, 0, FIELD.width, FIELD.height);
    drawSky();
    for (const body of world.physics.bodies) {
      if (body.removed || body.static) continue;
      drawBody(body);
    }
    drawJoints(world);
    drawParticles(world);
    drawGround();
    // Bodies below the ground line are hidden by the ground strip drawn last for
    // statics; dynamic bodies already drew above it, which reads fine.
    drawOverlay(screen, world, stats);
  }

  return { draw, resize };
}
