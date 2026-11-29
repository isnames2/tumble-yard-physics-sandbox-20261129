// The sandbox itself: what the player builds with, the preset structures, the tools'
// effects, and the little score that rewards smashing things. The physics engine owns
// motion; this file owns intent.
import { BODY, FIELD, TOOL } from './config.js';
import { createRandom, randomPick } from './random.js';
import { createBody, createJoint, createPhysics, SHAPE_BOX, SHAPE_CIRCLE } from './physics.js';

export const PRESET = {
  TOWER: 'tower',
  BRIDGE: 'bridge',
  DOMINOES: 'dominoes',
  CATAPULT: 'catapult',
  WRECKING: 'wrecking',
  PYRAMID: 'pyramid',
};

const BOX_COLORS = ['#e8a33d', '#e5534b', '#4fc3f7', '#6fce7c', '#b678e0', '#f2c94c'];
const BALL_COLORS = ['#e5534b', '#4fc3f7', '#6fce7c', '#f2c94c', '#ff8a5c'];

function groundBody() {
  return createBody({
    shape: SHAPE_BOX,
    x: FIELD.width / 2,
    y: FIELD.groundY + 28,
    hw: FIELD.width / 2 + 200,
    hh: 28,
    static: true,
    friction: 0.9,
    restitution: 0.1,
    color: '#3a2f28',
    kind: 'ground',
  });
}

function leftWall() {
  return createBody({
    shape: SHAPE_BOX,
    x: -30,
    y: FIELD.height / 2,
    hw: 30,
    hh: FIELD.height / 2,
    static: true,
    friction: 0.5,
    color: '#3a2f28',
    kind: 'wall',
  });
}

function rightWall() {
  return createBody({
    shape: SHAPE_BOX,
    x: FIELD.width + 30,
    y: FIELD.height / 2,
    hw: 30,
    hh: FIELD.height / 2,
    static: true,
    friction: 0.5,
    color: '#3a2f28',
    kind: 'wall',
  });
}

