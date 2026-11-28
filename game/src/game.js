// The rules of a Tideforge run: the tidal clock, the health a submerged player loses, mining and
// placing through the voxel ray, the tide eating the shore, the eight sunstones and the beacon
// that ends the run — plus the ways it can end badly.
import { AIR, BEACON, BEDROCK, BLOCKS, ERODE, GEMS, HOTBAR, PLAYER, SEA, START_INV, SUNSTONE } from './config.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_PAUSED = 'paused';
export const MODE_WON = 'won';
export const MODE_LOST = 'lost';

export function createGame(world, player, hooks = {}) {
  const state = {
    mode: MODE_TITLE,
    time: 0,
    tideTime: 0,
    waterLevel: SEA.low,
    gems: 0,
    health: PLAYER.maxHealth,
    slot: 0,
    inv: { ...START_INV },
    mineTimer: 0,
    placeTimer: 0,
    erodeTimer: 0,
    cause: '',
    lastRising: true,
    hurtCooldown: 0,
    wasDeep: false,
  };
  const ps = player.state;
  const toast = (text) => hooks.toast?.(text);

  /** The tide's height right now, where it is in its 40-second breath, and when it turns. */
  function tideInfo() {
    const phase = (state.tideTime % SEA.period) / SEA.period;
    const level = SEA.low + (SEA.high - SEA.low) * 0.5 * (1 - Math.cos(2 * Math.PI * phase));
    const rising = phase < 0.5;
    const nextIn = rising ? (0.5 - phase) * SEA.period : (1 - phase) * SEA.period;
    return { level, phase, rising, nextIn, nextLabel: rising ? 'HIGH' : 'LOW' };
  }

  function reset(mode = MODE_PLAY) {
    world.generate();
    player.spawn(world);
    state.mode = mode;
    state.time = 0;
    state.tideTime = 0;
    state.waterLevel = SEA.low;
    state.gems = 0;
    state.health = PLAYER.maxHealth;
    state.slot = 0;
    state.inv = { ...START_INV };
    state.mineTimer = 0;
    state.placeTimer = 0;
    state.erodeTimer = 0;
    state.cause = '';
    state.lastRising = true;
    state.hurtCooldown = 0;
    state.wasDeep = false;
    hooks.onReset?.();
  }

  function lose(cause) {
    if (state.mode !== MODE_PLAY) return;
    state.mode = MODE_LOST;
    state.cause = cause;
    hooks.lose?.(cause);
  }

  function win() {
    if (state.mode !== MODE_PLAY) return;
    state.mode = MODE_WON;
    hooks.win?.();
  }

  function mineSwing() {
    const hit = player.pick(world);
    if (!hit) return;
    const id = hit.id;
    if (id === BEDROCK) {
      toast('Understone will not break.');
      return;
    }
    if (id === BEACON) {
      toast(state.gems >= GEMS ? 'The beacon is lit by sunstones, not by hand.' : 'The beacon sleeps. It wants all eight sunstones.');
      return;
    }
    world.set(hit.x, hit.y, hit.z, AIR);
    if (id === SUNSTONE) {
      world.takeGem(hit.x, hit.y, hit.z);
      state.gems += 1;
      hooks.gem?.(hit, state.gems);
      if (state.gems >= GEMS) toast('All eight sunstones. Climb to the summit beacon!');
      else toast(`Sunstone ${state.gems} of ${GEMS}`);
    } else {
      state.inv[id] = (state.inv[id] || 0) + 1;
      hooks.mine?.(hit);
    }
  }

  function placeSwing() {
    const id = HOTBAR[state.slot];
    if ((state.inv[id] || 0) <= 0) {
      toast(`No ${BLOCKS[id].name} left — mine some.`);
      return;
    }
    const hit = player.pick(world);
    if (!hit) return;
    const cell = hit.prev;
    if (cell.y < 1 || cell.y >= world.height) return;
    if (world.get(cell.x, cell.y, cell.z) !== AIR) return;
    if (player.overlapsCell(cell.x, cell.y, cell.z)) return;
    world.set(cell.x, cell.y, cell.z, id);
    state.inv[id] -= 1;
    hooks.place?.(cell, id);
  }

  /**
   * The tide's teeth: pick a stone of the tidal band that the sea now covers and a face of which
   * touches open water, and dissolve it. Column tops go first, then the submerged faces of walls
   * and towers, so a low build loses its feet even when its roof is still dry.
   */
  function erodeTick() {
    let eaten = 0;
    const ceiling = Math.min(ERODE.max, state.waterLevel);
    for (let attempt = 0; attempt < 70 && eaten < ERODE.perTick; attempt += 1) {
      const x = 1 + Math.floor(Math.random() * (world.width - 2));
      const z = 1 + Math.floor(Math.random() * (world.depth - 2));
      const top = world.topSolid(x, z);
      let y = top;
      if (!(y >= ERODE.min && y <= ceiling)) {
        y = Math.floor(ERODE.min + Math.random() * Math.max(1, ceiling - ERODE.min));
      }
      if (y < ERODE.min || y > ceiling) continue;
      const id = world.get(x, y, z);
      if (!BLOCKS[id].erodable) continue;
      const exposed =
        world.get(x + 1, y, z) === AIR || world.get(x - 1, y, z) === AIR ||
        world.get(x, y, z + 1) === AIR || world.get(x, y, z - 1) === AIR ||
        world.get(x, y + 1, z) === AIR || state.waterLevel > y + 0.55;
      if (!exposed) continue;
      world.set(x, y, z, AIR);
      hooks.erode?.({ x, y, z, id });
      eaten += 1;
    }
  }

  function step(dt, controls) {
    if (state.mode !== MODE_PLAY) return;
    state.time += dt;
    state.tideTime += dt;
    const tide = tideInfo();
    state.waterLevel = tide.level;
    if (tide.rising !== state.lastRising) {
      state.lastRising = tide.rising;
      toast(tide.rising ? 'The tide turns. The sea climbs.' : 'The tide falls. Gather what it left.');
    }

    player.look(controls.lookX || 0, controls.lookY || 0);
    if (controls.slot >= 0 && controls.slot < HOTBAR.length) state.slot = controls.slot;

    player.update(dt, controls, world, state.waterLevel);
    if (ps.splash) hooks.splash?.();

    if (ps.impact > 0) {
      state.health -= ps.impact;
      hooks.hurt?.();
      toast('That was a long way down.');
    }

    let drain = 0;
    if (ps.headUnder) drain += 8;
    if (ps.deep) drain += 9;
    if (drain > 0) {
      state.health -= drain * dt;
      state.hurtCooldown -= dt;
      if (state.hurtCooldown <= 0) {
        state.hurtCooldown = 1.15;
        hooks.hurt?.();
      }
      if (ps.deep && !state.wasDeep) toast('Deep water — swim up or drown.');
    } else {
      state.health = Math.min(PLAYER.maxHealth, state.health + 6 * dt);
    }
    state.wasDeep = ps.deep;
    if (state.health <= 0) {
      state.health = 0;
      lose(ps.deep ? 'The deep took you. The sea keeps its own.' : 'You drowned beneath the tide.');
      return;
    }

    state.mineTimer -= dt;
    state.placeTimer -= dt;
    if (controls.mine && state.mineTimer <= 0) {
      state.mineTimer = 0.24;
      mineSwing();
    }
    if (controls.place && state.placeTimer <= 0) {
      state.placeTimer = 0.22;
      placeSwing();
    }

    state.erodeTimer += dt;
    if (state.erodeTimer >= ERODE.interval) {
      state.erodeTimer = 0;
      erodeTick();
    }

    if (state.gems >= GEMS) {
      const b = world.state.beacon;
      const dx = player.pos.x - (b.x + 0.5);
      const dz = player.pos.z - (b.z + 0.5);
      const dy = player.pos.y - b.y;
      if (Math.hypot(dx, dz) < 3.4 && dy > -2 && dy < 7) win();
    }
  }

  function beaconDistance() {
    const b = world.state.beacon;
    return Math.hypot(player.pos.x - b.x - 0.5, player.pos.z - b.z - 0.5);
  }

  reset(MODE_TITLE);
  return { state, tideInfo, reset, step, beaconDistance };
}
