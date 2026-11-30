// The HUD and its screens: sunstone count, vigor, breath while swimming, the tide gauge, the hotbar,
// brief messages, and the title, pause, win and lose panels. Pure DOM, updated from the game's state.
import { BLOCKS, GEMS, HOTBAR, SEA, WATER, clockText } from './config.js';
import { FEATS, featCount } from './feats.js';

const SCREENS = ['title', 'pause', 'win', 'lose'];

export function createHud() {
  const $ = (id) => document.getElementById(id);
  const el = {
    hud: $('hud'),
    gems: $('gems'),
    pips: $('gem-pips'),
    featPips: $('feat-pips'),
    featCount: $('feat-count'),
    healthFill: $('health-fill'),
    healthNum: $('health-num'),
    breathRow: $('breath-row'),
    breathFill: $('breath-fill'),
    breathNum: $('breath-num'),
    tidePanel: $('tide-panel'),
    tideMarker: $('tide-marker'),
    tideLevel: $('tide-level'),
    tideState: $('tide-state'),
    tideKing: $('tide-king'),
    tideNextLabel: $('tide-next-label'),
    tideCount: $('tide-count'),
    tideArrow: $('tide-arrow'),
    tideWarning: $('tide-warning'),
    tideRisk: $('tide-risk'),
    tideWrack: $('tide-wrack'),
    seaClock: $('sea-clock'),
    hotbar: $('hotbar'),
    blockName: $('block-name'),
    toast: $('toast'),
    objective: $('objective'),
    compass: $('compass'),
    compassNeedle: $('compass-needle'),
    compassDist: $('compass-dist'),
    compassWhere: $('compass-where'),
    waterTint: $('water-tint'),
    vignette: $('vignette'),
    seedLabel: $('seed-label'),
    winTime: $('win-time'),
    winGems: $('win-gems'),
    winLost: $('win-lost'),
    winFell: $('win-fell'),
    winFeats: $('win-feats'),
    loseReason: $('lose-reason'),
    loseGems: $('lose-gems'),
    title: $('screen-title'),
    pause: $('screen-pause'),
    win: $('screen-win'),
    lose: $('screen-lose'),
  };

  for (let i = 0; i < GEMS; i += 1) {
    const pip = document.createElement('span');
    pip.className = 'pip';
    el.pips.appendChild(pip);
  }

  // One small diamond per Tidekeeper's feat; its tooltip names the deed and how to earn it.
  for (const feat of FEATS) {
    const pip = document.createElement('span');
    pip.className = 'feat-pip';
    pip.title = `${feat.name} — ${feat.hint}`;
    el.featPips.appendChild(pip);
  }

  const slots = HOTBAR.map((id, i) => {
    const slot = document.createElement('div');
    slot.className = 'slot';
    const color = BLOCKS[id].color.toString(16).padStart(6, '0');
    slot.innerHTML = `<span class="key">${i + 1}</span><span class="swatch" style="background:#${color}"></span><span class="count">0</span>`;
    el.hotbar.appendChild(slot);
    return slot;
  });

  let toastTimer = 0;
  let flashTimer = 0;

  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.remove('show');
    void el.toast.offsetWidth;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2600);
  }

  function flash() {
    el.vignette.classList.add('hit');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => el.vignette.classList.remove('hit'), 340);
  }

  function setSeed(seed) {
    el.seedLabel.textContent = `SEED ${String(seed).toUpperCase()}`;
  }

  function showScreen(name, data = null) {
    for (const key of SCREENS) el[key].classList.toggle('on', key === name);
    if (name === 'win' && data) {
      el.winTime.textContent = clockText(data.time);
      el.winGems.textContent = `${data.gems} / ${GEMS}`;
      el.winLost.textContent = String(data.lost ?? 0);
      if (el.winFell) el.winFell.textContent = String(data.fell ?? 0);
      if (el.winFeats) el.winFeats.textContent = `${data.feats ?? 0} / ${FEATS.length}`;
    }
    if (name === 'lose' && data) {
      el.loseReason.textContent = data.reason;
      el.loseGems.textContent = `${data.gems} / ${GEMS}`;
    }
  }

  /**
   * The sunstone compass: the needle turns to the nearest stone still in the rock, and the readout
   * gives its distance (with an arrow when it is buried below or still above the player's feet), so
   * a hunt across two shores does not stall in a corner of the wrong island. With the twelve gone it
   * swings to the summit beacon instead.
   */
  function aimCompass(player, world) {
    let dx = 0;
    let dy = 0;
    let dz = 0;
    let near = Infinity;
    let hunting = false;
    for (const gem of world.state.gems) {
      if (gem.taken) continue;
      const gx = gem.x + 0.5 - player.pos.x;
      const gy = gem.y + 0.5 - player.pos.y;
      const gz = gem.z + 0.5 - player.pos.z;
      const d = Math.hypot(gx, gy, gz);
      if (d >= near) continue;
      near = d;
      dx = gx;
      dy = gy;
      dz = gz;
      hunting = true;
    }
    if (!hunting) {
      const b = world.state.beacon;
      dx = b.x + 0.5 - player.pos.x;
      dy = b.y + 0.5 - player.pos.y;
      dz = b.z + 0.5 - player.pos.z;
      near = Math.hypot(dx, dy, dz);
    }
    // The stone's bearing in the body's own frame: the needle points up when it lies dead ahead,
    // right when it is off the right shoulder. The player's forward is (-sin yaw, -cos yaw).
    const bearing = Math.atan2(-dx, -dz);
    const turn = ((player.state.yaw - bearing) * 180) / Math.PI;
    el.compassNeedle.style.transform = `rotate(${turn.toFixed(1)}deg)`;
    el.compassDist.textContent = `${Math.round(near)} m${dy < -2.5 ? ' ↓' : dy > 2.5 ? ' ↑' : ''}`;
    el.compassWhere.textContent = hunting ? 'NEAREST SUNSTONE' : 'SUMMIT BEACON';
    el.compass.classList.toggle('found', !hunting);
  }

  function showHud(on) {
    el.hud.classList.toggle('hidden', !on);
  }

  function setUnderwater(under, deep) {
    el.waterTint.style.opacity = under ? (deep ? '0.82' : '0.55') : '0';
  }

  function update(state, tide, player, world) {
    el.gems.textContent = String(state.gems);
    const pips = el.pips.children;
    for (let i = 0; i < pips.length; i += 1) pips[i].classList.toggle('on', i < state.gems);

    // The Tidekeeper's feats: four optional side-goals, lit as they are earned.
    const featsDone = featCount(state.feats);
    const featPips = el.featPips.children;
    for (let i = 0; i < featPips.length; i += 1) featPips[i].classList.toggle('on', Boolean(state.feats?.[FEATS[i].id]));
    el.featCount.textContent = `${featsDone} / ${FEATS.length}`;

    const ratio = Math.max(0, Math.min(1, state.health / 100));
    el.healthFill.style.width = `${ratio * 100}%`;
    el.healthFill.style.background = `hsl(${Math.round(ratio * 118)}, 68%, ${Math.round(38 + ratio * 12)}%)`;
    el.healthNum.textContent = String(Math.ceil(state.health));

    // Breath: only in the water, or while it is still refilling after a dive.
    const breath = Math.max(0, Math.min(WATER.breath, state.breath ?? WATER.breath));
    const breathRatio = breath / WATER.breath;
    const swimming = player?.state?.inWater ?? false;
    el.breathRow.classList.toggle('hidden', !swimming && breathRatio >= 0.999);
    el.breathFill.style.width = `${breathRatio * 100}%`;
    el.breathNum.textContent = `${Math.ceil(breath)}s`;
    el.breathRow.classList.toggle('low', breathRatio < 0.4);

    // The tide forecast: where the sea is in its 40-second breath, which way it is going, how long
    // until it turns, and — in the last seconds of the flood — a warning to get clear of the salt
    // line before the water arrives. The marker rides the whole cycle so the next turn is readable
    // before the sea moves at all. Every fourth high water is a king tide: the forecast names it, the
    // warning comes earlier and louder, and the line it measures against is a block higher.
    const tideRatio = Math.max(0, Math.min(1, (tide.level - SEA.low) / ((tide.high ?? SEA.high) - SEA.low)));
    el.tideMarker.style.left = `${Math.max(0, Math.min(1, tide.phase ?? 0)) * 100}%`;
    el.tideLevel.textContent = `${tide.level.toFixed(1)} m`;
    el.tideState.textContent = tide.rising ? 'RISING' : 'FALLING';
    el.tideArrow.textContent = tide.rising ? '▲' : '▼';
    const secs = Math.max(1, Math.ceil(tide.nextIn));
    el.tideNextLabel.textContent = tide.rising ? 'HIGH WATER' : 'LOW WATER';
    el.tideCount.textContent = `IN ${secs} s`;
    const nextKing = Boolean(tide.nextHighKing);
    const flood = tide.rising && tide.nextIn <= (nextKing ? SEA.kingWarn : SEA.warn);
    const slack = !tide.rising && tide.nextIn >= SEA.period / 2 - 3;
    const kingSlack = slack && Boolean(tide.king);
    const stormy = Boolean(state.stormy);
    el.tidePanel.classList.toggle('flood', (flood || slack) && !stormy);
    el.tidePanel.classList.toggle('king', (nextKing || kingSlack) && !stormy);
    el.tidePanel.classList.toggle('storm', stormy);
    el.tideWarning.classList.toggle('on', flood || slack || stormy);
    if (stormy) el.tideWarning.textContent = `⚠ STORM SURGE — WAVES TO ${(state.stormSplash ?? tide.level).toFixed(1)} m`;
    else if (flood && nextKing) el.tideWarning.textContent = `⚠ KING TIDE IN ${secs} s — ONE BLOCK ABOVE THE SALT LINE`;
    else if (flood) el.tideWarning.textContent = `⚠ HIGH WATER IN ${secs} s — GET ABOVE THE SALT LINE`;
    else if (kingSlack) el.tideWarning.textContent = '⚠ KING TIDE — THE SEA IS A BLOCK ABOVE THE SALT LINE';
    else if (slack) el.tideWarning.textContent = '⚠ HIGH WATER — THE SEA IS OVER THE SALT LINE';

    // The king-tide chip: named while its tide is in the water, otherwise a count of the high waters
    // still to come before it, so the one flood that goes a block further is never a surprise.
    if (el.tideKing) {
      const tides = tide.tidesToKing ?? 0;
      const named = Boolean(tide.king) || kingSlack;
      el.tideKing.textContent = named ? 'KING TIDE' : tides === 1 ? 'KING NEXT HIGH' : `KING IN ${tides} HIGHS`;
      el.tideKing.classList.toggle('on', named);
      el.tideKing.classList.toggle('soon', !named && tides <= 1);
    }

    const hour = tideRatio < 0.18 ? 'DAWN' : tideRatio < 0.72 ? 'AFTERNOON' : 'DUSK';
    el.seaClock.textContent = `SEA CLOCK · ${hour}`;
    el.seaClock.classList.toggle('dusk', tideRatio >= 0.72);
    const lineName = nextKing ? 'KING LINE' : 'SALT LINE';
    if (state.atRisk > 0) {
      el.tideRisk.textContent = `${state.atRisk} OF YOUR STONES BELOW THE ${lineName}`;
      el.tideRisk.classList.add('danger');
    } else {
      const line = nextKing ? SEA.king : SEA.high;
      el.tideRisk.textContent = `${lineName} ${line.toFixed(1)} m · ALL CLEAR`;
      el.tideRisk.classList.remove('danger');
    }

    // The ebb's wrack: how much weirstone is still waiting on the sand for the flood.
    const wrack = world.wrackRemaining?.() ?? 0;
    el.tideWrack.classList.toggle('hidden', wrack <= 0);
    if (wrack > 0) el.tideWrack.textContent = `EBB WRACK · ${wrack} WEIRSTONE ASHORE`;

    slots.forEach((slot, i) => {
      const id = HOTBAR[i];
      slot.querySelector('.count').textContent = String(state.inv[id] ?? 0);
      slot.classList.toggle('active', state.slot === i);
    });
    el.blockName.textContent = BLOCKS[HOTBAR[state.slot]].name;

    aimCompass(player, world);

    if (state.gems >= GEMS) {
      const b = world.state.beacon;
      const d = Math.round(Math.hypot(player.pos.x - b.x - 0.5, player.pos.z - b.z - 0.5));
      el.objective.textContent = `BEACON ${d} m · CLIMB TO THE SUMMIT`;
      el.objective.classList.add('ready');
    } else {
      el.objective.textContent = `SUNSTONES ${state.gems} / ${GEMS} · SEARCH BOTH SHORES`;
      el.objective.classList.remove('ready');
    }
  }

  return { update, toast, flash, setSeed, showScreen, showHud, setUnderwater, el };
}