export function createWorld(random) {
  const physics = createPhysics();
  let tool = TOOL.DRAG;
  let paused = false;
  let soundOn = true;
  let ropeStart = null; // {x, y, body} while the rope tool waits for its second end
  let grabbed = null; // {body, lx, ly} while dragging
  let mouse = { x: FIELD.width / 2, y: 300, down: false };
  let spawnCount = 0;
  let smashed = 0; // bodies that fell off or were erased, for the stats line

  physics.addBody(groundBody());
  physics.addBody(leftWall());
  physics.addBody(rightWall());

  function reset() {
    for (const b of [...physics.bodies]) {
      if (!b.static) physics.removeBody(b);
    }
    for (const j of [...physics.joints]) j.broken = true;
    physics.particles.length = 0;
    ropeStart = null;
    grabbed = null;
    spawnCount = 0;
    smashed = 0;
  }

  function clearAll() {
    reset();
  }

  function spawnBox(x, y, size, color) {
    if (physics.bodies.length >= BODY.maxBodies) return null;
    const body = createBody({
      shape: SHAPE_BOX,
      x,
      y,
      hw: size / 2,
      hh: size / 2,
      angle: (random() - 0.5) * 0.12,
      color: color ?? randomPick(random, BOX_COLORS),
      dark: '#8a6d1f',
      kind: 'box',
    });
    physics.addBody(body);
    spawnCount += 1;
    return body;
  }

  function spawnBall(x, y, r, color) {
    if (physics.bodies.length >= BODY.maxBodies) return null;
    const body = createBody({
      shape: SHAPE_CIRCLE,
      x,
      y,
      r,
      restitution: BODY.ballRestitution,
      color: color ?? randomPick(random, BALL_COLORS),
      dark: '#8a2f2a',
      kind: 'ball',
    });
    physics.addBody(body);
    spawnCount += 1;
    return body;
  }

  function spawnPlank(x, y, length, angle) {
    if (physics.bodies.length >= BODY.maxBodies) return null;
    const body = createBody({
      shape: SHAPE_BOX,
      x,
      y,
      hw: length / 2,
      hh: 7,
      angle: angle ?? 0,
      density: BODY.plankDensity,
      color: '#c98a4b',
      dark: '#9a6830',
      kind: 'plank',
    });
    physics.addBody(body);
    spawnCount += 1;
    return body;
  }

  function spawnWheel(x, y, r) {
    if (physics.bodies.length >= BODY.maxBodies) return null;
    const body = createBody({
      shape: SHAPE_CIRCLE,
      x,
      y,
      r,
      density: BODY.wheelDensity,
      friction: 0.9,
      restitution: 0.2,
      color: '#4fc3f7',
      dark: '#2b8fc4',
      kind: 'wheel',
    });
    physics.addBody(body);
    spawnCount += 1;
    return body;
  }

  /** A rope between two points: a chain of small beads joined by distance joints. */
  function spawnRope(x1, y1, body1, x2, y2, body2) {
    const length = Math.hypot(x2 - x1, y2 - y1);
    const segments = Math.max(2, Math.min(24, Math.round(length / 26)));
    const beads = [];
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const bead = createBody({
        shape: SHAPE_CIRCLE,
        x: x1 + (x2 - x1) * t,
        y: y1 + (y2 - y1) * t,
        r: 4,
        density: 0.25,
        friction: 0.4,
        color: '#d8cdb4',
        dark: '#a89a7c',
        kind: 'bead',
      });
      physics.addBody(bead);
      beads.push(bead);
    }
    const link = (a, b) => {
      if (physics.joints.length >= BODY.maxJoints) return;
      physics.addJoint(createJoint(a, b, 0, 0, 0, 0, 26));
    };
    for (let i = 0; i < segments; i += 1) link(beads[i], beads[i + 1]);
    // Anchor the ends: to a body (at the grabbed point) or to the world point.
    const anchor = (bead, x, y, body) => {
      if (body) {
        const c = Math.cos(-body.angle);
        const s = Math.sin(-body.angle);
        const dx = x - body.x;
        const dy = y - body.y;
        const lx = dx * c - dy * s;
        const ly = dx * s + dy * c;
        physics.addJoint(createJoint(body, bead, lx, ly, 0, 0, 4));
      } else {
        physics.addJoint(createJoint(bead, null, 0, 0, x, y, 4));
      }
    };
    anchor(beads[0], x1, y1, body1);
    anchor(beads[segments], x2, y2, body2);
    spawnCount += 1;
    return beads;
  }

  /** Pin a body to the world at a point (or unpin it when already pinned). */
  function togglePin(body, x, y) {
    if (!body) return false;
    if (body.pinned) {
      for (const j of physics.joints) {
        if (j.a === body && j.b === null) j.broken = true;
      }
      body.pinned = false;
      return false;
    }
    const c = Math.cos(-body.angle);
    const s = Math.sin(-body.angle);
    const dx = x - body.x;
    const dy = y - body.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    physics.addJoint(createJoint(body, null, lx, ly, x, y, 0));
    body.pinned = true;
    physics.wake(body);
    return true;
  }

  function bomb(x, y) {
    physics.explode(x, y, 260, 340);
    physics.addChaos(25);
  }

  // ---- preset structures -------------------------------------------------

  function buildTower() {
    const cx = 640;
    const size = 40;
    const rows = 8;
    for (let row = 0; row < rows; row += 1) {
      const count = rows - row;
      const y = FIELD.groundY - size / 2 - row * size;
      for (let i = 0; i < count; i += 1) {
        const x = cx + (i - (count - 1) / 2) * size;
        const body = spawnBox(x, y, size - 2, BOX_COLORS[row % BOX_COLORS.length]);
        if (body) body.angle = 0;
      }
    }
    // A flag ball on top.
    spawnBall(cx, FIELD.groundY - rows * size - 30, 16, '#f2c94c');
  }

  function buildBridge() {
    const leftX = 90;
    const rightX = 440;
    const topY = 400;
    // Two support towers.
    for (const tx of [leftX, rightX]) {
      for (let row = 0; row < 5; row += 1) {
        const body = spawnBox(tx, FIELD.groundY - 20 - row * 40, 38, BOX_COLORS[row % 3]);
        if (body) body.angle = 0;
      }
    }
    // Plank deck hung by ropes from the tower tops.
    const planks = [];
    const n = 8;
    for (let i = 0; i < n; i += 1) {
      const x = leftX + ((rightX - leftX) * (i + 0.5)) / n;
      const plank = spawnPlank(x, topY, (rightX - leftX) / n + 4, 0);
      if (plank) {
        plank.angle = 0;
        planks.push(plank);
      }
    }
    // Link neighbouring planks at their touching ends, so the deck holds together.
    for (let i = 0; i < planks.length - 1; i += 1) {
      physics.addJoint(
        createJoint(planks[i], planks[i + 1], planks[i].hw, 0, -planks[i + 1].hw, 0, 2),
      );
    }
    // Hang the deck ends from the towers, and its middle from a centre post, so the
    // deck stays a bridge instead of sagging to the ground.
    const hang = (plank, tx, topYAnchor) => {
      if (!plank) return;
      spawnRope(tx, topYAnchor, null, plank.x, plank.y, plank);
    };
    hang(planks[0], leftX, FIELD.groundY - 5 * 40);
    hang(planks[planks.length - 1], rightX, FIELD.groundY - 5 * 40);
    const midX = (leftX + rightX) / 2;
    for (let row = 0; row < 3; row += 1) {
      const body = spawnBox(midX, FIELD.groundY - 20 - row * 40, 38, '#8b93a3');
      if (body) body.angle = 0;
    }
    hang(planks[Math.floor(planks.length / 2)], midX, FIELD.groundY - 3 * 40);
    // A ball to roll across.
    spawnBall(leftX + 60, topY - 60, 18, '#e5534b');
  }

  function buildDominoes() {
    const startX = 880;
    const gap = 44;
    for (let i = 0; i < 9; i += 1) {
      const body = createBody({
        shape: SHAPE_BOX,
        x: startX + i * gap,
        y: FIELD.groundY - 34,
        hw: 7,
        hh: 34,
        angle: 0,
        density: 0.9,
        color: i === 0 ? '#e5534b' : '#f2c94c',
        dark: '#8a6d1f',
        kind: 'plank',
      });
      physics.addBody(body);
      spawnCount += 1;
    }
    // The pusher ball, already rolling in.
    const ball = spawnBall(830, FIELD.groundY - 18, 18, '#4fc3f7');
    if (ball) ball.vx = 260;
  }

  function buildCatapult() {
    // Fulcrum + long arm pinned at its middle, a heavy ball on one end.
    const fulcrum = spawnBox(420, FIELD.groundY - 30, 60, '#8b93a3');
    if (fulcrum) fulcrum.angle = 0;
    const arm = spawnPlank(420, FIELD.groundY - 110, 340, -0.18);
    if (arm) {
      arm.angle = -0.18;
      physics.addJoint(createJoint(arm, null, 0, 0, 420, FIELD.groundY - 110, 0));
      arm.pinned = true;
    }
    const weight = spawnBall(300, FIELD.groundY - 170, 26, '#e5534b');
    if (weight) weight.vy = 40;
    const payload = spawnBall(560, FIELD.groundY - 200, 15, '#6fce7c');
    if (payload) payload.vx = 0;
  }

  function buildWrecking() {
    // A crane mast (two columns, so it stands straight), a jib pinned flat at two
    // points, and a heavy ball on a chain, swinging at a tower.
    const mastX = 200;
    for (const mx of [mastX - 22, mastX + 22]) {
      for (let row = 0; row < 8; row += 1) {
        const body = spawnBox(mx, FIELD.groundY - 22 - row * 44, 42, '#8b93a3');
        if (body) body.angle = 0;
      }
    }
    const tipY = FIELD.groundY - 8 * 44 - 10;
    const jib = spawnPlank(mastX + 130, tipY, 300, 0);
    if (jib) {
      jib.angle = 0;
      // Two pins hold the jib level; one pin alone would let it swing down.
      physics.addJoint(createJoint(jib, null, -130, 0, mastX, tipY, 0));
      physics.addJoint(createJoint(jib, null, -70, 0, mastX + 60, tipY, 0));
      jib.pinned = true;
    }
    // Chain from the jib tip down to the ball. A shorter chain puts the ball's arc
    // across the tower's upper rows, where a hit topples the most.
    const tipX = mastX + 260;
    const ball = spawnBall(tipX, tipY + 170, 34, '#22242c');
    if (ball) {
      ball.vx = 60;
      spawnRope(tipX, tipY, null, ball.x, ball.y - 20, ball);
    }
    buildTower();
  }

  function buildPyramid() {
    const cx = 640;
    const r = 20;
    const rows = 8;
    for (let row = 0; row < rows; row += 1) {
      const count = rows - row;
      const y = FIELD.groundY - r - row * r * 1.72;
      for (let i = 0; i < count; i += 1) {
        const x = cx + (i - (count - 1) / 2) * r * 2.05;
        spawnBall(x, y, r - 1);
      }
    }
  }

  function buildPreset(name) {
    if (name === PRESET.TOWER) buildTower();
    else if (name === PRESET.BRIDGE) buildBridge();
    else if (name === PRESET.DOMINOES) buildDominoes();
    else if (name === PRESET.CATAPULT) buildCatapult();
    else if (name === PRESET.WRECKING) buildWrecking();
    else if (name === PRESET.PYRAMID) buildPyramid();
  }

  // ---- tools --------------------------------------------------------------

  function setTool(next) {
    tool = next;
    ropeStart = null;
    grabbed = null;
  }

  function press(x, y) {
    mouse.x = x;
    mouse.y = y;
    mouse.down = true;
    if (tool === TOOL.DRAG) {
      const body = physics.bodyAt(x, y);
      if (body) {
        const c = Math.cos(-body.angle);
        const s = Math.sin(-body.angle);
        const dx = x - body.x;
        const dy = y - body.y;
        grabbed = { body, lx: dx * c - dy * s, ly: dx * s + dy * c };
        physics.wake(body);
      }
    } else if (tool === TOOL.BOX) {
      spawnBox(x, y, 44 + random() * 20);
    } else if (tool === TOOL.BALL) {
      spawnBall(x, y, 14 + random() * 14);
    } else if (tool === TOOL.PLANK) {
      spawnPlank(x, y, 110 + random() * 60, (random() - 0.5) * 0.6);
    } else if (tool === TOOL.WHEEL) {
      spawnWheel(x, y, 24 + random() * 10);
    } else if (tool === TOOL.ROPE) {
      const body = physics.bodyAt(x, y);
      if (!ropeStart) {
        ropeStart = { x, y, body };
      } else {
        if (Math.hypot(x - ropeStart.x, y - ropeStart.y) > 30) {
          spawnRope(ropeStart.x, ropeStart.y, ropeStart.body, x, y, body);
        }
        ropeStart = null;
      }
    } else if (tool === TOOL.PIN) {
      const body = physics.bodyAt(x, y);
      if (body) togglePin(body, x, y);
    } else if (tool === TOOL.BOMB) {
      bomb(x, y);
    } else if (tool === TOOL.ERASE) {
      const body = physics.bodyAt(x, y);
      if (body) {
        physics.removeBody(body);
        smashed += 1;
      }
    }
  }

  function move(x, y) {
    mouse.x = x;
    mouse.y = y;
  }

  function release() {
    mouse.down = false;
    grabbed = null;
  }

  // ---- stepping -----------------------------------------------------------

  function step(dt) {
    if (paused) return;
    // The mouse spring: pull the grabbed body toward the pointer.
    if (grabbed && mouse.down) {
      const { body, lx, ly } = grabbed;
      if (body.removed) {
        grabbed = null;
      } else {
        const c = Math.cos(body.angle);
        const s = Math.sin(body.angle);
        const px = body.x + lx * c - ly * s;
        const py = body.y + lx * s + ly * c;
        // A stiff, damped spring: the grabbed point chases the pointer.
        const stiffness = 900;
        const damping = 18;
        body.vx += ((mouse.x - px) * stiffness - body.vx * damping) * dt;
        body.vy += ((mouse.y - py) * stiffness - body.vy * damping) * dt;
        physics.wake(body);
      }
    }
    physics.step(dt);
  }

  function stats() {
    return {
      bodies: physics.bodies.filter((b) => !b.static).length,
      joints: physics.joints.length,
      particles: physics.particles.length,
      chaos: physics.chaos,
      spawned: spawnCount,
      smashed,
    };
  }

  return {
    physics,
    reset,
    clearAll,
    spawnBox,
    spawnBall,
    spawnPlank,
    spawnWheel,
    spawnRope,
    togglePin,
    bomb,
    buildPreset,
    setTool,
    press,
    move,
    release,
    step,
    stats,
    get tool() {
      return tool;
    },
    get paused() {
      return paused;
    },
    set paused(v) {
      paused = v;
    },
    get soundOn() {
      return soundOn;
    },
    set soundOn(v) {
      soundOn = v;
    },
    get ropeStart() {
      return ropeStart;
    },
    get mouse() {
      return mouse;
    },
    get grabbed() {
      return grabbed;
    },
  };
}
