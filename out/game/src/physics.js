// A small 2D rigid-body engine: circles and oriented boxes, gravity, SAT collision,
// sequential-impulse solving with friction and restitution, distance joints (ropes,
// pins, chains) and a mouse spring. No drawing and no browser in it, so the screenshot
// scenes can drive it headlessly. Bodies sleep when they settle, which keeps towers
// standing instead of jittering apart.
import { BODY, FIELD, GRAVITY, ITERATIONS, SUBSTEPS } from './config.js';

export const SHAPE_CIRCLE = 0;
export const SHAPE_BOX = 1;

let nextBodyId = 1;
let nextJointId = 1;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function circleInertia(mass, r) {
  return 0.5 * mass * r * r;
}

function boxInertia(mass, hw, hh) {
  return (mass * (4 * hw * hw + 4 * hh * hh)) / 12;
}

export function createBody(options) {
  const shape = options.shape;
  const density = options.density ?? BODY.boxDensity;
  let mass;
  let inertia;
  if (shape === SHAPE_CIRCLE) {
    mass = density * Math.PI * options.r * options.r;
    inertia = circleInertia(mass, options.r);
  } else {
    mass = density * 4 * options.hw * options.hh;
    inertia = boxInertia(mass, options.hw, options.hh);
  }
  const isStatic = options.static === true;
  const body = {
    id: nextBodyId,
    shape,
    x: options.x,
    y: options.y,
    vx: 0,
    vy: 0,
    angle: options.angle ?? 0,
    angVel: 0,
    r: options.r ?? 0,
    hw: options.hw ?? 0,
    hh: options.hh ?? 0,
    mass: isStatic ? 0 : mass,
    invMass: isStatic ? 0 : 1 / mass,
    inertia: isStatic ? 0 : inertia,
    invInertia: isStatic ? 0 : 1 / inertia,
    restitution: options.restitution ?? BODY.restitution,
    friction: options.friction ?? BODY.friction,
    static: isStatic,
    color: options.color ?? '#e8a33d',
    dark: options.dark ?? '#b97a1e',
    kind: options.kind ?? 'box',
    sleep: 0,
    awake: true,
    removed: false,
    // Local anchor of a pin, when pinned (world point stored on the joint instead).
    pinned: false,
  };
  nextBodyId += 1;
  return body;
}

/** A distance joint: keeps two body points (or a body point and a world point) apart by restLength. */
export function createJoint(a, b, ax, ay, bx, by, restLength) {
  return {
    id: nextJointId,
    a,
    b, // null means a fixed world point (bx, by)
    ax,
    ay,
    bx,
    by,
    restLength,
    broken: false,
  };
}

function bodyPoint(body, lx, ly) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

function wake(body) {
  if (body && !body.static) {
    body.awake = true;
    body.sleep = 0;
  }
}

/** Contact between two bodies, with the accumulated impulses the solver keeps. */
function makeContact(a, b, nx, ny, px, py, pen) {
  return { a, b, nx, ny, px, py, pen, jn: 0, jt: 0 };
}

function boxVertices(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const { hw, hh } = body;
  const corners = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return corners.map(([lx, ly]) => ({
    x: body.x + lx * c - ly * s,
    y: body.y + lx * s + ly * c,
  }));
}

function boxAxes(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return [
    { x: c, y: s },
    { x: -s, y: c },
  ];
}

