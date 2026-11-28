// The voxel grid behind Tideforge: generation of the seeded island (turf, sand, slate, amberwood
// groves, jadeleaf canopies, rock spires, sunstones and the summit beacon), reads and writes,
// chunk dirty tracking, and the voxel ray a mining swing follows.
import { AIR, BEACON, BEDROCK, BLOCKS, GEMS, GRASS, LEAVES, SAND, SEA, STONE, SUNSTONE, WOOD, WORLD } from './config.js';
import { createNoise2D, createRandom, fbm } from './random.js';

const { sx, sy, sz } = WORLD;

export function createWorld(seed) {
  const data = new Uint8Array(sx * sy * sz);
  const noise = createNoise2D(seed);
  const dirty = new Set();
  const state = { seed, gems: [], trees: [], spires: [], beacon: { x: 0, y: 0, z: 0, top: 0 } };
  const cx = (sx - 1) / 2;
  const cz = (sz - 1) / 2;

  const idx = (x, y, z) => (y * sz + z) * sx + x;
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;

  function get(x, y, z) {
    if (y < 0) return BEDROCK;
    if (x < 0 || z < 0 || x >= sx || z >= sz || y >= sy) return AIR;
    return data[idx(x, y, z)];
  }

  function setRaw(x, y, z, id) {
    if (inside(x, y, z)) data[idx(x, y, z)] = id;
  }

  const solidAt = (x, y, z) => BLOCKS[get(x, y, z)].solid;

  function markDirty(x, z) {
    const c = WORLD.chunk;
    const gx = Math.floor(x / c);
    const gz = Math.floor(z / c);
    dirty.add(`${gx},${gz}`);
    if (x % c === 0) dirty.add(`${gx - 1},${gz}`);
    if (x % c === c - 1) dirty.add(`${gx + 1},${gz}`);
    if (z % c === 0) dirty.add(`${gx},${gz - 1}`);
    if (z % c === c - 1) dirty.add(`${gx},${gz + 1}`);
  }

  function set(x, y, z, id) {
    if (!inside(x, y, z) || data[idx(x, y, z)] === id) return;
    data[idx(x, y, z)] = id;
    markDirty(x, z);
  }

  function markAllDirty() {
    dirty.clear();
    const c = WORLD.chunk;
    for (let gz = 0; gz < sz; gz += c) for (let gx = 0; gx < sx; gx += c) dirty.add(`${gx / c},${gz / c}`);
  }

  function takeDirty() {
    if (dirty.size === 0) return [];
    const out = [...dirty];
    dirty.clear();
    return out;
  }

  /** The island's surface height before anything is built on it. */
  function heightAt(x, z) {
    const dx = (x - cx) / WORLD.radius;
    const dz = (z - cz) / WORLD.radius;
    const d = Math.min(1.7, Math.hypot(dx, dz));
    const island = Math.max(0, 1 - Math.pow(d, 2.3));
    let h = 3.4 + 13.2 * island;
    h += (fbm(noise, x * 0.085, z * 0.085, 4) - 0.5) * 5.2 * island;
    h += 8.6 * Math.pow(Math.max(0, 1 - d * 1.18), 2.1);
    const ridge = (gx, gz, amp, rad) => {
      const qx = x - gx;
      const qz = z - gz;
      return amp * Math.exp(-(qx * qx + qz * qz) / (rad * rad));
    };
    h += ridge(cx + 9.5, cz - 7.5, 4.6, 4.2);
    h += ridge(cx - 10.5, cz + 6.5, 3.8, 4.0);
    h -= 2.2 * Math.pow(d, 8);
    return Math.max(2, Math.min(sy - 12, Math.round(h)));
  }

  /** The topmost solid cell of a column. */
  function topSolid(x, z) {
    for (let y = sy - 1; y >= 0; y -= 1) if (BLOCKS[data[idx(x, y, z)]].solid) return y;
    return 0;
  }

  function plantTrees(rand) {
    let trees = 0;
    for (let tries = 0; tries < 700 && trees < 7; tries += 1) {
      const x = 5 + Math.floor(rand() * (sx - 10));
      const z = 5 + Math.floor(rand() * (sz - 10));
      const h = heightAt(x, z);
      if (h < SEA.high + 3 || h > sy - 14) continue;
      if (Math.hypot(x - cx, z - cz) < 11) continue;
      if (state.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5.5)) continue;
      if (Math.abs(heightAt(x + 1, z) - h) > 3 || Math.abs(heightAt(x, z + 1) - h) > 3) continue;
      const trunk = 4 + Math.floor(rand() * 3);
      for (let i = 1; i <= trunk; i += 1) setRaw(x, h + i, z, WOOD);
      const top = h + trunk;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          for (let dz = -2; dz <= 2; dz += 1) {
            if (dx * dx + dy * dy * 1.5 + dz * dz > 6.6) continue;
            if (dx === 0 && dz === 0 && dy <= 0) continue;
            if (get(x + dx, top + dy, z + dz) === AIR) setRaw(x + dx, top + dy, z + dz, LEAVES);
          }
        }
      }
      state.trees.push({ x, z, h });
      trees += 1;
    }
  }

  function raiseSpires() {
    const plan = [
      [Math.round(cx + 9.5), Math.round(cz - 7.5), 6],
      [Math.round(cx - 10.5), Math.round(cz + 6.5), 7],
      [Math.round(cx + 2), Math.round(cz + 12.5), 5],
    ];
    for (const [x, z, height] of plan) {
      let h = heightAt(x, z);
      if (h < SEA.low + 1) continue;
      for (let y = h - 3; y <= h + height; y += 1) setRaw(x, y, z, STONE);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        setRaw(x + dx, h - 1, z + dz, STONE);
        setRaw(x + dx, h, z + dz, STONE);
      }
      setRaw(x, h + height, z, SUNSTONE);
      state.gems.push({ x, y: h + height, z, kind: 'spire' });
      state.spires.push({ x, z, h: h + height, height });
    }
  }

  /** Find open stone under the island and set a sunstone in it. */
  function buryGems(count, startRing = 0) {
    let placed = 0;
    for (let ring = startRing; ring < startRing + 260 && placed < count; ring += 1) {
      const angle = ring * 2.3999632297;
      const radius = 5 + ring * 0.62;
      const x = Math.round(cx + Math.cos(angle) * radius);
      const z = Math.round(cz + Math.sin(angle) * radius);
      if (x < 3 || z < 3 || x > sx - 4 || z > sz - 4) continue;
      const h = heightAt(x, z);
      if (h < SEA.high + 2) continue;
      if (state.gems.some((g) => Math.hypot(g.x - x, g.z - z) < 5.5)) continue;
      let y = h - 2 - (ring % 4);
      while (y > 2 && get(x, y, z) !== STONE) y -= 1;
      if (get(x, y, z) !== STONE) continue;
      setRaw(x, y, z, SUNSTONE);
      state.gems.push({ x, y, z, kind: 'buried' });
      placed += 1;
    }
    return placed;
  }

  function raiseBeacon() {
    let best = { x: Math.round(cx), z: Math.round(cz), h: -1 };
    for (let z = Math.round(cz) - 6; z <= Math.round(cz) + 6; z += 1) {
      for (let x = Math.round(cx) - 6; x <= Math.round(cx) + 6; x += 1) {
        const h = heightAt(x, z);
        if (h > best.h) best = { x, z, h };
      }
    }
    const { x, z, h } = best;
    for (let dy = 1; dy <= 9; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) setRaw(x + dx, h + dy, z + dz, AIR);
    }
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        setRaw(x + dx, h, z + dz, STONE);
        setRaw(x + dx, h - 1, z + dz, STONE);
      }
    }
    for (let i = 1; i <= 3; i += 1) setRaw(x, h + i, z, BEACON);
    state.beacon = { x, y: h, z, top: h + 3 };
  }

  function generate() {
    data.fill(AIR);
    dirty.clear();
    state.gems.length = 0;
    state.trees.length = 0;
    state.spires.length = 0;

    for (let z = 0; z < sz; z += 1) {
      for (let x = 0; x < sx; x += 1) {
        const h = heightAt(x, z);
        const beach = h <= SEA.low + 3;
        for (let y = 0; y <= h; y += 1) {
          let id = STONE;
          if (y === 0) id = BEDROCK;
          else if (y === h) id = beach ? SAND : GRASS;
          else if (beach && y >= h - 3) id = SAND;
          setRaw(x, y, z, id);
        }
      }
    }

    const rand = createRandom(seed ^ 0xa53c9e1);
    plantTrees(rand);
    raiseSpires();
    raiseBeacon();

    // One sunstone sits exposed on the summit, four blocks from the beacon.
    const outcrop = { x: state.beacon.x + 4, z: state.beacon.z };
    const oh = topSolid(outcrop.x, outcrop.z);
    if (oh > SEA.high) {
      setRaw(outcrop.x, oh, outcrop.z, SUNSTONE);
      state.gems.push({ x: outcrop.x, y: oh, z: outcrop.z, kind: 'summit' });
    }

    buryGems(4);
    // A seed must always hide eight: fall back to more buried stones if a spire or outcrop failed.
    while (state.gems.length < GEMS) buryGems(GEMS - state.gems.length, state.gems.length * 17 + 3);

    markAllDirty();
  }

  /** Mark a mined sunstone as taken; returns its record. */
  function takeGem(x, y, z) {
    const gem = state.gems.find((g) => g.x === x && g.y === y && g.z === z && !g.taken);
    if (gem) gem.taken = true;
    return gem || null;
  }

  generate();
  return {
    state,
    width: sx,
    height: sy,
    depth: sz,
    get,
    set,
    solidAt,
    heightAt,
    topSolid,
    takeGem,
    markAllDirty,
    takeDirty,
    generate,
    sunstoneCount: () => state.gems.length,
    collectedCount: () => state.gems.filter((g) => g.taken).length,
  };
}

/**
 * Walk a ray through the grid and return the first solid cell, with the face it was entered
 * through and the empty cell just before it (where a placed block goes).
 */
export function raycastVoxel(world, origin, dir, maxDist) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  const stepX = dir.x > 0 ? 1 : -1;
  const stepY = dir.y > 0 ? 1 : -1;
  const stepZ = dir.z > 0 ? 1 : -1;
  const invX = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
  const invY = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
  const invZ = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
  let tMaxX = dir.x === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * invX;
  let tMaxY = dir.y === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * invY;
  let tMaxZ = dir.z === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * invZ;
  let px = x;
  let py = y;
  let pz = z;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  let t = 0;

  for (let i = 0; i < 200; i += 1) {
    if (world.solidAt(x, y, z)) {
      return { x, y, z, id: world.get(x, y, z), nx, ny, nz, prev: { x: px, y: py, z: pz }, distance: t };
    }
    px = x;
    py = y;
    pz = z;
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += invX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += invY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += invZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
    if (t > maxDist) break;
  }
  return null;
}
