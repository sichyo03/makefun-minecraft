// The staged frames behind ?shot=start|play|build|end. Each one resets the shores, then builds the
// exact scene with the real world, rules and renderer: a title vista of both islands, a broken
// crossing the high tide is eating, a tower above the salt line, and the beacon's win screen.
import { AIR, BEACON, EBB, GEMS, SEA, STONE, WATER, WOOD } from './config.js';
import { featCount } from './feats.js';
import { MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';

function box(world, x0, y0, z0, x1, y1, z1, id) {
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) world.set(x, y, z, id);
    }
  }
}

function standOn(world, player, x, z, feet) {
  player.pos.set(x + 0.5, feet, z + 0.5);
  player.vel.set(0, 0, 0);
  player.state.onGround = true;
}


export function stageShot(name, ctx) {
  const { game, world, player, camera, hud, effects, scenery, crabs, fish, shorePlants } = ctx;
  game.reset();
  effects.clear();
  const state = game.state;
  const forge = world.state.islands[0];
  const drift = world.state.islands[1];
  const camp = world.state.camp;
  hud.showHud(true);
  hud.showScreen(null);
  camera.fov = 74;
  camera.updateProjectionMatrix();

  if (name === 'start') {
    // The title vista: the forge isle and the drift camp side by side, the channel between them.
    state.mode = MODE_TITLE;
    state.waterLevel = SEA.low + 1.1;
    hud.showHud(false);
    hud.showScreen('title');
    camera.fov = 55;
    camera.position.set((forge.x + drift.x) / 2 + 24, 22, (forge.z + drift.z) / 2 + 27);
    camera.lookAt((forge.x + drift.x) / 2 - 2, 15, (forge.z + drift.z) / 2);
    camera.updateProjectionMatrix();
    return;
  }

  if (name === 'play') {
    // The Saltspan under a KING tide, seen from the water beside it: the camp's causeway running out
    // across the channel, awash to the rails, two planks already eaten — and a swimmer afloat at the
    // surface, breath bar showing, spray off the stroke. This is the fourth high water, so the sea
    // stands a block over the salt line: the shore wears its wet stain and salt crust a row higher,
    // and a stone step raised to the old line is going under with foam while the forecast names the
    // king tide. The crossing is a choice, not a wall: swim it, or walk it at low water.
    const bridge = world.state.bridge;
    const first = bridge.cells[0];
    const last = bridge.cells[bridge.cells.length - 1];
    let ux = last.x - first.x;
    let uz = last.z - first.z;
    const len = Math.hypot(ux, uz) || 1;
    ux /= len;
    uz /= len;
    const px = -uz;
    const pz = ux;
    const mid = bridge.mid;

    state.mode = MODE_PLAY;
    // The king tide's own clock: the last high water of the fourth breath, one block over the line.
    state.tideTime = SEA.period * (SEA.kingEvery - 1) + 19.3;
    const kingTide = game.tideInfo();
    state.waterLevel = kingTide.level;
    state.tideReach = kingTide.high;
    state.nextReach = kingTide.nextHigh;
    state.king = kingTide.king;
    world.washWrack();
    state.gems = 3;
    state.health = 74;
    state.breath = WATER.breath * 0.72;
    state.slot = 2;
    state.inv = { 3: 34, 4: 18, 5: 12, 6: 14, 2: 20, 1: 9 };
    // Two feats already earned in this run: wrack carried off the sand, and the weirstone pier
    // below built beneath the line.
    state.feats.wrack = true;
    state.feats.weir = true;

    // A swimmer treads the water off the span's shoulder: the side-on vantage is kept, but there
    // is a foam ring and a stroke's spray where they are afloat, and the HUD breath bar is up —
    // the crossing is open to a swimmer now, not only a dry causeway.
    const swimX = mid.x + 0.5 + px * 4.5 - ux * 2;
    const swimZ = mid.z + 0.5 + pz * 4.5 - uz * 2;
    player.pos.set(swimX, state.waterLevel - WATER.floatDepth, swimZ);
    player.vel.set(0, 0, 0);
    player.state.inWater = true;
    player.state.headUnder = false;
    player.state.deep = false;
    player.state.onGround = false;

    camera.fov = 58;
    camera.position.set(mid.x + 0.5 - uz * 15 - ux * 2, SEA.king + 2.6, mid.z + 0.5 + ux * 15 - uz * 2);
    camera.lookAt(mid.x + 0.5, bridge.deck + 0.4, mid.z + 0.5);
    camera.updateProjectionMatrix();
    player.state.yaw = camera.rotation.y;
    player.state.pitch = camera.rotation.x;

    // A weirstone pier with a stone step on top, raised to the old salt line: dry at every ordinary
    // high water, and standing right at the surface now that the king tide climbs a block higher.
    // Two of its top stones are already coming apart in the wash.
    const kx = Math.round(mid.x + px * 6 - ux * 2);
    const kz = Math.round(mid.z + pz * 6 - uz * 2);
    const bed = world.topSolid(kx, kz);
    box(world, kx - 1, bed + 1, kz - 1, kx + 1, SEA.king - 2, kz + 1, EBB);
    box(world, kx - 1, SEA.king - 1, kz - 1, kx + 1, SEA.king - 1, kz + 1, STONE);
    for (const [ex, ez] of [[kx, kz + 1], [kx + 1, kz - 1]]) {
      world.set(ex, SEA.king - 1, ez, AIR);
      effects.dissolve(ex, SEA.king - 1, ez, STONE);
      effects.burst(ex + 0.5, state.waterLevel + 0.12, ez + 0.5, 0xdceee7, 10, 2.6);
    }
    for (let z = kz - 1; z <= kz + 1; z += 1) {
      for (let x = kx - 1; x <= kx + 1; x += 1) {
        if (world.get(x, SEA.king - 1, z) === STONE) state.placed.set(`${x},${SEA.king - 1},${z}`, STONE);
      }
    }
    state.workEaten = 2;
    game.refreshRisk();

    hud.toast('King tide — the sea is a block over the salt line.');
    scenery.update(0.016, state.waterLevel, 4, player.pos);
    for (const i of bridge.gaps) {
      const cell = bridge.cells[i];
      if (!cell) continue;
      effects.dissolve(cell.x, bridge.deck, cell.z, STONE);
      effects.burst(cell.x + 0.5, state.waterLevel + 0.15, cell.z + 0.5, 0x9fe6ef, 12, 2.8);
    }
    // The swimmer's ring, and the last stroke's foam trailing back toward the camera.
    effects.splash(swimX, state.waterLevel + 0.1, swimZ, 0.85);
    effects.splash(swimX + px * 1.9, state.waterLevel + 0.08, swimZ + pz * 1.9, 0.4);
    // A small school of channel fish, two of them mid-leap over the king tide, so the tide reads
    // as a living sea and not only a hazard.
    const fishSpots = [];
    for (const off of [[-6, -2], [4, 3], [-2, 5]]) {
      fishSpots.push({ x: mid.x + off[0], z: mid.z + off[1] });
    }
    fish.stage(fishSpots);
    // Salt grass and shore blooms on both banks of the channel, the lowest row already lying flat
    // under the king tide: the shore itself answers the water.
    shorePlants.stageNear(mid.x, mid.z, 16, 30);
    effects.update(0.3);
    return;
  }

  if (name === 'build') {
    // Early morning on the forge isle's beach: a lighthouse raised on a weirstone pier, its feet in
    // the tide's reach and still holding where slate would not, with the ebb's wrack lying on the wet
    // sand in front of it. The HUD counts what the flood would take back.
    const angle = 2.42;
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    let beach = { x: Math.round(forge.x), z: Math.round(forge.z), top: world.topSolid(Math.round(forge.x), Math.round(forge.z)) };
    for (let r = forge.r * 0.55; r < forge.r + 16; r += 0.5) {
      const x = Math.round(forge.x + ux * r);
      const z = Math.round(forge.z + uz * r);
      const top = world.topSolid(x, z);
      if (top < SEA.high) break;
      beach = { x, z, top };
    }
    const bx = beach.x + Math.round(ux * 4);
    const bz = beach.z + Math.round(uz * 4);
    const bh = world.topSolid(bx, bz);
    box(world, bx - 1, bh + 1, bz - 1, bx + 1, SEA.high - 4, bz + 1, EBB);
    box(world, bx - 1, SEA.high - 3, bz - 1, bx + 1, SEA.high - 1, bz + 1, STONE);
    box(world, bx - 2, SEA.high - 1, bz - 2, bx + 2, SEA.high - 1, bz + 2, EBB);
    box(world, bx - 2, SEA.high, bz - 2, bx + 2, SEA.high, bz + 2, STONE);
    for (const [ex, ez] of [[bx - 2, bz - 2], [bx + 2, bz + 2], [bx - 2, bz + 1]]) {
      world.set(ex, SEA.high, ez, AIR);
      effects.dissolve(ex, SEA.high, ez, STONE);
    }
    box(world, bx, SEA.high + 1, bz, bx + 1, SEA.high + 11, bz + 1, WOOD);
    box(world, bx, SEA.high + 5, bz, bx + 1, SEA.high + 5, bz + 1, STONE);
    box(world, bx, SEA.high + 9, bz, bx + 1, SEA.high + 9, bz + 1, STONE);
    box(world, bx - 1, SEA.high + 12, bz - 1, bx + 2, SEA.high + 12, bz + 2, STONE);
    box(world, bx - 1, SEA.high + 13, bz - 1, bx + 2, SEA.high + 13, bz + 2, WOOD);
    world.set(bx, SEA.high + 14, bz, BEACON);

    // Everything the player set down below the salt line: the weirstone feet hold, the slate does not.
    for (let y = bh + 1; y <= SEA.high; y += 1) {
      for (let z = bz - 2; z <= bz + 2; z += 1) {
        for (let x = bx - 2; x <= bx + 2; x += 1) {
          const id = world.get(x, y, z);
          if (id === STONE || id === EBB) state.placed.set(`${x},${y},${z}`, id);
        }
      }
    }

    // Strand a fresh line of weirstone on the wet sand in front of the beach, so the wrack reads in
    // frame and the HUD has something to count.
    for (let i = 0; i < 140; i += 1) {
      const a = i * 2.399963;
      const r = 2 + (i % 6);
      const x = Math.round(bx + Math.cos(a) * r);
      const z = Math.round(bz + Math.sin(a) * r);
      const top = world.topSolid(x, z);
      const y = top + 1;
      if (y < SEA.low - 1 || y > SEA.low + 1) continue;
      if (world.get(x, y, z) !== AIR) continue;
      if (world.state.wrack.some((c) => Math.abs(c.x - x) < 2 && Math.abs(c.z - z) < 2)) continue;
      world.set(x, y, z, EBB);
      world.state.wrack.push({ x, y, z, taken: false });
    }
    // Three shore crabs on the wet sand beside the pier, where the ebb has just bared it.
    const sideX = -uz;
    const sideZ = ux;
    const crabSpots = [];
    for (const off of [-8, 6, -11, 10, 4, -4, -6, 8, -9, 11]) {
      for (let step = -9; step <= 9; step += 1) {
        const x = Math.round(beach.x + sideX * off + ux * step);
        const z = Math.round(beach.z + sideZ * off + uz * step);
        const top = world.topSolid(x, z);
        const y = top + 1;
        if (y < SEA.low + 0.3 || y > SEA.low + 2.0) continue;
        if (world.get(x, y, z) !== AIR) continue;
        if (crabSpots.some((s) => Math.hypot(s.x - x, s.z - z) < 2.4)) continue;
        crabSpots.push({ x, z });
        break;
      }
      if (crabSpots.length >= 3) break;
    }
    crabs.stage(crabSpots);
    // Grass and blooms along the beach in front of the pier, standing clear of the ebb line, with
    // a second row on the open bank the camera looks across.
    shorePlants.stageNear(beach.x, beach.z, 13, 12);
    shorePlants.stageNear(beach.x - 3, beach.z - 10, 7, 10);
    state.workEaten = 3;
    game.refreshRisk();

    state.mode = MODE_PLAY;
    state.tideTime = 0.8;
    state.waterLevel = SEA.low + 0.25;
    state.gems = 5;
    state.health = 57;
    state.slot = 6;
    state.inv = { 3: 22, 4: 6, 5: 9, 6: 4, 2: 16, 1: 7, 10: 26 };
    // Three feats on the board at this hour: wrack gathered, the span crossed on a flood, and the
    // lighthouse's weirstone feet set below the salt line.
    state.feats.wrack = true;
    state.feats.span = true;
    state.feats.weir = true;
    standOn(world, player, beach.x, beach.z, beach.top + 1);
    player.state.yaw = Math.atan2(-ux, -uz);
    player.state.pitch = -0.08;
    camera.fov = 62;
    camera.position.set(
      beach.x + 0.5 + ux * 30 - uz * 10,
      SEA.high + 12.5,
      beach.z + 0.5 + uz * 30 + ux * 10,
    );
    camera.lookAt(bx + 0.5, SEA.high + 6.5, bz + 0.5);
    camera.updateProjectionMatrix();
    hud.toast('Weirstone holds the tide line.');
    scenery.update(0.016, state.waterLevel, 5, player.pos);
    effects.burst(bx + 0.5, SEA.low + 0.4, bz + 0.5, 0x9fe6ef, 22, 3.2);
    effects.update(0.25);
    return;
  }

  // end: the beacon's win screen over the summit, the drift camp lit across the channel.
  state.mode = MODE_WON;
  state.gems = GEMS;
  state.time = 259;
  state.health = 68;
  state.workEaten = 3;
  state.fell = 9;
  state.feats = { wrack: true, span: true, weir: true, king: true };
  state.waterLevel = SEA.high;
  state.tideTime = 20;
  world.washWrack();
  for (const gem of world.state.gems) gem.taken = true;
  const beacon = world.state.beacon;
  player.pos.set(beacon.x + 2.2, beacon.y + 1, beacon.z + 1.4);
  player.state.yaw = 0.7;
  camera.fov = 52;
  camera.position.set(beacon.x + 26, beacon.top + 15, beacon.z + 30);
  camera.lookAt(beacon.x + 15, beacon.top - 2, beacon.z - 9);
  camera.updateProjectionMatrix();
  hud.showHud(true);
  hud.showScreen('win', { time: state.time, gems: GEMS, lost: state.workEaten, fell: state.fell, feats: featCount(state.feats) });
  scenery.update(0.016, state.waterLevel, 6, player.pos);
}