function projectBox(body, axis) {
  const verts = boxVertices(body);
  let min = Infinity;
  let max = -Infinity;
  for (const v of verts) {
    const d = v.x * axis.x + v.y * axis.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function pointInBox(px, py, body) {
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  const dx = px - body.x;
  const dy = py - body.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return Math.abs(lx) <= body.hw + 0.5 && Math.abs(ly) <= body.hh + 0.5;
}

function collideCircleCircle(a, b, contacts) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const rSum = a.r + b.r;
  if (distSq >= rSum * rSum || distSq === 0) return;
  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  contacts.push(makeContact(a, b, nx, ny, a.x + nx * a.r, a.y + ny * a.r, rSum - dist));
}

function collideCircleBox(circle, box, contacts) {
  // Closest point on the box to the circle centre, in the box's local frame.
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const dx = circle.x - box.x;
  const dy = circle.y - box.y;
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  const cx = clamp(lx, -box.hw, box.hw);
  const cy = clamp(ly, -box.hh, box.hh);
  let nx;
  let ny;
  let pen;
  let px;
  let py;
  if (cx === lx && cy === ly) {
    // Centre inside the box: push out along the smallest penetration axis.
    const pxOut = box.hw - Math.abs(lx);
    const pyOut = box.hh - Math.abs(ly);
    const c2 = Math.cos(box.angle);
    const s2 = Math.sin(box.angle);
    if (pxOut < pyOut) {
      const sx = lx >= 0 ? 1 : -1;
      nx = sx * c2;
      ny = sx * s2;
      pen = pxOut + circle.r;
    } else {
      const sy = ly >= 0 ? 1 : -1;
      nx = -sy * s2;
      ny = sy * c2;
      pen = pyOut + circle.r;
    }
    px = circle.x;
    py = circle.y;
  } else {
    const ddx = lx - cx;
    const ddy = ly - cy;
    const dist = Math.hypot(ddx, ddy);
    if (dist >= circle.r) return;
    const c2 = Math.cos(box.angle);
    const s2 = Math.sin(box.angle);
    nx = (ddx * c2 - ddy * s2) / dist;
    ny = (ddx * s2 + ddy * c2) / dist;
    pen = circle.r - dist;
    px = box.x + cx * c2 - cy * s2;
    py = box.y + cx * s2 + cy * c2;
  }
  // Normal must point from circle toward box.
  const toBoxX = box.x - circle.x;
  const toBoxY = box.y - circle.y;
  if (nx * toBoxX + ny * toBoxY < 0) {
    nx = -nx;
    ny = -ny;
  }
  contacts.push(makeContact(circle, box, nx, ny, px, py, pen));
}

function collideBoxBox(a, b, contacts) {
  const axes = [...boxAxes(a), ...boxAxes(b)];
  let minOverlap = Infinity;
  let minAxis = null;
  for (const axis of axes) {
    const pa = projectBox(a, axis);
    const pb = projectBox(b, axis);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      minAxis = axis;
    }
  }
  // Normal points from a toward b.
  let nx = minAxis.x;
  let ny = minAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // Contact points: vertices of each box inside the other.
  const found = [];
  for (const v of boxVertices(a)) {
    if (pointInBox(v.x, v.y, b)) found.push(v);
  }
  for (const v of boxVertices(b)) {
    if (pointInBox(v.x, v.y, a)) found.push(v);
  }
  if (found.length === 0) {
    // Edge-edge crossing: use the deepest vertex of b along the normal.
    let best = null;
    let bestD = -Infinity;
    for (const v of boxVertices(b)) {
      const d = (v.x - a.x) * nx + (v.y - a.y) * ny;
      if (d > bestD) {
        bestD = d;
        best = v;
      }
    }
    if (best) found.push(best);
  }
  for (const p of found.slice(0, 4)) {
    contacts.push(makeContact(a, b, nx, ny, p.x, p.y, minOverlap));
  }
}

function detectContacts(bodies, contacts) {
  for (let i = 0; i < bodies.length; i += 1) {
    const a = bodies[i];
    if (a.removed) continue;
    for (let j = i + 1; j < bodies.length; j += 1) {
      const b = bodies[j];
      if (b.removed) continue;
      if (a.static && b.static) continue;
      if (!a.awake && !b.awake) continue;
      // Cheap broadphase: bounding circles.
      const br = a.shape === SHAPE_CIRCLE ? a.r : Math.hypot(a.hw, a.hh);
      const br2 = b.shape === SHAPE_CIRCLE ? b.r : Math.hypot(b.hw, b.hh);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const rSum = br + br2;
      if (dx * dx + dy * dy > rSum * rSum) continue;
      if (a.shape === SHAPE_CIRCLE && b.shape === SHAPE_CIRCLE) collideCircleCircle(a, b, contacts);
      else if (a.shape === SHAPE_CIRCLE) collideCircleBox(a, b, contacts);
      else if (b.shape === SHAPE_CIRCLE) collideCircleBox(b, a, contacts);
      else collideBoxBox(a, b, contacts);
    }
  }
}

function applyImpulse(body, ix, iy, px, py) {
  if (body.static || body.invMass === 0) return;
  wake(body);
  body.vx += ix * body.invMass;
  body.vy += iy * body.invMass;
  const rx = px - body.x;
  const ry = py - body.y;
  body.angVel += body.invInertia * (rx * iy - ry * ix);
}

