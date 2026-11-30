// The voxel grid behind Tideforge: generation of the seeded shores — the forge isle with its turf,
// groves, spires and summit beacon, and the low drift camp across the channel with its hut, fire
// ring, cairn, salvage cache and half-eaten causeway — reads and writes, the shallow lips the tide
// undermines (which slide into the sea instead of hanging in the air), chunk dirty tracking, and the
// voxel ray a mining swing follows.
import { AIR, BEACON, BEDROCK, BLOCKS, EBB, GEMS, GRASS, LEAVES, SAND, SEA, STONE, SUNSTONE, WOOD, WORLD, WRACK } from './config.js';
import { createNoise2D, createRandom, fbm } from './random.js';

const { sx, sy, sz } = WORLD;

/**
 * The two shores of every seed. The forge isle is the tall wooded one under the beacon; the drift
 * camp is the low sandy shelf across the channel, and the sea between them is deep enough to drown
 * a careless swimmer.
 */
const ISLANDS = [
  { id: 'forge', x: (sx - 1) / 2 - 9, z: (sz - 1) / 2 + 2, r: 16.2, base: 3.2, rise: 12.6, peak: 9.0, noise: 5.2 },
  { id: 'drift', x: (sx - 1) / 2 + 19, z: (sz - 1) / 2 - 12, r: 9.8, base: 3.0, rise: 11.6, peak: 2.6, noise: 2.6 },
];

