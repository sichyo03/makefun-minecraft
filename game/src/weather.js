// The sky's own tide: rain that thickens as the water climbs, and thunder that breaks over the
// channel when high water lands at dusk. Drops fall through the air and vanish into the sea,
// lightning finds the tallest stone on a shore, and the storm spends itself as the ebb returns.
// Pure scenery: it never touches a block or a body, it only makes the tide feel like weather.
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

  // Lightning: a brief, bright point light that strikes the tallest stone on the forge isle.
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

  function sinkOf(waterLevel) {
    return Math.max(0, Math.min(1, (waterLevel - SEA.low) / (SEA.high - SEA.low)));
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
  }

  function update(dt, waterLevel, playerPos) {
    const sink = sinkOf(waterLevel);
    // Rain thickens with the tide: a drizzle at low water, a downpour at high.
    const intensity = 0.18 + sink * 0.82;
    material.opacity = 0.12 + intensity * 0.55;
    const windX = 0.9 + sink * 1.6 + Math.sin((waterLevel + 1) * 0.7) * 0.6;
    const windZ = -0.4 + Math.cos((waterLevel + 2) * 0.5) * 0.5;

    for (let i = 0; i < DROP_COUNT; i += 1) {
      // Only the active fraction of drops fall; the rest park above the world.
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
      // Keep drops inside the play area.
      if (positions[i * 3] < cx - AREA / 2) positions[i * 3] = cx + AREA / 2;
      if (positions[i * 3] > cx + AREA / 2) positions[i * 3] = cx - AREA / 2;
      if (positions[i * 3 + 2] < cz - AREA / 2) positions[i * 3 + 2] = cz + AREA / 2;
      if (positions[i * 3 + 2] > cz + AREA / 2) positions[i * 3 + 2] = cz - AREA / 2;
    }
    geometry.attributes.position.needsUpdate = true;

    // Lightning: only when the sea is high and the day is failing.
    strikeCooldown -= dt;
    if (sink > 0.72 && strikeCooldown <= 0) {
      strikeCooldown = nextStrike;
      nextStrike = 5 + Math.random() * 9;
      flash = 1;
      thunderTimer = 0.35 + Math.random() * 1.1;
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