function solveContact(contact, restitutionOn) {
  const { a, b, nx, ny, px, py } = contact;
  const raX = px - a.x;
  const raY = py - a.y;
  const rbX = px - b.x;
  const rbY = py - b.y;
  const vaX = a.vx - a.angVel * raY;
  const vaY = a.vy + a.angVel * raX;
  const vbX = b.vx - b.angVel * rbY;
  const vbY = b.vy + b.angVel * rbX;
  const rvX = vbX - vaX;
  const rvY = vbY - vaY;
  const vn = rvX * nx + rvY * ny;
  const raCn = raX * ny - raY * nx;
  const rbCn = rbX * ny - rbY * nx;
  const massN =
    a.invMass +
    b.invMass +
    a.invInertia * raCn * raCn +
    b.invInertia * rbCn * rbCn;
  if (massN === 0) return 0;
  let lambda = -vn / massN;
  if (restitutionOn) {
    const e = Math.max(a.restitution, b.restitution);
    if (vn < -60) lambda += (e * -vn) / massN;
  }
  const oldJn = contact.jn;
  contact.jn = Math.max(0, oldJn + lambda);
  lambda = contact.jn - oldJn;
  applyImpulse(a, -lambda * nx, -lambda * ny, px, py);
  applyImpulse(b, lambda * nx, lambda * ny, px, py);
  // Friction.
  const tx = -ny;
  const ty = nx;
  const vt = rvX * tx + rvY * ty;
  const raCt = raX * ty - raY * tx;
  const rbCt = rbX * ty - rbY * tx;
  const massT =
    a.invMass +
    b.invMass +
    a.invInertia * raCt * raCt +
    b.invInertia * rbCt * rbCt;
  if (massT === 0) return vn;
  let lambdaT = -vt / massT;
  const mu = Math.sqrt(a.friction * b.friction);
  const maxFriction = mu * contact.jn;
  const oldJt = contact.jt;
  contact.jt = clamp(oldJt + lambdaT, -maxFriction, maxFriction);
  lambdaT = contact.jt - oldJt;
  applyImpulse(a, -lambdaT * tx, -lambdaT * ty, px, py);
  applyImpulse(b, lambdaT * tx, lambdaT * ty, px, py);
  return vn;
}

function solveJoint(joint, dt) {
  const { a, b } = joint;
  if (a.removed || (b && b.removed) || joint.broken) return;
  const pa = bodyPoint(a, joint.ax, joint.ay);
  let pb;
  if (b) pb = bodyPoint(b, joint.bx, joint.by);
  else pb = { x: joint.bx, y: joint.by };
  let dx = pb.x - pa.x;
  let dy = pb.y - pa.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return;
  dx /= dist;
  dy /= dist;
  const error = dist - joint.restLength;
  // Velocity-level solve with a Baumgarte-style bias, iterated by the caller.
  const raX = pa.x - a.x;
  const raY = pa.y - a.y;
  const rbX = b ? pb.x - b.x : 0;
  const rbY = b ? pb.y - b.y : 0;
  const vaX = a.vx - a.angVel * raY;
  const vaY = a.vy + a.angVel * raX;
  let vbX = 0;
  let vbY = 0;
  if (b) {
    vbX = b.vx - b.angVel * rbY;
    vbY = b.vy + b.angVel * rbX;
  }
  const rvX = vbX - vaX;
  const rvY = vbY - vaY;
  const vn = rvX * dx + rvY * dy;
  const raCn = raX * dy - raY * dx;
  const rbCn = rbX * dy - rbY * dx;
  const invMassB = b ? b.invMass : 0;
  const invInertiaB = b ? b.invInertia : 0;
  const mass =
    a.invMass +
    invMassB +
    a.invInertia * raCn * raCn +
    invInertiaB * rbCn * rbCn;
  if (mass === 0) return;
  const bias = (0.2 / dt) * error;
  const lambda = (-vn - bias) / mass;
  applyImpulse(a, -lambda * dx, -lambda * dy, pa.x, pa.y);
  if (b) applyImpulse(b, lambda * dx, lambda * dy, pb.x, pb.y);
}

function positionalCorrection(contacts) {
  for (const c of contacts) {
    const { a, b, nx, ny, pen } = c;
    const slop = 0.5;
    const correction = Math.max(pen - slop, 0) * 0.4;
    if (correction <= 0) continue;
    const totalInv = a.invMass + b.invMass;
    if (totalInv === 0) continue;
    const pushA = correction * (a.invMass / totalInv);
    const pushB = correction * (b.invMass / totalInv);
    a.x -= nx * pushA;
    a.y -= ny * pushA;
    b.x += nx * pushB;
    b.y += ny * pushB;
  }
}

