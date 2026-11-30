// The shore's own tenants: a handful of small blocky crabs that ride the ebb. At low water they pick
// over the wet sand near the waterline, scuttling sideways in a slow wander; as the flood climbs they
// give ground uphill, and by high water they are gone, dug in until the sea draws back. Scenery only:
// seeded from the world's seed, no new textures, and nothing here ever touches a block.
import { AIR, BLOCKS, SEA, WORLD } from './config.js';
import { createRandom } from './random.js';

const { sx, sz } = WORLD;
const COUNT = 7;
const HIDE_BELOW = 0.55; // sea this far under the tide's high line: the crabs are gone
const RETURN_AT = SEA.low + 0.85; // the ebb has bared the wet sand again: they come out
const FLEE_MARGIN = 0.55; // sea this close under its feet and a crab gives ground uphill
const CATCH = 0.12; // water this far over its feet and the crab is under the flood

/** The body runs across its road: local +x is the way a crab walks, so its face is quartered round. */
function yawFor(dx, dz) {
  if (dx > 0) return 0;
  if (dx < 0) return Math.PI;
  return dz > 0 ? -Math.PI / 2 : Math.PI / 2;
}

export function createCrabs(THREE, scene, world, { seed }) {
  const baseSeed = seed | 0;
  let spawnRand = createRandom(baseSeed ^ 0x0c7ab5);

  // One shell, one ridge, pale claws and dark eyes, all boxes: the same blocky grammar as the world.
  const shellMat = new THREE.MeshLambertMaterial({ color: 0xa8593a });
  const ridgeMat = new THREE.MeshLambertMaterial({ color: 0xc9714a });
  const clawMat = new THREE.MeshLambertMaterial({ color: 0xe2cfa8 });
  const eyeMat = new THREE.MeshLambertMaterial({ color: 0x1b1714 });

  const bodyGeo = new THREE.BoxGeometry(0.46, 0.15, 0.3);
  const ridgeGeo = new THREE.BoxGeometry(0.3, 0.07, 0.2);
  const clawGeo = new THREE.BoxGeometry(0.13, 0.11, 0.15);
  const eyeGeo = new THREE.BoxGeometry(0.055, 0.085, 0.055);
  const legGeo = new THREE.BoxGeometry(0.58, 0.045, 0.05);

  function buildCrab() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, shellMat);
    body.position.y = 0.16;
    const ridge = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridge.position.y = 0.255;
    const claws = [];
    const legs = [];
    for (const side of [-1, 1]) {
      const claw = new THREE.Mesh(clawGeo, clawMat);
      claw.position.set(side * 0.17, 0.15, 0.215);
      group.add(claw);
      claws.push(claw);
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(side * 0.085, 0.29, 0.13);
      group.add(eye);
      const leg = new THREE.Mesh(legGeo, shellMat);
      leg.position.set(0, 0.065, side * 0.085);
      group.add(leg);
      legs.push(leg);
    }
    group.add(body);
    group.add(ridge);
    group.visible = false;
    scene.add(group);
    return { group, claws, legs };
  }

  const crabs = [];
  for (let i = 0; i < COUNT; i += 1) {
    const mesh = buildCrab();
    crabs.push({
      ...mesh,
      active: false,
      x: 0, y: 0, z: 0,
      cx: 0, cz: 0,
      tx: 0, tz: 0, ty: 0,
      y0: 0,
      t: 1,
      pause: 0,
      dirX: 0, dirZ: 1,
      yaw: 0, yawTarget: 0,
      fleeing: false,
      phase: spawnRand() * Math.PI * 2,
      gait: 0.86 + spawnRand() * 0.36,
      brain: createRandom(baseSeed ^ (0x9e37 + i * 7919)),
    });
  }
  let populated = false;

  function place(crab, x, z, y) {
    crab.active = true;
    crab.cx = x;
    crab.cz = z;
    crab.tx = x;
    crab.tz = z;
    crab.x = x + 0.5;
    crab.z = z + 0.5;
    crab.y = y;
    crab.y0 = y;
    crab.ty = y;
    crab.t = 1;
    crab.pause = 0.15 + crab.brain() * 0.85;
    crab.dirX = 0;
    crab.dirZ = 1;
    crab.yaw = yawFor(0, 1);
    crab.yawTarget = crab.yaw;
    crab.group.position.set(crab.x, y, crab.z);
    crab.group.rotation.set(0, crab.yaw, 0);
    crab.group.visible = true;
  }

  /** A wet-sand cell at the low-water line, within reach of open water, clear of the other crabs. */
  function findSpawn(island, spacing) {
    for (let tries = 0; tries < 420; tries += 1) {
      const angle = spawnRand() * Math.PI * 2;
      const radius = island.r * (0.5 + spawnRand() * 1.0);
      const x = Math.round(island.x + Math.cos(angle) * radius);
      const z = Math.round(island.z + Math.sin(angle) * radius);
      if (x < 3 || z < 3 || x > sx - 4 || z > sz - 4) continue;
      const top = world.topSolid(x, z);
      const y = top + 1;
      if (y < SEA.low + 0.1 || y > SEA.low + 2.4) continue;
      if (world.get(x, y, z) !== AIR) continue;
      if (!BLOCKS[world.get(x, top, z)].erodable) continue;
      let shore = false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (world.topSolid(x + dx, z + dz) + 1 <= SEA.low) shore = true;
      }
      if (!shore) continue;
      if (island.id === 'drift' && Math.hypot(x - world.state.camp.x, z - world.state.camp.z) < 5) continue;
      if (crabs.some((c) => c.active && Math.hypot(c.x - x - 0.5, c.z - z - 0.5) < spacing)) continue;
      return { x, z, y };
    }
    return null;
  }

  function spawnAll() {
    const islands = world.state.islands;
    let placed = 0;
    for (let i = 0; i < COUNT; i += 1) {
      const spot = findSpawn(islands[i % 2], 2.6);
      if (!spot) {
        crabs[i].active = false;
        crabs[i].group.visible = false;
        continue;
      }
      place(crabs[i], spot.x, spot.z, spot.y);
      placed += 1;
    }
    populated = placed > 0;
    return populated;
  }

  function hideAll() {
    for (const crab of crabs) {
      crab.active = false;
      crab.group.visible = false;
    }
    populated = false;
  }

  /**
   * The crab's next cell: the highest dry step within one block when the sea is coming, otherwise a
   * sideways scuttle that mostly keeps its current road and turns rather than doubles back.
   */
  function chooseNext(crab, waterLevel, fleeing) {
    const options = [];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = crab.cx + dx;
      const nz = crab.cz + dz;
      if (nx < 2 || nz < 2 || nx > sx - 3 || nz > sz - 3) continue;
      const ny = world.topSolid(nx, nz) + 1;
      if (world.get(nx, ny, nz) !== AIR) continue;
      if (ny > crab.y + 1.02) continue;
      if (ny < crab.y - 2.2) continue;
      if (ny <= waterLevel + 0.08) continue;
      options.push({ dx, dz, ny });
    }
    if (options.length === 0) return null;
    if (fleeing) {
      let best = options[0];
      for (const option of options) {
        if (option.ny > best.ny || (option.ny === best.ny && crab.brain() < 0.5)) best = option;
      }
      return best;
    }
    const forward = options.find((o) => o.dx === crab.dirX && o.dz === crab.dirZ);
    const choices = options.filter((o) => o.dx !== -crab.dirX || o.dz !== -crab.dirZ);
    const pool = choices.length > 0 ? choices : options;
    if (forward && crab.brain() < 0.62) return forward;
    return pool[Math.floor(crab.brain() * pool.length) % pool.length];
  }

  function step(crab, dt, waterLevel) {
    if (!crab.active) return;
    if (waterLevel > crab.y + CATCH) {
      // The flood got there first: under it goes, until the next ebb.
      crab.active = false;
      crab.group.visible = false;
      return;
    }
    const fleeing = waterLevel + FLEE_MARGIN > crab.y;
    crab.fleeing = fleeing;

    if (crab.t >= 1) {
      crab.pause = Math.max(0, crab.pause - dt);
      if (crab.pause > 0) return;
      const support = world.topSolid(crab.cx, crab.cz) + 1;
      if (support < crab.y - 0.05) {
        // The tide took the sand from under it: settle onto what is left.
        crab.y = support;
        crab.y0 = support;
        crab.group.position.y = support;
        return;
      }
      const next = chooseNext(crab, waterLevel, fleeing);
      if (!next) {
        if (fleeing) {
          crab.active = false;
          crab.group.visible = false;
        } else {
          crab.pause = 0.35 + crab.brain() * 0.8;
        }
        return;
      }
      crab.dirX = next.dx;
      crab.dirZ = next.dz;
      crab.tx = crab.cx + next.dx;
      crab.tz = crab.cz + next.dz;
      crab.ty = next.ny;
      crab.y0 = crab.y;
      crab.t = 0;
      crab.yawTarget = yawFor(next.dx, next.dz);
      return;
    }

    const speed = fleeing ? 2.15 : 0.95 * crab.gait;
    crab.t = Math.min(1, crab.t + dt * speed);
    const e = crab.t * crab.t * (3 - 2 * crab.t);
    crab.x = crab.cx + 0.5 + (crab.tx - crab.cx) * e;
    crab.z = crab.cz + 0.5 + (crab.tz - crab.cz) * e;
    crab.y = crab.y0 + (crab.ty - crab.y0) * e;
    crab.group.position.set(crab.x, crab.y, crab.z);
    if (crab.t >= 1) {
      crab.cx = crab.tx;
      crab.cz = crab.tz;
      crab.x = crab.cx + 0.5;
      crab.z = crab.cz + 0.5;
      crab.y = crab.ty;
      crab.group.position.set(crab.x, crab.y, crab.z);
      crab.pause = fleeing ? 0 : 0.12 + crab.brain() * 0.7;
    }
  }

  /** The scuttle itself: a little bob, a rocking shell and claws, and a smooth turn onto its road. */
  function animate(crab, dt) {
    if (!crab.active) return;
    const moving = crab.t < 1;
    crab.phase += dt * (moving ? (crab.fleeing ? 17 : 9.5) : 1.5);
    const bob = moving ? Math.abs(Math.sin(crab.phase)) * 0.045 : Math.sin(crab.phase) * 0.012;
    crab.group.position.y = crab.y + bob;
    crab.group.rotation.z = Math.sin(crab.phase * 2) * (moving ? 0.05 : 0.01);
    let turn = crab.yawTarget - crab.yaw;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    crab.yaw += turn * Math.min(1, dt * 9);
    crab.group.rotation.y = crab.yaw;
    crab.claws[0].rotation.x = Math.sin(crab.phase + Math.PI) * (moving ? 0.4 : 0.08);
    crab.claws[1].rotation.x = Math.sin(crab.phase) * (moving ? 0.4 : 0.08);
    crab.legs[0].rotation.x = Math.sin(crab.phase) * (moving ? 0.3 : 0.05);
    crab.legs[1].rotation.x = Math.sin(crab.phase + Math.PI) * (moving ? 0.3 : 0.05);
  }

  /** A fresh island: no crabs until the low water that opens the run bares the sand again. */
  function reset() {
    hideAll();
    spawnRand = createRandom(baseSeed ^ 0x0c7ab5);
  }

  /** Hold up to three crabs on explicit wet-sand columns for a staged screenshot. */
  function stage(cells) {
    hideAll();
    cells.slice(0, COUNT).forEach((cell, i) => {
      place(crabs[i], cell.x, cell.z, world.topSolid(cell.x, cell.z) + 1);
      crabs[i].yaw = 0.55 + i * 1.65;
      crabs[i].yawTarget = crabs[i].yaw;
      crabs[i].pause = 6;
      crabs[i].group.rotation.y = crabs[i].yaw;
    });
    populated = cells.length > 0;
  }

  function nearPlayer(pos, range = 7) {
    for (const crab of crabs) {
      if (!crab.active) continue;
      if (Math.hypot(crab.x - pos.x, crab.z - pos.z) < range) return true;
    }
    return false;
  }

  /**
   * A step of the shore's tenants. `reach` is the line this tide climbs to: on a king tide the sea
   * takes a block more of the shore, so the crabs give ground that block further uphill and stay out
   * until the water is over the king line, not the ordinary one.
   */
  function update(dt, waterLevel, reach = SEA.high) {
    if (waterLevel >= Math.max(SEA.high, reach) - HIDE_BELOW) {
      if (populated) hideAll();
      return;
    }
    if (!populated) {
      if (waterLevel > RETURN_AT) return;
      if (!spawnAll()) return;
    }
    for (const crab of crabs) step(crab, dt, waterLevel);
    for (const crab of crabs) animate(crab, dt);
  }

  return { update, reset, stage, nearPlayer, crabs };
}
