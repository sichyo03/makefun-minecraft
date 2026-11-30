// The sky's own tide: rain that thickens as the water climbs, and thunder that breaks over the
// channel when high water lands at dusk. Drops fall through the air and vanish into the sea,
// lightning finds the tallest stone on a shore, and the storm spends itself as the ebb returns.
//
// Storm surge: when a storm is running the weather stops being scenery. Waves splash a block above
// the current waterline and can erode there (spray and a splash), and the HUD names the danger a
// STORM SURGE with a warning. Erosion, wet-stone staining, weirstone wrack and shore-crab
// behaviour follow the splash line for as long as the storm lasts.
import { SEA, WORLD } from './config.js';

const DROP_COUNT = 900;
const AREA = 150;
const TOP = 46;

export function createWeather(THREE, scene, world, { audio, effects, game }) {
  const cx = (world.width - 1) / 2;
  const cz = (world.depth - 1) / 2;

  const positions = new Float32Array(DROP_COUNT * 3);
  const velocities = new Float32Array(DROP_COUNT * 3);
  const rand = (n) => Math.random() * n;

  function resetDrop(i, waterLevel) {
    const x = cx + (Math.random() - 0.5) * AREA;
    const z = cz + (Math.random() - 0.5) * AREA;
    const y = TOP + Math.random() * 12;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    velocities[i * 3] = -0.6 + Math.random() * 1.2;
    velocities[i * 3 + 1] = -(9 + Math.random() * 6);
    velocities[i * 3 + 2] = -0.6 + Math.random() * 1.2;
  }

  for (let i = 0; i < DROP_COUNT; i += 1) resetDrop(i, SEA.low);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xcfeaf0,
    size: 0.09,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  scene.add(points);

  const beacon = world.state.beacon;
  const strikeX = beacon.x + 0.5;
  const strikeZ = beacon.z + 0.5;
  const strikeY = beacon.top + 2;
  const lightning = new THREE.PointLight(0xeaf2ff, 0, 120, 1.6);
  lightning.position.set(strikeX, strikeY, strikeZ);
  scene.add(lightning);

  let flash = 0;
  let thunderTimer = 0;
  let nextStrike = 4 + Math.random() * 6;
  let strikeCooldown = 0;

  // Storm surge state: an unpredictable, weather-driven spell that splashes a block above the sea.
  let stormActive = false;
  let stormTimer = 0;
  let nextStorm = 5 + Math.random() * 12;
  let splashTimer = 0;

  function sinkOf(waterLevel) {
    return Math.max(0, Math.min(1, (waterLevel - SEA.low) / (SEA.high - SEA.low)));
  }

  function setStormState(active, waterLevel) {
    stormActive = active;
    if (game && game.state) {
      game.state.stormy = stormActive;
      game.state.stormSplash = stormActive ? waterLevel + 1 : waterLevel;
    }
  }

  function clear() {
    for (let i = 0; i < DROP_COUNT; i += 1) resetDrop(i, SEA.low);
    geometry.attributes.position.needsUpdate = true;
    material.opacity = 0;
    flash = 0;
    lightning.intensity = 0;
    thunderTimer = 0;
    strikeCooldown = 0;
    nextStrike = 4 + Math.random() * 6;
    stormActive = false;
    stormTimer = 0;
    nextStorm = 5 + Math.random() * 12;
    splashTimer = 0;
    setStormState(false, SEA.low);
  }

  function update(dt, waterLevel, playerPos) {
    // Advance the storm clock: spells come and go on their own, never on the tide's schedule.
    if (stormActive) {
      stormTimer -= dt;
      if (stormTimer <= 0) {
        stormActive = false;
        nextStorm = 14 + Math.random() * 26;
        setStormState(false, waterLevel);
      }
    } else {
      nextStorm -= dt;
      if (nextStorm <= 0) {
        stormActive = true;
        stormTimer = 9 + Math.random() * 17;
        splashTimer = 0.6;
        setStormState(true, waterLevel);
      }
    }
    setStormState(stormActive, waterLevel);

    const sink = sinkOf(waterLevel);
    let intensity = 0.18 + sink * 0.82;
    if (stormActive) intensity = Math.max(intensity, 0.86);
    material.opacity = 0.12 + intensity * 0.55;
    const windX = (0.9 + sink * 1.6 + Math.sin((waterLevel + 1) * 0.7) * 0.6) * (stormActive ? 1.7 : 1);
    const windZ = (-0.4 + Math.cos((waterLevel + 2) * 0.5) * 0.5) * (stormActive ? 1.5 : 1);

    for (let i = 0; i < DROP_COUNT; i += 1) {
      if (i / DROP_COUNT > intensity) {
        positions[i * 3 + 1] = TOP + 30;
        continue;
      }
      positions[i * 3] += (velocities[i * 3] + windX) * dt;
      positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
      positions[i * 3 + 2] += (velocities[i * 3 + 2] + windZ) * dt;
      if (positions[i * 3 + 1] < waterLevel + 0.2) {
        resetDrop(i, waterLevel);
      }
      if (positions[i * 3] < cx - AREA / 2) positions[i * 3] = cx + AREA / 2;
      if (positions[i * 3] > cx + AREA / 2) positions[i * 3] = cx - AREA / 2;
      if (positions[i * 3 + 2] < cz - AREA / 2) positions[i * 3 + 2] = cz + AREA / 2;
      if (positions[i * 3 + 2] > cz + AREA / 2) positions[i * 3 + 2] = cz - AREA / 2;
    }
    geometry.attributes.position.needsUpdate = true;

    // Storm splash: waves break above the waterline, throwing spray and sound.
    if (stormActive) {
      splashTimer -= dt;
      if (splashTimer <= 0) {
        splashTimer = 1.4 + Math.random() * 1.9;
        const sx = cx + (Math.random() - 0.5) * AREA * 0.75;
        const sz = cz + (Math.random() - 0.5) * AREA * 0.75;
        if (effects && typeof effects.splash === 'function') effects.splash(sx, waterLevel + 0.1, sz, 0.35 + Math.random() * 0.5);
        if (Math.random() < 0.4 && audio && typeof audio.splash === 'function') audio.splash();
      }
    }

    strikeCooldown -= dt;
    const strikeReady = stormActive || sink > 0.72;
    if (strikeReady && strikeCooldown <= 0) {
      strikeCooldown = stormActive ? 3 + Math.random() * 5 : nextStrike;
      nextStrike = 5 + Math.random() * 9;
      flash = 1;
      thunderTimer = 0.25 + Math.random() * 0.9;
      if (effects && typeof effects.burst === 'function') {
        effects.burst(strikeX, strikeY, strikeZ, 0xeaf2ff, 18, 4.0);
      }
    }
    if (flash > 0) {
      flash = Math.max(0, flash - dt * 4.2);
      lightning.intensity = flash * 9;
    } else {
      lightning.intensity = 0;
    }
    if (thunderTimer > 0) {
      thunderTimer -= dt;
      if (thunderTimer <= 0 && audio && typeof audio.thunder === 'function') {
        audio.thunder();
      }
    }
  }

  return { update, clear };
}
