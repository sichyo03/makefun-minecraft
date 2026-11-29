// The HUD and its screens: sunstone count, vigor, the tide gauge, the hotbar, brief messages,
// and the title, pause, win and lose panels. Pure DOM, updated from the game's state.
import { BLOCKS, GEMS, HOTBAR, SEA, clockText } from './config.js';

const SCREENS = ['title', 'pause', 'win', 'lose'];

export function createHud() {
  const $ = (id) => document.getElementById(id);
  const el = {
    hud: $('hud'),
    gems: $('gems'),
    pips: $('gem-pips'),
    healthFill: $('health-fill'),
    healthNum: $('health-num'),
    tideFill: $('tide-fill'),
    tideLevel: $('tide-level'),
    tideState: $('tide-state'),
    tideNext: $('tide-next'),
    tideArrow: $('tide-arrow'),
    tideRisk: $('tide-risk'),
    tideWrack: $('tide-wrack'),
    seaClock: $('sea-clock'),
    hotbar: $('hotbar'),
    blockName: $('block-name'),
    toast: $('toast'),
    objective: $('objective'),
    waterTint: $('water-tint'),
    vignette: $('vignette'),
    seedLabel: $('seed-label'),
    winTime: $('win-time'),
    winGems: $('win-gems'),
    winLost: $('win-lost'),
    winFell: $('win-fell'),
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
    }
    if (name === 'lose' && data) {
      el.loseReason.textContent = data.reason;
      el.loseGems.textContent = `${data.gems} / ${GEMS}`;
    }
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

    const ratio = Math.max(0, Math.min(1, state.health / 100));
    el.healthFill.style.width = `${ratio * 100}%`;
    el.healthFill.style.background = `hsl(${Math.round(ratio * 118)}, 68%, ${Math.round(38 + ratio * 12)}%)`;
    el.healthNum.textContent = String(Math.ceil(state.health));

    const tideRatio = Math.max(0, Math.min(1, (tide.level - SEA.low) / (SEA.high - SEA.low)));
    el.tideFill.style.width = `${tideRatio * 100}%`;
    el.tideFill.classList.toggle('high', tideRatio > 0.72);
    el.tideLevel.textContent = `${tide.level.toFixed(1)} m`;
    el.tideState.textContent = tide.rising ? 'RISING' : 'FALLING';
    el.tideArrow.textContent = tide.rising ? '▲' : '▼';
    el.tideNext.textContent = `${tide.nextLabel} TIDE IN ${Math.max(1, Math.ceil(tide.nextIn))} s`;
    const hour = tideRatio < 0.18 ? 'DAWN' : tideRatio < 0.72 ? 'AFTERNOON' : 'DUSK';
    el.seaClock.textContent = `SEA CLOCK · ${hour}`;
    el.seaClock.classList.toggle('dusk', tideRatio >= 0.72);
    if (state.atRisk > 0) {
      el.tideRisk.textContent = `${state.atRisk} OF YOUR STONES BELOW THE SALT LINE`;
      el.tideRisk.classList.add('danger');
    } else {
      el.tideRisk.textContent = `SALT LINE ${SEA.high.toFixed(1)} m · ALL CLEAR`;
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
