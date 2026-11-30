// The rules of a Tideforge run: the tidal clock, the breath a submerged player spends, mining and
// placing through the voxel ray, the tide eating the shore, the twelve sunstones and the beacon
// that ends the run — plus the ways it can end badly.
import { AIR, BEACON, BEDROCK, BLOCKS, EBB, ERODE, GEMS, HOTBAR, PLAYER, SEA, START_INV, SUNSTONE, WATER, WRACK, isKingTide, tideHighOf } from './config.js';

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
    // The line this tide climbs to (staining, the crabs' shore) and the line of the next high water
    // (what the forecast warns about and what the risk count measures against).
    tideReach: SEA.high,
    nextReach: SEA.high,
    king: false,
    gems: 0,
    health: PLAYER.maxHealth,
    breath: WATER.breath,
    breathWarned: false,
    swimSeen: false,
    slot: 0,
    inv: { ...START_INV },
    mineTimer: 0,
    placeTimer: 0,
    erodeTimer: 0,
    cause: '',
    lastRising: true,
    hurtCooldown: 0,
    wasDeep: false,
    campSeen: false,
    bridgeSeen: false,
    bridgeToast: 0,
    // Stones the player set down, keyed "x,y,z", so the tide's toll can be counted.
    placed: new Map(),
    atRisk: 0,
    workEaten: 0,
    riskToast: 0,
    riskTimer: 0,
    ebbSeen: false,
    wrackToast: 0,
    // Rim blocks that slid into the sea after the tide (or a pick) took their footing.
    crumbles: 0,
    rimSeen: false,
    // The wider give-way: blocks of unsupported stonework brought down as a mass.
    fell: 0,
    fallSeen: false,
  };
  const ps = player.state;
  const toast = (text) => hooks.toast?.(text);
  // The columns the Saltspan was built on, so the tide eating it can be called out.
  const bridgeCols = new Set();
  function indexBridge() {
    bridgeCols.clear();
    for (const cell of world.state.bridge?.cells ?? []) bridgeCols.add(`${cell.x},${cell.z}`);
  }

  /**
   * The tide's height right now, where it is in its 40-second breath, and when it turns. Every
   * fourth high water is a king tide: that cycle climbs a block over the salt line, so the forecast
   * also carries which line the sea is climbing to and how many tides off the next king is.
   */
  function tideInfo() {
    const cycle = Math.floor(state.tideTime / SEA.period);
    const phase = (state.tideTime % SEA.period) / SEA.period;
    const high = tideHighOf(cycle);
    const king = high > SEA.high;
    const level = SEA.low + (high - SEA.low) * 0.5 * (1 - Math.cos(2 * Math.PI * phase));
    const rising = phase < 0.5;
    const nextIn = rising ? (0.5 - phase) * SEA.period : (1 - phase) * SEA.period;
    // The next high water the sea will reach: this cycle's while it climbs, the next after slack.
    const nextHighCycle = rising ? cycle : cycle + 1;
    const nextHigh = tideHighOf(nextHighCycle);
    const tidesToKing = (SEA.kingEvery - ((nextHighCycle + 1) % SEA.kingEvery)) % SEA.kingEvery;
    return {
      level, phase, rising, nextIn, nextLabel: rising ? 'HIGH' : 'LOW',
      cycle, high, king, nextHigh, nextHighKing: nextHigh > SEA.high, tidesToKing,
    };
  }

  function reset(mode = MODE_PLAY) {
    world.generate();
    player.spawn(world);
    state.mode = mode;
    state.time = 0;
    state.tideTime = 0;
    state.waterLevel = SEA.low;
    state.tideReach = SEA.high;
    state.nextReach = SEA.high;
    state.king = false;
    state.gems = 0;
    state.health = PLAYER.maxHealth;
    state.breath = WATER.breath;
    state.breathWarned = false;
    state.swimSeen = false;
    state.slot = 0;
    state.inv = { ...START_INV };
    state.mineTimer = 0;
    state.placeTimer = 0;
    state.erodeTimer = 0;
    state.cause = '';
    state.lastRising = true;
    state.hurtCooldown = 0;
    state.wasDeep = false;
    state.campSeen = false;
    state.bridgeSeen = false;
    state.bridgeToast = 0;
    state.placed.clear();
    state.atRisk = 0;
    state.workEaten = 0;
    state.riskToast = 0;
    state.riskTimer = 0;
    state.ebbSeen = false;
    state.wrackToast = 0;
    state.crumbles = 0;
    state.rimSeen = false;
    state.fell = 0;
    state.fallSeen = false;
    indexBridge();
    // Every run opens on low water, so the ebb has already left its wrack along the shore.
    world.scatterWrack(WRACK.nodes);
    hooks.wrack?.([...world.state.wrack]);
    hooks.onReset?.();
  }

  /**
   * How many of the player's own stones stand where the next high tide will reach them — measured
   * against the king line when a king tide is the next one due, so a stone that survives a normal
   * flood but not the one after it is counted before the sea ever touches it. Weirstone is the
   * sea's own gift and cannot be eaten, so it never counts against either line.
   */
  function refreshRisk() {
    let n = 0;
    for (const [key, id] of state.placed) {
      if (!BLOCKS[id]?.erodable) continue;
      if (Number(key.split(',')[1]) + 1 <= state.nextReach) n += 1;
    }
    state.atRisk = n;
    return n;
  }

  /**
   * The shore gives way. A thin lip slides into the hole its footing left; a wider mass of stone
   * left without a footing comes down as one piece until it meets something solid. The player's own
   * stones go with it, and the run counts everything the sea brings down. Anything that would come
   * down on the player is left standing, so the sea can never bury them in their own wall.
   */
  function giveWay(x, y, z, bySea) {
    const avoid = (cx, cy, cz) => player.overlapsCell(cx, cy, cz);
    const rim = world.settleRim(x, y, z, avoid);
    const fell = world.collapseLoose(x, y, z, avoid);
    if (rim.length === 0 && fell.length === 0) return;
    let own = false;
    for (const group of [rim, fell]) {
      for (const cell of group) {
        const key = `${cell.x},${cell.y},${cell.z}`;
        const id = state.placed.get(key);
        if (id === undefined) continue;
        own = true;
        state.placed.delete(key);
        state.placed.set(`${cell.x},${cell.to},${cell.z}`, id);
      }
    }
    if (rim.length > 0) hooks.crumble?.(rim);
    if (fell.length > 0) hooks.fell?.(fell);
    if (!bySea) return;
    state.crumbles += rim.length;
    state.fell += fell.length;
    if (own && state.riskToast <= 0) {
      state.riskToast = 7;
      toast('The sea undermines the shore — set your stones higher.');
    }
    if (rim.length > 0 && !state.rimSeen) {
      state.rimSeen = true;
      toast('The rim gives way — the sea is taking the shore with it.');
    }
    if (fell.length > 0 && !state.fallSeen) {
      state.fallSeen = true;
      toast('The footing is gone — unsupported stonework comes down.');
    }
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
      toast(state.gems >= GEMS ? 'The beacon is lit by sunstones, not by hand.' : 'The beacon sleeps. It wants all twelve sunstones.');
      return;
    }
    world.set(hit.x, hit.y, hit.z, AIR);
    state.placed.delete(`${hit.x},${hit.y},${hit.z}`);
    giveWay(hit.x, hit.y, hit.z, false);
    if (id === SUNSTONE) {
      world.takeGem(hit.x, hit.y, hit.z);
      state.gems += 1;
      hooks.gem?.(hit, state.gems);
      if (state.gems >= GEMS) toast('All twelve sunstones. Climb to the summit beacon!');
      else toast(`Sunstone ${state.gems} of ${GEMS}`);
    } else if (id === EBB) {
      // A stranded weirstone: only carrying it off before the flood keeps it.
      const node = world.claimWrack(hit.x, hit.y, hit.z);
      state.inv[EBB] = (state.inv[EBB] || 0) + (node ? WRACK.yield : 1);
      hooks.mine?.(hit);
      if (!state.ebbSeen) {
        state.ebbSeen = true;
        toast('Weirstone — the sea cannot eat it. Build your crossing with it.');
      }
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
    state.placed.set(`${cell.x},${cell.y},${cell.z}`, id);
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
      if (state.placed.delete(`${x},${y},${z}`)) {
        state.workEaten += 1;
        if (state.riskToast <= 0) {
          state.riskToast = 7;
          toast('The tide eats your stonework. Build higher than the salt line.');
        }
      }
      hooks.erode?.({ x, y, z, id });
      giveWay(x, y, z, true);
      const bridge = world.state.bridge;
      if (bridge && state.bridgeToast <= 0 && bridgeCols.has(`${x},${z}`) && y >= bridge.deck - 4 && y <= bridge.deck + 1) {
        state.bridgeToast = 9;
        toast('The tide eats the Saltspan. Mend it, or wade.');
      }
      eaten += 1;
    }
  }

  function step(dt, controls) {
    if (state.mode !== MODE_PLAY) return;
    state.time += dt;
    state.tideTime += dt;
    const tide = tideInfo();
    state.waterLevel = tide.level;
    state.tideReach = tide.high;
    state.nextReach = tide.nextHigh;
    state.king = tide.king;
    if (tide.rising !== state.lastRising) {
      state.lastRising = tide.rising;
      if (tide.rising) {
        // The ebb: the sea leaves its wrack behind on the shore it just gave up. A king tide bared a
        // block more of the shore on its way out, so that ebb strands its weirstone a block higher.
        const risk = refreshRisk();
        const previous = tide.cycle - 1;
        const lift = previous >= 0 && isKingTide(previous) ? 1 : 0;
        const count = WRACK.min + Math.floor(Math.random() * (WRACK.max - WRACK.min + 1));
        const stranded = world.scatterWrack(count, lift);
        hooks.wrack?.(stranded);
        const parts = [];
        if (tide.king) parts.push('a KING TIDE is coming — one block over the salt line');
        if (stranded.length > 0) parts.push(`${stranded.length} weirstone stranded on the shore`);
        if (risk > 0) parts.push(`${risk} of your stones below the ${tide.nextHighKing ? 'king line' : 'salt line'}`);
        toast(parts.length > 0 ? `Low water — ${parts.join('; ')}.` : 'Low water. The sea draws back.');
      } else {
        // The flood: whatever weirstone still lies on the sand is taken back by the sea.
        const lost = world.washWrack();
        hooks.wash?.(lost);
        if (tide.king) {
          toast(`KING TIDE — the sea stands a block over the salt line${lost.length > 0 ? ` and takes back ${lost.length} weirstone` : ''}.`);
        } else if (lost.length > 0) {
          toast(`High water — the flood takes back ${lost.length} weirstone.`);
        } else {
          const risk = refreshRisk();
          toast(risk > 0
            ? `High water — the sea climbs over ${risk} of your stones.`
            : 'High water. The sea takes the shore.');
        }
      }
    }
    state.riskTimer += dt;
    if (state.riskTimer >= 0.4) {
      state.riskTimer = 0;
      refreshRisk();
    }
    state.riskToast = Math.max(0, state.riskToast - dt);

    player.look(controls.lookX || 0, controls.lookY || 0);
    if (controls.slot >= 0 && controls.slot < HOTBAR.length) state.slot = controls.slot;

    player.update(dt, controls, world, state.waterLevel);
    if (ps.splash) {
      hooks.splash?.(ps.splashPower);
      if (!state.swimSeen) {
        state.swimSeen = true;
        toast('The sea floats you — hold Space to kick for the surface.');
      }
    }
    if (ps.swim) hooks.swim?.();

    // Water can be swum now: the sea lifts a body to the surface, so a splash costs nothing. Only a
    // head kept under spends breath, and only a breath spent to nothing starts taking vigor — a
    // diver has seconds to kick back up, not a single mouthful of water to lose the run.
    if (ps.headUnder) {
      state.breath = Math.max(0, state.breath - dt);
      if (state.breath <= 0) {
        state.health -= WATER.drown * dt;
        state.hurtCooldown -= dt;
        if (state.hurtCooldown <= 0) {
          state.hurtCooldown = 1.1;
          hooks.hurt?.();
        }
        if (!state.breathWarned) {
          state.breathWarned = true;
          toast('No breath left — kick for the surface!');
        }
      } else if (state.breath < WATER.breath * 0.4 && !state.breathWarned) {
        state.breathWarned = true;
        toast('Breath is running out — kick for the surface.');
      }
    } else {
      state.breath = Math.min(WATER.breath, state.breath + WATER.recover * dt);
      if (state.breath > WATER.breath * 0.9) state.breathWarned = false;
      state.health = Math.min(PLAYER.maxHealth, state.health + 6 * dt);
    }
    state.wasDeep = ps.deep;
    if (state.health <= 0) {
      state.health = 0;
      lose('You drowned beneath the tide. The sea keeps its own.');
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

    const camp = world.state.camp;
    if (camp && !state.campSeen && Math.hypot(player.pos.x - camp.x - 0.5, player.pos.z - camp.z - 0.5) < 9) {
      state.campSeen = true;
      toast('The Drift Camp — someone outran this tide, and left a sunstone on the cairn.');
    }

    state.bridgeToast = Math.max(0, state.bridgeToast - dt);
    const bridge = world.state.bridge;
    if (bridge?.cells.length && !state.bridgeSeen) {
      const near = Math.hypot(player.pos.x - bridge.mid.x - 0.5, player.pos.z - bridge.mid.z - 0.5);
      if (near < 9) {
        state.bridgeSeen = true;
        toast('The Saltspan — the old crossing. Dry at low tide, knee-deep at high.');
      }
    }

    // Loose sand settles under gravity: anything the tide, a pick or a misplaced hand has left
    // hanging in the air drops to where it can rest, and its placed-stone record rides down with it.
    const sandMoved = world.settleSand?.() ?? [];
    if (sandMoved.length > 0) {
      for (const cell of sandMoved) {
        const oldKey = `${cell.x},${cell.y},${cell.z}`;
        const newKey = `${cell.x},${cell.to},${cell.z}`;
        const id = state.placed.get(oldKey);
        if (id !== undefined) {
          state.placed.delete(oldKey);
          state.placed.set(newKey, id);
        }
      }
      hooks.sandFall?.(sandMoved);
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
  return { state, tideInfo, reset, step, beaconDistance, refreshRisk };
}
