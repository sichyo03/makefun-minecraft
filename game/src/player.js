// The first-person body: walking, buoyant swimming, gravity and voxel collision, mouse look with a
// little head-bob, the camera it drives, and the short voxel ray its mining and placing reach along.
import { PLAYER, SEA, WATER, WORLD } from './config.js';
import { raycastVoxel } from './world.js';

export function createPlayer(THREE) {
  const pos = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const p = {
    pos,
    vel,
    yaw: 0,
    pitch: 0,
    onGround: false,
    inWater: false,
    headUnder: false,
    deep: false,
    bob: 0,
    splash: false,
    splashPower: 0,
    splashCooldown: 0,
    swim: false,
    stroke: 0,
  };

  function blocked(world, x, y, z) {
    const r = PLAYER.radius;
    const h = PLAYER.height;
    const x0 = Math.floor(x - r);
    const x1 = Math.floor(x + r - 1e-6);
    const y0 = Math.floor(y + 0.001);
    const y1 = Math.floor(y + h - 1e-6);
    const z0 = Math.floor(z - r);
    const z1 = Math.floor(z + r - 1e-6);
    for (let bx = x0; bx <= x1; bx += 1) {
      for (let by = y0; by <= y1; by += 1) {
        for (let bz = z0; bz <= z1; bz += 1) {
          if (world.solidAt(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  function moveAxis(world, axis, amount, stepUp = 1.02) {
    if (amount === 0) return;
    const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.14));
    const step = amount / steps;
    for (let i = 0; i < steps; i += 1) {
      const nx = pos.x + (axis === 'x' ? step : 0);
      const ny = pos.y + (axis === 'y' ? step : 0);
      const nz = pos.z + (axis === 'z' ? step : 0);
      if (!blocked(world, nx, ny, nz)) {
        pos[axis] += step;
        continue;
      }
      if (axis === 'y') {
        if (step < 0) p.onGround = true;
        vel.y = 0;
        return;
      }
      // A one-block ledge is stepped onto rather than stopping the walk — and a swimmer kicking at
      // a bank climbs a taller shelf, so a jump out of the water catches the shore it is pushed at.
      if ((p.onGround || p.inWater) && !blocked(world, nx, pos.y + stepUp, nz) && !blocked(world, pos.x, pos.y + stepUp, pos.z)) {
        pos.y += stepUp;
        pos[axis] += step;
        continue;
      }
      vel[axis] = 0;
      return;
    }
  }

  /** One physics step. `controls` is { forward, right, jump, sprint }. */
  function update(dt, controls, world, waterLevel) {
    p.splash = false;
    p.splashPower = 0;
    p.swim = false;
    p.splashCooldown = Math.max(0, p.splashCooldown - dt);
    const wasInWater = p.inWater;
    const forward = controls.forward || 0;
    const right = controls.right || 0;
    const len = Math.hypot(forward, right);
    let wishX = 0;
    let wishZ = 0;
    if (len > 0.01) {
      const fx = -Math.sin(p.yaw);
      const fz = -Math.cos(p.yaw);
      const rx = Math.cos(p.yaw);
      const rz = -Math.sin(p.yaw);
      wishX = (fx * forward + rx * right) / len;
      wishZ = (fz * forward + rz * right) / len;
    }

    const torsoY = Math.floor(pos.y + 0.9);
    p.inWater = pos.y < waterLevel - 0.08 && !world.solidAt(Math.floor(pos.x), torsoY, Math.floor(pos.z));
    p.headUnder = pos.y + PLAYER.eye < waterLevel - 0.04;
    p.deep = waterLevel - pos.y > 3.0;

    const speed = PLAYER.speed * (p.inWater ? WATER.swimSpeed : 1) * (controls.sprint && !p.inWater ? PLAYER.sprint / PLAYER.speed : 1);
    const accel = Math.min(1, (p.onGround || p.inWater ? 14 : 4.5) * dt);
    vel.x += (wishX * speed - vel.x) * accel;
    vel.z += (wishZ * speed - vel.z) * accel;

    if (p.inWater) {
      // Buoyancy: the sea lifts a body until its face clears the water and holds it there. The
      // deeper the body is carried down, the more firmly the water brings it back, but the rise is
      // slow and heavy. A held jump kicks upward, which is how a swimmer climbs out onto a bank.
      const floatY = waterLevel - WATER.floatDepth;
      const rise = Math.max(-WATER.rise, Math.min(WATER.rise, (floatY - pos.y) * WATER.drift));
      const target = controls.jump ? WATER.rise + WATER.kick : rise;
      vel.y += (target - vel.y) * Math.min(1, (controls.jump ? 6 : 9) * dt);
      vel.y = Math.max(-WATER.rise, Math.min(vel.y, WATER.rise + WATER.kick + 0.6));
    } else {
      vel.y -= PLAYER.gravity * dt;
      if (controls.jump && p.onGround) {
        vel.y = PLAYER.jump;
        p.onGround = false;
      }
    }
    vel.y = Math.max(vel.y, -34);
    const fallSpeed = vel.y;
    const stepUp = p.inWater && controls.jump ? 1.58 : 1.02;

    p.onGround = false;
    moveAxis(world, 'y', vel.y * dt);
    moveAxis(world, 'x', vel.x * dt, stepUp);
    moveAxis(world, 'z', vel.z * dt, stepUp);

    const r = PLAYER.radius;
    pos.x = Math.min(WORLD.sx - r - 0.6, Math.max(r + 0.6, pos.x));
    pos.z = Math.min(WORLD.sz - r - 0.6, Math.max(r + 0.6, pos.z));
    if (pos.y < 0.4) pos.y = 0.4;

    // Entering the water: spray and a splash, sized by how hard the body came down. A short
    // cooldown keeps a swimmer bobbing at the surface from splashing on every hop.
    if (!wasInWater && p.inWater && p.splashCooldown <= 0) {
      p.splash = true;
      p.splashPower = Math.max(0.3, Math.min(1, -fallSpeed / 16));
      p.splashCooldown = 0.6;
    }

    const pace = Math.hypot(vel.x, vel.z);
    if (p.onGround && pace > 0.8 && !p.inWater) {
      p.bob += dt * (6 + pace * 0.55);
    } else {
      p.bob *= Math.pow(0.02, dt);
    }

    // A swimmer's wake: a small stroke of spray every so often while moving through open water.
    if (p.inWater && pace > 1.0) {
      p.stroke += dt * (0.7 + pace * 0.4);
      if (p.stroke >= 1) {
        p.stroke = 0;
        p.swim = true;
      }
    } else {
      p.stroke = Math.max(0, p.stroke - dt);
    }
  }

  function spawn(world) {
    const forge = world.state.islands?.[0] ?? { x: (WORLD.sx - 1) / 2, z: (WORLD.sz - 1) / 2, r: 16 };
    const camp = world.state.camp;
    // Face the drift camp across the channel: the crossing is the first thing a new forge sees.
    const toward = camp ? Math.atan2(camp.z - forge.z, camp.x - forge.x) : -0.9;
    let spot = null;
    for (let i = 0; i < 140 && !spot; i += 1) {
      const angle = toward + (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 0.14;
      const radius = forge.r * (0.66 + (i % 5) * 0.06);
      const x = Math.round(forge.x + Math.cos(angle) * radius);
      const z = Math.round(forge.z + Math.sin(angle) * radius);
      const h = world.topSolid(x, z);
      if (h >= SEA.low + 1 && h <= SEA.low + 5) spot = { x, z, h };
    }
    if (!spot) {
      const x = Math.round(forge.x);
      const z = Math.round(forge.z) + 8;
      spot = { x, z, h: world.topSolid(x, z) };
    }
    pos.set(spot.x + 0.5, spot.h + 1.02, spot.z + 0.5);
    vel.set(0, 0, 0);
    p.yaw = camp
      ? Math.atan2(-(camp.x - pos.x), -(camp.z - pos.z))
      : Math.atan2(-(forge.x - pos.x), -(forge.z - pos.z));
    p.pitch = 0.04;
    p.onGround = false;
    p.inWater = false;
    p.headUnder = false;
    p.deep = false;
    p.bob = 0;
    p.splash = false;
    p.splashPower = 0;
    p.splashCooldown = 0;
    p.swim = false;
    p.stroke = 0;
  }

  function applyCamera(camera) {
    camera.rotation.order = 'YXZ';
    camera.position.set(pos.x, pos.y + PLAYER.eye + Math.sin(p.bob) * 0.05, pos.z);
    camera.rotation.set(p.pitch, p.yaw, 0);
  }

  function look(dx, dy) {
    p.yaw -= dx * 0.0022;
    p.pitch -= dy * 0.0022;
    p.pitch = Math.max(-1.52, Math.min(1.52, p.pitch));
  }

  function sight() {
    const cp = Math.cos(p.pitch);
    return {
      x: -Math.sin(p.yaw) * cp,
      y: Math.sin(p.pitch),
      z: -Math.cos(p.yaw) * cp,
    };
  }

  function pick(world) {
    const eye = { x: pos.x, y: pos.y + PLAYER.eye, z: pos.z };
    return raycastVoxel(world, eye, sight(), PLAYER.reach);
  }

  function overlapsCell(x, y, z) {
    const r = PLAYER.radius;
    return (
      x + 1 > pos.x - r &&
      x < pos.x + r &&
      y + 1 > pos.y &&
      y < pos.y + PLAYER.height &&
      z + 1 > pos.z - r &&
      z < pos.z + r
    );
  }

  return { ...p, pos, vel, state: p, spawn, update, applyCamera, look, sight, pick, overlapsCell, blocked };
}
