// The channel's own tenants: a small school of blocky fish that ride the flood. While the water is
// up they swim the channel and the shallows, and now and then one breaks the surface in a short
// leap with a splash and a soft sound; as the water falls they are gone, dug into the deep until
// the sea climbs again. Scenery only: seeded from the world's seed, no new textures, nothing here
// ever touches a block — the reverse of the shore crabs.
import { AIR, SEA, WORLD } from './config.js';
import { createRandom } from './random.js';

const { sx, sz } = WORLD;
const COUNT = 6;
const SHOW_AT = SEA.low + 1.1;   // water this high: the school comes out
const HIDE_AT = SEA.low + 0.55;  // water this low: they are gone again
const MIN_DEPTH = 0.9;           // a fish needs at least this much water under it

/** Yaw for a horizontal direction. */
function yawFor(dx, dz) {
  if (Math.abs(dx) < 1e-6 && Math.abs(dz) < 1e-6) return 0;
  return Math.atan2(dx, dz);
}

export function createFish(THREE, scene, world, { seed, audio, effects }) {
  const baseSeed = seed | 0;
  let spawnRand = createRandom(baseSeed ^ 0xf1573a);

  const bodyMat = new THREE.MeshLambertMaterial({ color: 0x3a7fa8 });
  const bellyMat = new THREE.MeshLambertMaterial({ color: 0x9fcfe0 });
  const finMat = new THREE.MeshLambertMaterial({ color: 0x2c6284 });
  const eyeMat = new THREE.MeshLambertMaterial({ color: 0x101418 });

  const bodyGeo = new THREE.BoxGeometry(0.5, 0.22, 0.2);
  const bellyGeo = new THREE.BoxGeometry(0.34, 0.12, 0.18);
  const tailGeo = new THREE.BoxGeometry(0.18, 0.16, 0.06);
  const finGeo = new THREE.BoxGeometry(0.12, 0.05, 0.16);
  const eyeGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);

  function buildFish() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0;
    const belly = new THREE.Mesh(bellyGeo, bellyMat);
    belly.position.set(0.04, -0.06, 0);
    const tail = new THREE.Mesh(tailGeo, finMat);
    tail.position.set(-0.3, 0, 0);
    const topFin = new THREE.Mesh(finGeo, finMat);
    topFin.position.set(0.05, 0.13, 0);
    const sideFin = new THREE.Mesh(finGeo, finMat);
    sideFin.position.set(0.1, -0.02, 0.12);
    sideFin.rotation.x = Math.PI / 2;
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(0.18, 0.05, 0.07);
    group.add(body, belly, tail, topFin, sideFin, eye);
    group.visible = false;
    scene.add(group);
    return { group, tail, topFin, sideFin };
  }

  const fish = [];
  for (let i = 0; i < COUNT; i += 1) {
    const mesh = buildFish();
    fish.push({
      ...mesh,
      active: false,
      x: 0, y: 0, z: 0,
      vx: 0, vz: 0,
      yaw: 0, yawTarget: 0,
      phase: spawnRand() * Math.PI * 2,
      gait: 0.9 + spawnRand() * 0.4,
      brain: createRandom(baseSeed ^ (0x7f13 + i * 4211)),
      leap: null,
      leapTimer: 2 + spawnRand() * 5,
      tailPhase: spawnRand() * Math.PI * 2,
    });
  }
  let populated = false;

  function depthAt(x, z, waterLevel) {
    const top = world.topSolid(Math.floor(x), Math.floor(z));
    return waterLevel - (top + 1);
  }

  function findSpawn(waterLevel) {
    for (let tries = 0; tries < 500; tries += 1) {
      const x = 3 + Math.floor(spawnRand() * (sx - 6));
      const z = 3 + Math.floor(spawnRand() * (sz - 6));
      const d = depthAt(x + 0.5, z + 0.5, waterLevel);
      if (d < MIN_DEPTH || d > 6) continue;
      // avoid land columns too close
      let landNear = false;
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        if (depthAt(x+dx+0.5, z+dz+0.5, waterLevel) < 0.4) landNear = true;
      }
      if (!landNear) continue;
      if (fish.some((f) => f.active && Math.hypot(f.x - x - 0.5, f.z - z - 0.5) < 2.2)) continue;
      return { x: x + 0.5, z: z + 0.5 };
    }
    return null;
  }

  function spawnAll(waterLevel) {
    let placed = 0;
    for (let i = 0; i < COUNT; i += 1) {
      const spot = findSpawn(waterLevel);
      if (!spot) {
        fish[i].active = false;
        fish[i].group.visible = false;
        continue;
      }
      const f = fish[i];
      f.active = true;
      f.x = spot.x;
      f.z = spot.z;
      f.y = waterLevel - 0.4;
      f.vx = (f.brain() - 0.5) * 1.2;
      f.vz = (f.brain() - 0.5) * 1.2;
      f.yaw = yawFor(f.vx, f.vz);
      f.yawTarget = f.yaw;
      f.group.position.set(f.x, f.y, f.z);
      f.group.rotation.set(0, f.yaw, 0);
      f.group.visible = true;
      f.leap = null;
      f.leapTimer = 3 + f.brain() * 6;
      placed += 1;
    }
    populated = placed > 0;
    return populated;
  }

  function hideAll() {
    for (const f of fish) {
      f.active = false;
      f.group.visible = false;
      f.leap = null;
    }
    populated = false;
  }

  function startLeap(f, waterLevel) {
    const speed = 1.1 + f.brain() * 0.6;
    const dir = Math.hypot(f.vx, f.vz) > 0.1 ? 1 : 0;
    const nvx = dir ? f.vx / Math.hypot(f.vx, f.vz) * speed : (f.brain() - 0.5) * speed;
    const nvz = dir ? f.vz / Math.hypot(f.vx, f.vz) * speed : (f.brain() - 0.5) * speed;
    f.leap = {
      t: 0,
      dur: 0.8 + f.brain() * 0.3,
      x0: f.x,
      z0: f.z,
      vx: nvx,
      vz: nvz,
      yBase: waterLevel - 0.4,
      peak: 1.35 + f.brain() * 0.5,
      splashed: false,
    };
    f.vx = nvx;
    f.vz = nvz;
  }

  function step(f, dt, waterLevel) {
    if (!f.active) return;
    if (f.leap) {
      const L = f.leap;
      L.t += dt;
      const u = Math.min(1, L.t / L.dur);
      f.x = L.x0 + L.vx * L.t;
      f.z = L.z0 + L.vz * L.t;
      f.y = L.yBase + L.peak * 4 * u * (1 - u);
      f.group.position.set(f.x, f.y, f.z);
      f.yawTarget = yawFor(L.vx, L.vz);
      // tail wiggle in air
      f.tailPhase += dt * 14;
      f.tail.rotation.y = Math.sin(f.tailPhase) * 0.6;
      if (u >= 1) {
        // re-enter water
        f.leap = null;
        f.y = waterLevel - 0.4;
        f.x = Math.max(2, Math.min(sx - 2, f.x));
        f.z = Math.max(2, Math.min(sz - 2, f.z));
        f.group.position.set(f.x, f.y, f.z);
        if (effects && typeof effects.splash === 'function') effects.splash(f.x, waterLevel + 0.1, f.z, 0.4);
        if (audio && typeof audio.splash === 'function' && Math.random() < 0.5) audio.splash();
        f.leapTimer = 4 + f.brain() * 7;
      }
      return;
    }

    // swim
    f.leapTimer -= dt;
    if (f.leapTimer <= 0) {
      startLeap(f, waterLevel);
      return;
    }

    // wander
    f.vx += (f.brain() - 0.5) * 0.6 * dt;
    f.vz += (f.brain() - 0.5) * 0.6 * dt;
    // turn away from shallow/land
    const nx = f.x + f.vx * dt * 2;
    const nz = f.z + f.vz * dt * 2;
    if (depthAt(nx, nz, waterLevel) < MIN_DEPTH) {
      f.vx = -f.vx * 0.6 + (f.brain() - 0.5) * 0.4;
      f.vz = -f.vz * 0.6 + (f.brain() - 0.5) * 0.4;
    }
    const sp = Math.hypot(f.vx, f.vz);
    const maxSp = 1.3 * f.gait;
    if (sp > maxSp) { f.vx *= maxSp / sp; f.vz *= maxSp / sp; }
    f.x += f.vx * dt;
    f.z += f.vz * dt;
    f.x = Math.max(2, Math.min(sx - 2, f.x));
    f.z = Math.max(2, Math.min(sz - 2, f.z));
    f.y = waterLevel - 0.4 + Math.sin(f.phase) * 0.12;
    f.phase += dt * 3.5;
    f.group.position.set(f.x, f.y, f.z);
    f.yawTarget = yawFor(f.vx, f.vz);
    // tail wiggle
    f.tailPhase += dt * (sp > 0.3 ? 12 : 4);
    f.tail.rotation.y = Math.sin(f.tailPhase) * (sp > 0.3 ? 0.5 : 0.15);
    // turn
    let turn = f.yawTarget - f.yaw;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    f.yaw += turn * Math.min(1, dt * 8);
    f.group.rotation.y = f.yaw;
  }

  function animate(f, dt) {
    if (!f.active) return;
    f.group.rotation.z = Math.sin(f.phase * 1.7) * 0.06;
  }

  function update(dt, waterLevel) {
    if (waterLevel <= HIDE_AT) {
      if (populated) hideAll();
      return;
    }
    if (!populated) {
      if (waterLevel < SHOW_AT) return;
      if (!spawnAll(waterLevel)) return;
    }
    for (const f of fish) step(f, dt, waterLevel);
    for (const f of fish) animate(f, dt);
  }

  function reset() {
    hideAll();
    spawnRand = createRandom(baseSeed ^ 0xf1573a);
  }

  /** Stage 2-3 fish mid-leap for a screenshot. cells: array of {x,z}. */
  function stage(cells) {
    hideAll();
    const wl = world ? null : null;
    // water level is read from game state by caller; use SEA.high default-ish. We'll set y relative to a high tide.
    const waterLevel = SEA.high;
    cells.slice(0, COUNT).forEach((cell, i) => {
      const f = fish[i];
      f.active = true;
      f.x = cell.x + 0.5;
      f.z = cell.z + 0.5;
      // mid-leap: airborne
      const L = {
        t: 0.35,
        dur: 1.0,
        x0: f.x - 0.6,
        z0: f.z - 0.3,
        vx: 1.0,
        vz: 0.6,
        yBase: waterLevel - 0.4,
        peak: 1.5,
        splashed: true,
      };
      f.leap = L;
      // position mid-arc
      const u = L.t / L.dur;
      f.x = L.x0 + L.vx * L.t;
      f.z = L.z0 + L.vz * L.t;
      f.y = L.yBase + L.peak * 4 * u * (1 - u);
      f.vx = L.vx;
      f.vz = L.vz;
      f.yaw = yawFor(L.vx, L.vz);
      f.yawTarget = f.yaw;
      f.group.position.set(f.x, f.y, f.z);
      f.group.rotation.set(0, f.yaw, 0);
      f.group.visible = true;
      f.leapTimer = 99;
    });
    populated = cells.length > 0;
  }

  function nearPlayer(pos, range = 7) {
    for (const f of fish) {
      if (!f.active) continue;
      if (Math.hypot(f.x - pos.x, f.z - pos.z) < range) return true;
    }
    return false;
  }

  return { update, reset, stage, nearPlayer, fish };
}