export function createWorld(seed) {
  const data = new Uint8Array(sx * sy * sz);
  const noise = createNoise2D(seed);
  const dirty = new Set();
  const state = {
    seed,
    gems: [],
    trees: [],
    spires: [],
    beacon: { x: 0, y: 0, z: 0, top: 0 },
    islands: ISLANDS.map((isl) => ({ id: isl.id, x: Math.round(isl.x), z: Math.round(isl.z), r: isl.r })),
    camp: { x: 0, y: 0, z: 0, fire: { x: 0, y: 0, z: 0 } },
    bridge: { deck: 0, cells: [], gaps: [], mid: { x: 0, z: 0 }, landing: null },
    // Weirstone the ebb has stranded along the shore, waiting to be picked up before the flood.
    wrack: [],
  };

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

  /** One island's contribution to a column's surface height. */
  function islandHeight(isl, x, z) {
    const dx = (x - isl.x) / isl.r;
    const dz = (z - isl.z) / isl.r;
    const d = Math.hypot(dx, dz);
    if (d > 1.7) return 0;
    const body = Math.max(0, 1 - Math.pow(d, 2.3));
    let h = isl.base + isl.rise * body;
    h += (fbm(noise, x * 0.085, z * 0.085, 4) - 0.5) * isl.noise * body;
    h += isl.peak * Math.pow(Math.max(0, 1 - d * 1.18), 2.1);
    h -= 2.2 * Math.pow(d, 8);
    return h;
  }

  /** The shores' surface height before anything is built on it. */
  function heightAt(x, z) {
    const forge = ISLANDS[0];
    let h = 2;
    for (const isl of ISLANDS) h = Math.max(h, islandHeight(isl, x, z));
    // Two rocky ridges shoulder the summit, so the beacon does not sit on a plain cone.
    const ridge = (gx, gz, amp, rad) => {
      const qx = x - gx;
      const qz = z - gz;
      return amp * Math.exp(-(qx * qx + qz * qz) / (rad * rad));
    };
    const toForge = Math.hypot(x - forge.x, z - forge.z);
    if (toForge < forge.r + 6) {
      h += ridge(forge.x + 9.5, forge.z - 7.5, 4.6, 4.2);
      h += ridge(forge.x - 10.5, forge.z + 6.5, 3.8, 4.0);
    }
    return Math.max(2, Math.min(sy - 12, Math.round(h)));
  }

  /** The topmost solid cell of a column. */
  function topSolid(x, z) {
    for (let y = sy - 1; y >= 0; y -= 1) if (BLOCKS[data[idx(x, y, z)]].solid) return y;
    return 0;
  }

  function plantTrees(rand) {
    const forge = ISLANDS[0];
    let trees = 0;
    for (let tries = 0; tries < 900 && trees < 6; tries += 1) {
      // Trees are planted on the forge isle's lower slopes, in a ring around the summit.
      const angle = rand() * Math.PI * 2;
      const dist = forge.r * (0.46 + rand() * 0.46);
      const x = Math.round(forge.x + Math.cos(angle) * dist);
      const z = Math.round(forge.z + Math.sin(angle) * dist);
      const h = heightAt(x, z);
      if (h < SEA.high - 1 || h > sy - 16) continue;
      if (Math.hypot(x - forge.x, z - forge.z) < 8) continue;
      if (state.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5.5)) continue;
      if (Math.abs(heightAt(x + 1, z) - h) > 2 || Math.abs(heightAt(x, z + 1) - h) > 2) continue;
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
    const forge = ISLANDS[0];
    const drift = ISLANDS[1];
    const plan = [
      [Math.round(forge.x + 8), Math.round(forge.z - 6), 6],
      [Math.round(forge.x - 8), Math.round(forge.z + 6), 7],
      [Math.round(forge.x + 4), Math.round(forge.z + 4), 5],
      [Math.round(drift.x - 5), Math.round(drift.z - 4), 4],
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

  /**
   * The drift camp: a sand shelf raised above the salt line, with a hut of amberwood and jadeleaf,
   * a stone fire ring, a cairn holding one sunstone, and a causeway whose stones sit inside the tidal
   * band — the first thing the sea eats each time it climbs.
   */
  function buildCamp() {
    const drift = ISLANDS[1];
    const forge = ISLANDS[0];
    const bx = Math.round(drift.x);
    const bz = Math.round(drift.z) + 2;
    const ground = Math.max(SEA.high + 2, heightAt(bx, bz));

    for (let dz = -4; dz <= 4; dz += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        if (Math.abs(dx) + Math.abs(dz) > 5) continue;
        const x = bx + dx;
        const z = bz + dz;
        for (let y = ground - 5; y <= ground; y += 1) setRaw(x, y, z, y >= ground - 3 ? SAND : STONE);
        for (let y = ground + 1; y <= ground + 7; y += 1) setRaw(x, y, z, AIR);
      }
    }

    // A driftwood hut: three amberwood walls, a door facing the fire, a jadeleaf roof.
    const tx = bx - 2;
    const tz = bz - 2;
    for (let dx = 0; dx <= 2; dx += 1) {
      for (let dz = 0; dz <= 2; dz += 1) {
        const edge = dx === 0 || dx === 2 || dz === 0 || dz === 2;
        if (!edge) continue;
        if (dx === 2 && dz === 1) continue;
        setRaw(tx + dx, ground + 1, tz + dz, WOOD);
        setRaw(tx + dx, ground + 2, tz + dz, WOOD);
      }
    }
    for (let dx = -1; dx <= 3; dx += 1) {
      for (let dz = -1; dz <= 3; dz += 1) {
        if (Math.abs(dx - 1) + Math.abs(dz - 1) > 2) continue;
        setRaw(tx + dx, ground + 3, tz + dz, LEAVES);
      }
    }
    // Crates of salvage beside the hut.
    setRaw(bx - 4, ground + 1, bz, WOOD);
    setRaw(bx - 4, ground + 2, bz, WOOD);
    setRaw(bx - 3, ground + 1, bz + 1, WOOD);

    // The fire ring, hollow at its heart, with the cairn and its sunstone behind it.
    const fx = bx + 2;
    const fz = bz + 1;
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) {
      setRaw(fx + dx, ground + 1, fz + dz, STONE);
    }
    setRaw(fx, ground + 1, fz, AIR);
    const gx = bx + 2;
    const gz = bz - 3;
    setRaw(gx, ground + 1, gz, STONE);
    setRaw(gx, ground + 2, gz, STONE);
    setRaw(gx, ground + 3, gz, SUNSTONE);
    state.gems.push({ x: gx, y: ground + 3, z: gz, kind: 'camp' });

    state.camp = { x: bx, y: ground, z: bz, fire: { x: fx, y: ground + 1, z: fz } };
  }

  /**
   * The camp's salvage cache: the crates beside the hut, stacked and capped with four sunstones the
   * old forger crated and never carried home. They sit well above the salt line, so the sea has never
   * reached them — the far shore's share of the twelve, waiting to be broken out.
   */
  function buildCache() {
    const camp = state.camp;
    const bx = camp.x;
    const bz = camp.z;
    const ground = camp.y;
    const rack = [
      { x: bx - 4, z: bz, crates: 2 },
      { x: bx - 4, z: bz + 1, crates: 1 },
      { x: bx - 3, z: bz + 1, crates: 2 },
      { x: bx - 3, z: bz, crates: 1 },
    ];
    for (const { x, z, crates } of rack) {
      for (let i = 1; i <= crates; i += 1) setRaw(x, ground + i, z, WOOD);
      const y = ground + crates + 1;
      setRaw(x, y, z, SUNSTONE);
      state.gems.push({ x, y, z, kind: 'cache' });
    }
  }

  /**
   * The Saltspan: a low stone causeway the old forger drove from the drift camp toward the forge
   * isle. Its deck sits at the high-water mark, so the sea washes over it at the top of every tide
   * and eats its stones a few at a time — the crossing is a dry walk at low water and awash at high.
   * Stairs at each end meet the shelves, and two planks are already gone: hop them or lay your own.
   */
  function buildSaltspan() {
    const drift = ISLANDS[1];
    const forge = ISLANDS[0];
    const camp = state.camp;
    const dirX = forge.x - drift.x;
    const dirZ = forge.z - drift.z;
    const len = Math.hypot(dirX, dirZ);
    const ux = dirX / len;
    const uz = dirZ / len;
    const px = -uz;
    const pz = ux;
    const deck = SEA.high - 1;
    const raw = [];

    // March out from the camp, one cell at a time; bridge the corners so the walk stays four-way.
    const push = (x, z) => {
      const last = raw[raw.length - 1];
      if (last && last.x === x && last.z === z) return;
      if (last && last.x !== x && last.z !== z) {
        const midX = { x: last.x, z };
        if (topSolid(midX.x, midX.z) < deck) raw.push(midX);
      }
      raw.push({ x, z });
    };
    for (let t = 0; t < len; t += 0.25) {
      const x = Math.round(camp.x + ux * t);
      const z = Math.round(camp.z + uz * t);
      if (x < 3 || z < 3 || x > sx - 4 || z > sz - 4) break;
      push(x, z);
      if (t > 6 && raw.length > 60) break;
    }

    // The span begins at the first cell off the camp shelf and ends where the forge rock rises.
    const startAt = raw.findIndex((c) => topSolid(c.x, c.z) < deck);
    if (startAt < 0) return;
    let endAt = raw.findIndex((c, i) => i > startAt && topSolid(c.x, c.z) >= deck);
    let landing = endAt >= 0 && endAt - startAt > 4 ? { ...raw[endAt], top: topSolid(raw[endAt].x, raw[endAt].z) } : null;
    if (endAt < 0) endAt = raw.length;
    const cells = raw.slice(startAt, endAt);
    if (cells.length < 8) return;

    const shoreTop = startAt > 0 ? topSolid(raw[startAt - 1].x, raw[startAt - 1].z) : camp.y;
    const campRise = Math.min(cells.length - 2, Math.max(0, shoreTop - deck));
    const landRise = landing ? Math.min(cells.length - campRise - 2, Math.max(0, landing.top - deck)) : 0;

    // Two planks lost to the tide, clear of both stairs.
    const safe = [];
    for (let i = campRise + 1; i <= cells.length - landRise - 2; i += 1) safe.push(i);
    const gaps = [];
    if (safe.length >= 3) {
      gaps.push(safe[Math.floor(safe.length * 0.35)]);
      const second = safe[Math.floor(safe.length * 0.72)];
      if (second !== gaps[0]) gaps.push(second);
    }

    cells.forEach((cell, i) => {
      const floor = topSolid(cell.x, cell.z);
      const gap = gaps.includes(i);
      const stairCamp = i < campRise ? deck + (campRise - 1 - i) : deck;
      const stairForge = landRise > 0 && i >= cells.length - landRise ? deck + (i - (cells.length - landRise)) + 1 : deck;
      const height = Math.max(stairCamp, stairForge);
      if (!gap) setRaw(cell.x, height, cell.z, STONE);
      // Stone piers every third span, sunk into the channel bed.
      if (i % 3 === 0 && floor < height - 1) {
        for (let y = height - 1; y > floor; y -= 1) {
          if (get(cell.x, y, cell.z) === AIR) setRaw(cell.x, y, cell.z, STONE);
        }
      }
      // Low amberwood posts, one pair every third span, marking the edges of the walk. Each post is
      // carried down to the channel bed as a piling, so no rail hangs unsupported over the tide.
      if (!gap && i % 3 === 1) {
        for (const side of [1, -1]) {
          const rx = Math.round(cell.x + px * side);
          const rz = Math.round(cell.z + pz * side);
          const bed = topSolid(rx, rz);
          for (let y = bed + 1; y <= height + 1; y += 1) {
            if (get(rx, y, rz) === AIR) setRaw(rx, y, rz, WOOD);
          }
        }
      }
    });

    const mid = cells[Math.floor(cells.length / 2)];
    state.bridge = { deck, cells, gaps, mid: { x: mid.x, z: mid.z }, landing, campRise, landRise };
  }

  /** Find open stone under one shore and set a sunstone in it. */
  function buryGemsOn(island, count, startRing = 0, gap = 5.5) {
    let placed = 0;
    const minTop = island.id === 'drift' ? SEA.high + 1 : SEA.high + 2;
    for (let ring = startRing; ring < startRing + 440 && placed < count; ring += 1) {
      const angle = ring * 2.3999632297;
      const radius = island.r * 0.78 * (0.14 + ((ring * 0.37) % 1) * 0.86);
      const x = Math.round(island.x + Math.cos(angle) * radius);
      const z = Math.round(island.z + Math.sin(angle) * radius);
      if (x < 3 || z < 3 || x > sx - 4 || z > sz - 4) continue;
      const h = heightAt(x, z);
      if (h < minTop) continue;
      if (state.gems.some((g) => Math.hypot(g.x - x, g.z - z) < gap)) continue;
      if (Math.hypot(state.camp.x - x, state.camp.z - z) < 6.5) continue;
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
    const forge = ISLANDS[0];
    let best = { x: Math.round(forge.x), z: Math.round(forge.z), h: -1 };
    for (let z = Math.round(forge.z) - 6; z <= Math.round(forge.z) + 6; z += 1) {
      for (let x = Math.round(forge.x) - 6; x <= Math.round(forge.x) + 6; x += 1) {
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
    state.camp = { x: Math.round(ISLANDS[1].x), y: 0, z: Math.round(ISLANDS[1].z) + 2, fire: { x: 0, y: 0, z: 0 } };
    state.bridge = { deck: 0, cells: [], gaps: [], mid: { x: 0, z: 0 }, landing: null };
    state.wrack = [];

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
    buildCamp();
    buildCache();
    buildSaltspan();

    // One sunstone sits exposed on the summit, four blocks from the beacon.
    const outcrop = { x: state.beacon.x + 4, z: state.beacon.z };
    const oh = topSolid(outcrop.x, outcrop.z);
    if (oh > SEA.high) {
      setRaw(outcrop.x, oh, outcrop.z, SUNSTONE);
      state.gems.push({ x: outcrop.x, y: oh, z: outcrop.z, kind: 'summit' });
    }

    // Two stones stay buried in the forge isle; the drift shelf's share waits in the camp's cache.
    buryGemsOn(ISLANDS[0], 2, 0);

    // A seed must always hide twelve: fall back to tighter buried stones if any other placement failed.
    let tries = 0;
    while (state.gems.length < GEMS && tries < 24) {
      buryGemsOn(ISLANDS[tries % 2], GEMS - state.gems.length, tries * 17, 3.4);
      tries += 1;
    }

    markAllDirty();
  }

  /**
   * The ebb's wrack: walk the shallow shelf the sea has just drawn back from, and strand a handful of
   * weirstone on the wet sand — always within sight of the water that left it. A king tide bared one
   * block more of the shore on its way out, so an ebb that follows one strands its wrack a block
   * higher (`lift`). Returns the cells set down, so the caller can throw salt spray over each one.
   */
  function scatterWrack(count = WRACK.nodes, lift = 0) {
    const stranded = [];
    const lowest = SEA.low - 1 + lift;
    const ceiling = SEA.low + WRACK.band + lift;
    for (let tries = 0; tries < 700 && stranded.length < count; tries += 1) {
      const x = 2 + Math.floor(Math.random() * (sx - 4));
      const z = 2 + Math.floor(Math.random() * (sz - 4));
      const top = topSolid(x, z);
      if (top + 1 < lowest || top + 1 > ceiling) continue;
      if (get(x, top + 1, z) !== AIR || !BLOCKS[get(x, top, z)].erodable) continue;
      // Only where the water actually laps: some neighbouring column must sit below the low mark.
      let shore = false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (topSolid(x + dx, z + dz) < lowest && get(x + dx, top + 1, z + dz) === AIR) shore = true;
      }
      if (!shore) continue;
      if (state.wrack.some((c) => Math.abs(c.x - x) < 3 && Math.abs(c.z - z) < 3)) continue;
      if (state.gems.some((g) => !g.taken && Math.hypot(g.x - x, g.z - z) < 3)) continue;
      set(x, top + 1, z, EBB);
      const cell = { x, y: top + 1, z, taken: false };
      state.wrack.push(cell);
      stranded.push(cell);
    }
    return stranded;
  }

  /**
   * The rim gives way: when the sea (or a pick) takes a block out from under a thin lip of shore, the
   * lip slides down into the hole instead of hanging in the air. Only shallow lips — three cells or
   * fewer — fall; a tall undercut cliff stays standing as the island's own overhang. Anchored stone
   * (sunstone, beacon, weirstone, understone) props the lip up and never falls.
   */
  function settleRim(x, y, z, avoid = null) {
    const moved = [];
    let top = y + 1;
    while (top < sy && get(x, top, z) !== AIR) top += 1;
    const lip = top - (y + 1);
    if (lip < 1 || lip > 3) return moved;
    for (let yy = y + 1; yy < top; yy += 1) {
      if (!BLOCKS[get(x, yy, z)].erodable) return moved;
      if (avoid && avoid(x, yy - 1, z)) return moved;
    }
    for (let yy = y + 1; yy < top; yy += 1) {
      const id = get(x, yy, z);
      set(x, yy, z, AIR);
      set(x, yy - 1, z, id);
      moved.push({ x, y: yy, z, id, to: yy - 1 });
    }
    return moved;
  }

  /**
   * The wider give-way: when the sea or a pick takes the footing out from under a connected mass of
   * erodable stone, the whole mass drops until it meets something solid. A tower whose base the tide
   * eats settles into its own hole; a tree cut at the trunk carries its canopy down with it. Anchored
   * stone (sunstone, beacon, weirstone, understone) is never part of the mass, and anything resting on
   * it counts as held. A mass that would come down on the player is left standing where it is.
   */
  function collapseLoose(x, y, z, avoid = null) {
    const moved = [];
    const seen = new Set();
    const seeds = [[x, y + 1, z], [x + 1, y, z], [x - 1, y, z], [x, y, z + 1], [x, y, z - 1]];
    for (const [sx0, sy0, sz0] of seeds) {
      if (!inside(sx0, sy0, sz0)) continue;
      const seedKey = `${sx0},${sy0},${sz0}`;
      if (seen.has(seedKey)) continue;
      if (!BLOCKS[get(sx0, sy0, sz0)].erodable) continue;

      const mass = [];
      const inMass = new Set();
      const queue = [[sx0, sy0, sz0]];
      inMass.add(seedKey);
      let tooBig = false;
      while (queue.length > 0) {
        const [cx, cy, cz] = queue.pop();
        mass.push({ x: cx, y: cy, z: cz, id: get(cx, cy, cz) });
        if (mass.length > 240) { tooBig = true; break; }
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
          const nx = cx + dx, ny = cy + dy, nz = cz + dz;
          if (!inside(nx, ny, nz) || ny < y) continue;
          const key = `${nx},${ny},${nz}`;
          if (inMass.has(key)) continue;
          if (!BLOCKS[get(nx, ny, nz)].erodable) continue;
          inMass.add(key);
          queue.push([nx, ny, nz]);
        }
      }
      for (const key of inMass) seen.add(key);
      if (tooBig || mass.length === 0) continue;

      let held = false;
      for (const cell of mass) {
        const below = cell.y - 1;
        if (below < 0) { held = true; break; }
        const id = get(cell.x, below, cell.z);
        if (BLOCKS[id].solid && !inMass.has(`${cell.x},${below},${cell.z}`)) { held = true; break; }
      }
      if (held) continue;

      let drop = 0;
      for (let k = 1; k <= 20; k += 1) {
        let clear = true;
        for (const cell of mass) {
          const ny = cell.y - k;
          if (ny < 1) { clear = false; break; }
          const id = get(cell.x, ny, cell.z);
          if (id !== AIR && !inMass.has(`${cell.x},${ny},${cell.z}`)) { clear = false; break; }
        }
        if (!clear) break;
        drop = k;
      }
      if (drop === 0) continue;
      if (avoid) {
        let onPlayer = false;
        for (const cell of mass) if (avoid(cell.x, cell.y - drop, cell.z)) onPlayer = true;
        if (onPlayer) continue;
      }

      for (const cell of mass) set(cell.x, cell.y, cell.z, AIR);
      for (const cell of mass) {
        set(cell.x, cell.y - drop, cell.z, cell.id);
        moved.push({ x: cell.x, y: cell.y, z: cell.z, id: cell.id, to: cell.y - drop });
      }
    }
    return moved;
  }

  /**
   * Loose sand obeys gravity: a sand block with nothing but air beneath it drops until it meets
   * something solid (or the sea floor). The tide eating the footing out from under a sand bank,
   * or a player setting sand in mid-air, is enough to start it falling — so the shore's sand
   * never hangs where the stone that held it has gone. Returns the cells that moved, so the run
   * can carry their placed-stone records down with them and throw a little dust.
   */
  function settleSand() {
    const moved = [];
    let changed = true;
    let passes = 0;
    while (changed && passes < 6) {
      changed = false;
      passes += 1;
      const sands = [];
      for (let z = 0; z < sz; z += 1) {
        for (let x = 0; x < sx; x += 1) {
          for (let y = 1; y < sy; y += 1) {
            if (get(x, y, z) === SAND) sands.push({ x, y, z });
          }
        }
      }
      sands.sort((a, b) => a.y - b.y);
      for (const cell of sands) {
        if (get(cell.x, cell.y, cell.z) !== SAND) continue;
        const below = cell.y - 1;
        if (below < 0) continue;
        if (get(cell.x, below, cell.z) !== AIR) continue;
        set(cell.x, cell.y, cell.z, AIR);
        set(cell.x, below, cell.z, SAND);
        moved.push({ x: cell.x, y: cell.y, z: cell.z, to: below });
        changed = true;
      }
    }
    return moved;
  }

  /** Claim one stranded weirstone, so the next flood leaves it alone. */
  function claimWrack(x, y, z) {
    const cell = state.wrack.find((c) => c.x === x && c.y === y && c.z === z && !c.taken);
    if (cell) cell.taken = true;
    return cell || null;
  }

  /** The flood takes back every weirstone still lying where the ebb left it; returns those lost. */
  function washWrack() {
    const lost = [];
    for (const cell of state.wrack) {
      if (cell.taken) continue;
      if (get(cell.x, cell.y, cell.z) === EBB) {
        set(cell.x, cell.y, cell.z, AIR);
        lost.push(cell);
      }
    }
    state.wrack = [];
    return lost;
  }

  /** How many stranded weirstone still wait on the shore. */
  function wrackRemaining() {
    return state.wrack.reduce((n, cell) => n + (cell.taken ? 0 : 1), 0);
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
    settleRim,
    collapseLoose,
    settleSand,
    scatterWrack,
    claimWrack,
    washWrack,
    wrackRemaining,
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