/** The world: bodies, joints, particles, gravity and wind. */
export function createPhysics() {
  const bodies = [];
  const joints = [];
  const particles = [];
  let gravityScale = 1;
  let wind = 0; // px/s^2, positive blows right
  let chaos = 0; // accumulated "how much stuff smashed around" score

  function addBody(body) {
    bodies.push(body);
    return body;
  }

  function addJoint(joint) {
    joints.push(joint);
    return joint;
  }

  function removeBody(body) {
    body.removed = true;
    for (const j of joints) {
      if (j.a === body || j.b === body) j.broken = true;
    }
  }

  function addParticle(p) {
    if (particles.length < BODY.maxParticles) particles.push(p);
  }

  /** Radial blast: impulse falls off with distance, plus dust and sparks. */
  function explode(x, y, radius, power) {
    for (const body of bodies) {
      if (body.removed || body.static) continue;
      const dx = body.x - x;
      const dy = body.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) continue;
      const falloff = 1 - dist / radius;
      const dirX = dist === 0 ? 0 : dx / dist;
      const dirY = dist === 0 ? -1 : dy / dist;
      // power is a velocity scale: a 1600-mass box takes power * invMass * 1000 px/s.
      const dv = power * falloff * body.invMass * 1000;
      wake(body);
      body.vx += dirX * dv;
      body.vy += dirY * dv - 0.35 * dv;
      body.angVel += (Math.random() - 0.5) * 6 * falloff;
    }
    for (let i = 0; i < 42; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 120 + Math.random() * 520;
      addParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        life: 0.5 + Math.random() * 0.7,
        maxLife: 1.2,
        size: 2 + Math.random() * 4,
        color: ['#f2c94c', '#e5534b', '#e8a33d', '#8b93a3'][i % 4],
        gravity: 500,
      });
    }
    chaos += 25;
  }

  function step(dt) {
    const h = dt / SUBSTEPS;
    for (let sub = 0; sub < SUBSTEPS; sub += 1) {
      // Integrate forces.
      for (const body of bodies) {
        if (body.removed || body.static) continue;
        if (!body.awake) continue;
        body.vy += GRAVITY * gravityScale * h;
        body.vx += wind * h;
        body.vx *= 0.999;
        body.vy *= 0.999;
        body.angVel *= 0.998;
      }
      // Contacts.
      const contacts = [];
      detectContacts(bodies, contacts);
      for (let iter = 0; iter < ITERATIONS; iter += 1) {
        for (const c of contacts) solveContact(c, iter === 0);
      }
      for (let iter = 0; iter < ITERATIONS; iter += 1) {
        for (const j of joints) {
          if (!j.broken) solveJoint(j, h);
        }
      }
      positionalCorrection(contacts);
      // Integrate positions; sleep the settled.
      for (const body of bodies) {
        if (body.removed || body.static) continue;
        if (!body.awake) continue;
        body.x += body.vx * h;
        body.y += body.vy * h;
        body.angle += body.angVel * h;
        // Walls and floor: hard bounds so nothing escapes the yard.
        const r = body.shape === SHAPE_CIRCLE ? body.r : Math.hypot(body.hw, body.hh);
        if (body.y - r > FIELD.height + 200 || body.x < -400 || body.x > FIELD.width + 400) {
          removeBody(body);
          continue;
        }
        const speed = Math.hypot(body.vx, body.vy);
        if (speed < 6 && Math.abs(body.angVel) < 0.06 && body.y > FIELD.groundY - 400) {
          body.sleep += 1;
          if (body.sleep > 45) {
            body.awake = false;
            body.vx = 0;
            body.vy = 0;
            body.angVel = 0;
          }
        } else {
          body.sleep = 0;
        }
        if (speed > 260) chaos += speed * h * 0.05;
      }
      // Particles.
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life -= h;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        p.vy += (p.gravity ?? 0) * h;
        p.x += p.vx * h;
        p.y += p.vy * h;
      }
    }
    // Drop removed bodies and broken joints.
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      if (bodies[i].removed) bodies.splice(i, 1);
    }
    for (let i = joints.length - 1; i >= 0; i -= 1) {
      if (joints[i].broken) joints.splice(i, 1);
    }
  }

  /** Point query: topmost body containing (x, y), or null. */
  function bodyAt(x, y) {
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      const b = bodies[i];
      if (b.removed || b.static) continue;
      if (b.shape === SHAPE_CIRCLE) {
        if (Math.hypot(x - b.x, y - b.y) <= b.r) return b;
      } else if (pointInBox(x, y, b)) {
        return b;
      }
    }
    return null;
  }

  return {
    bodies,
    joints,
    particles,
    addBody,
    addJoint,
    removeBody,
    addParticle,
    explode,
    step,
    bodyAt,
    wake,
    get gravityScale() {
      return gravityScale;
    },
    set gravityScale(v) {
      gravityScale = v;
    },
    get wind() {
      return wind;
    },
    set wind(v) {
      wind = v;
    },
    get chaos() {
      return Math.floor(chaos);
    },
    addChaos(v) {
      chaos += v;
    },
  };
}
