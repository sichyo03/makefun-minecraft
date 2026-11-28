// The staged frames behind ?shot=start|play|build|end. Each one resets the island, then builds the
// exact scene with the real world, rules and renderer: a title vista, a rising tide eating a low
// wall, a tall tower above the waterline, and the beacon's win screen.
import { AIR, BEACON, GEMS, GLASS, PLAYER, SEA, STONE, WOOD } from './config.js';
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
  const { game, world, player, camera, hud, effects, scenery } = ctx;
  game.reset();
  effects.clear();
  const state = game.state;
  const cx = (world.width - 1) / 2;
  const cz = (world.depth - 1) / 2;
  hud.showHud(true);
  hud.showScreen(null);
  camera.fov = 74;
  camera.updateProjectionMatrix();

  if (name === 'start') {
    state.mode = MODE_TITLE;
    state.waterLevel = SEA.low + 1.1;
    hud.showHud(false);
    hud.showScreen('title');
    camera.fov = 55;
    camera.position.set(cx + 34, 27, cz + 52);
    camera.lookAt(cx - 2, 13, cz - 2);
    camera.updateProjectionMatrix();
    return;
  }

  if (name === 'play') {
    // A low seawall on the beach with its top course already eaten, a hut behind it, and a
    // camera out over the rising water looking back at both.
    const angle = 1.12;
    const alongX = Math.round(-Math.sin(angle));
    const alongZ = Math.round(Math.cos(angle));
    const wx = Math.round(cx + Math.cos(angle) * 19.5);
    const wz = Math.round(cz + Math.sin(angle) * 19.5);
    const topY = SEA.high + 1;
    for (let i = -3; i <= 3; i += 1) {
      const bx = wx + alongX * i;
      const bz = wz + alongZ * i;
      const base = world.topSolid(bx, bz);
      box(world, bx, Math.min(base + 1, SEA.high - 1), bz, bx, topY, bz, STONE);
      world.set(bx, topY, bz, i % 2 === 0 ? WOOD : STONE);
      if (i === -2 || i === 0 || i === 2) {
        world.set(bx, topY, bz, AIR);
        effects.dissolve(bx, topY, bz, STONE);
        effects.dissolve(bx, topY - 1, bz, STONE);
      }
    }

    const hx = Math.round(cx + Math.cos(angle) * 15);
    const hz = Math.round(cz + Math.sin(angle) * 15);
    const hh = world.topSolid(hx, hz);
    box(world, hx - 1, hh + 1, hz - 1, hx + 1, hh + 3, hz + 1, WOOD);
    box(world, hx - 1, hh + 2, hz - 1, hx + 1, hh + 2, hz + 1, GLASS);
    box(world, hx - 1, hh + 4, hz - 1, hx + 1, hh + 4, hz + 1, WOOD);

    state.mode = MODE_PLAY;
    state.tideTime = 17.2;
    state.waterLevel = 10 + 5 * 0.5 * (1 - Math.cos((2 * Math.PI * 17.2) / SEA.period));
    state.gems = 3;
    state.health = 78;
    state.slot = 2;
    state.inv = { 3: 34, 4: 18, 5: 12, 6: 14, 2: 20, 1: 9 };

    const px = Math.round(cx + Math.cos(angle) * 28.5);
    const pz = Math.round(cz + Math.sin(angle) * 28.5);
    const feet = SEA.high + 1.5;
    player.pos.set(px + 0.5, feet, pz + 0.5);
    player.vel.set(0, 0, 0);
    camera.fov = 70;
    camera.position.set(px + 0.5, feet + PLAYER.eye, pz + 0.5);
    camera.lookAt(wx + 0.5, SEA.high + 0.7, wz + 0.5);
    camera.updateProjectionMatrix();
    player.state.yaw = camera.rotation.y;
    player.state.pitch = camera.rotation.x;
    hud.toast('The sea is eating the seawall.');
    scenery.update(0.016, state.waterLevel, 4, player.pos);
    for (let i = -2; i <= 2; i += 2) {
      effects.burst(wx + alongX * i + 0.5, SEA.high + 0.9, wz + alongZ * i + 0.5, 0x9fe6ef, 7, 2.4);
    }
    effects.update(0.22);
    return;
  }

  if (name === 'build') {
    // A lighthouse tower on a stone footing in shallow water, the high tide lapping its apron.
    const angle = 2.42;
    const bx = Math.round(cx + Math.cos(angle) * 22);
    const bz = Math.round(cz + Math.sin(angle) * 22);
    const bh = world.topSolid(bx, bz);
    box(world, bx - 1, bh + 1, bz - 1, bx + 1, SEA.high - 1, bz + 1, STONE);
    box(world, bx - 2, SEA.high, bz - 2, bx + 2, SEA.high, bz + 2, STONE);
    world.set(bx - 2, SEA.high, bz - 2, AIR);
    effects.dissolve(bx - 2, SEA.high, bz - 2, STONE);
    world.set(bx + 2, SEA.high, bz + 2, AIR);
    effects.dissolve(bx + 2, SEA.high, bz + 2, STONE);
    box(world, bx, SEA.high + 1, bz, bx + 1, SEA.high + 11, bz + 1, WOOD);
    box(world, bx, SEA.high + 5, bz, bx + 1, SEA.high + 5, bz + 1, STONE);
    box(world, bx, SEA.high + 9, bz, bx + 1, SEA.high + 9, bz + 1, STONE);
    box(world, bx - 1, SEA.high + 12, bz - 1, bx + 2, SEA.high + 12, bz + 2, STONE);
    box(world, bx - 1, SEA.high + 13, bz - 1, bx + 2, SEA.high + 13, bz + 2, WOOD);
    world.set(bx, SEA.high + 14, bz, BEACON);
    for (const [ex, ez] of [[bx - 1, bz - 1], [bx + 1, bz - 1], [bx - 1, bz]]) {
      world.set(ex, SEA.high, ez, AIR);
      effects.dissolve(ex, SEA.high, ez, STONE);
    }

    state.mode = MODE_PLAY;
    state.tideTime = 18.4;
    state.waterLevel = 14.95;
    state.gems = 5;
    state.health = 57;
    state.slot = 1;
    state.inv = { 3: 22, 4: 6, 5: 9, 6: 4, 2: 16, 1: 7 };
    standOn(world, player, bx + 1, bz + 1, SEA.high + 15);
    player.state.yaw = -0.8;
    player.state.pitch = -0.35;
    camera.fov = 55;
    camera.position.set(bx + 19, SEA.high + 17, bz + 21);
    camera.lookAt(bx + 1, SEA.high + 8, bz + 1);
    camera.updateProjectionMatrix();
    hud.toast('Build above the salt line.');
    scenery.update(0.016, state.waterLevel, 5, player.pos);
    effects.burst(bx + 0.5, SEA.high + 0.4, bz + 0.5, 0x9fe6ef, 26, 3.4);
    effects.update(0.25);
    return;
  }

  // end: the beacon's win screen over the summit.
  state.mode = MODE_WON;
  state.gems = GEMS;
  state.time = 259;
  state.health = 68;
  state.waterLevel = SEA.high;
  state.tideTime = 20;
  for (const gem of world.state.gems) gem.taken = true;
  const beacon = world.state.beacon;
  player.pos.set(beacon.x + 2.2, beacon.y + 1, beacon.z + 1.4);
  player.state.yaw = 0.7;
  camera.fov = 52;
  camera.position.set(beacon.x + 26, beacon.top + 15, beacon.z + 30);
  camera.lookAt(beacon.x + 15, beacon.top - 2, beacon.z - 9);
  camera.updateProjectionMatrix();
  hud.showHud(true);
  hud.showScreen('win', { time: state.time, gems: GEMS });
  scenery.update(0.016, state.waterLevel, 6, player.pos);
}
