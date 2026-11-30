// The shore's own ground cover: salt grass and small shore blooms rooted on the sand and turf above
// the salt line. They lean in the wind off the water, and they read the tide: as the flood climbs
// toward their roots they lean harder and then flatten, and once the water is over them they are
// gone until the ebb bares the bank again. A plant whose footing the sea takes is washed away for
// good. Scenery only: seeded from the world's seed, no new textures, nothing here touches a block.
import { AIR, GRASS, SAND, SEA, WORLD } from './config.js';
import { createRandom } from './random.js';

const { sx, sz } = WORLD;
const TUFT_COUNT = 46;
const BLOOM_COUNT = 26;
const LOW = SEA.high + 1; // the first row of bank above the salt line
const HIGH = SEA.high + 6; // plants keep to the low shore, not the summit slopes
const SPACING = 1.2; // no two plants share a cell this close
const CHECK_EVERY = 0.35; // seconds between footing checks on the shore the sea is eating

export function createShorePlants(THREE, scene, world, { seed }) {
  const baseSeed = seed | 0;
  let rand = createRandom(baseSeed ^ 0x5a17e9);

  // One unit box, shared and scaled: the same blocky grammar as the crabs, the fish and the world.
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  // Salt-bleached greens and a few bright heads: the cover has to read against dark turf and stone.
  const bladeMats = [
    new THREE.MeshLambertMaterial({ color: 0x9ccf62 }),
    new THREE.MeshLambertMaterial({ color: 0xb8d97a }),
    new THREE.MeshLambertMaterial({ color: 0x7fbf50 }),
  ];
  const tipMat = new THREE.MeshLambertMaterial({ color: 0xe2d79a });
  const stemMat = new THREE.MeshLambertMaterial({ color: 0x6ba348 });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x85b957 });
  const petalMats = [
    new THREE.MeshLambertMaterial({ color: 0xf58f9e }), // sea-pink
    new THREE.MeshLambertMaterial({ color: 0xf7d166 }), // salt-gold
    new THREE.MeshLambertMaterial({ color: 0xf5f6e8 }), // salt-white
    new THREE.MeshLambertMaterial({ color: 0xdc9ad6 }), // dusk-violet
  ];
  const heartMat = new THREE.MeshLambertMaterial({ color: 0xf0b13c });

  /** A clump of three to five narrow blades, each leaning its own way out of the roots. */
  function buildTuft() {
    const group = new THREE.Group();
    const blades = 4 + Math.floor(rand() * 4);
    for (let i = 0; i < blades; i += 1) {
      const h = 0.5 + rand() * 0.5;
      const blade = new THREE.Mesh(boxGeo, bladeMats[i % bladeMats.length]);
      blade.scale.set(0.055 + rand() * 0.04, h, 0.06 + rand() * 0.035);
      blade.position.set((rand() - 0.5) * 0.38, h / 2, (rand() - 0.5) * 0.38);
      blade.rotation.set((rand() - 0.5) * 0.45, rand() * Math.PI, (rand() - 0.5) * 0.45);
      group.add(blade);
    }
    // One stalk in three carries a bleached seed head, so a tuft still catches the eye at distance.
    if (rand() < 0.34) {
      const h = 0.8 + rand() * 0.25;
      const stalk = new THREE.Mesh(boxGeo, stemMat);
      stalk.scale.set(0.03, h, 0.03);
      stalk.position.y = h / 2;
      group.add(stalk);
      const tip = new THREE.Mesh(boxGeo, tipMat);
      tip.scale.set(0.075, 0.17, 0.075);
      tip.position.y = h + 0.07;
      tip.rotation.y = rand() * 0.5;
      group.add(tip);
    }
    return group;
  }

  /** A short salt bloom: stem, two leaves and a four-square head with an amber heart. */
  function buildBloom() {
    const group = new THREE.Group();
    const h = 0.42 + rand() * 0.3;
    const stem = new THREE.Mesh(boxGeo, stemMat);
    stem.scale.set(0.06, h, 0.06);
    stem.position.y = h / 2;
    group.add(stem);
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(boxGeo, leafMat);
      leaf.scale.set(0.2, 0.03, 0.09);
      leaf.position.set(side * 0.11, 0.12 + rand() * 0.05, 0);
      leaf.rotation.z = side * 0.55;
      group.add(leaf);
    }
    const petal = new THREE.Mesh(boxGeo, petalMats[Math.floor(rand() * petalMats.length)]);
    petal.scale.set(0.22, 0.12, 0.22);
    petal.position.y = h + 0.05;
    petal.rotation.y = rand() * Math.PI;
    group.add(petal);
    const heart = new THREE.Mesh(boxGeo, heartMat);
    heart.scale.set(0.09, 0.07, 0.09);
    heart.position.y = h + 0.095;
    group.add(heart);
    return group;
  }

  const plants = [];
  for (let i = 0; i < TUFT_COUNT + BLOOM_COUNT; i += 1) {
    const group = i < TUFT_COUNT ? buildTuft() : buildBloom();
    group.visible = false;
    scene.add(group);
    plants.push({
      group,
      kind: i < TUFT_COUNT ? 'tuft' : 'bloom',
      alive: false,
      x: 0, z: 0, top: 0, y: 0,
      tuck: 0,
      phase: 0,
      rate: 1,
      amp: 0.07,
      check: 0,
    });
  }

  /** The bank cell a plant can root in: low, solid ground of sand or turf, with open air above. */
  function cellAt(x, z) {
    if (x < 3 || z < 3 || x > sx - 4 || z > sz - 4) return null;
    const top = world.topSolid(x, z);
    const ground = top + 1;
    if (ground < LOW || ground > HIGH) return null;
    const under = world.get(x, top, z);
    if (under !== SAND && under !== GRASS) return null;
    if (world.get(x, ground, z) !== AIR) return null;
    return { x, z, top, ground, under };
  }

  /** Close enough to the water that the tide can read: a neighbouring column is at the salt line. */
  function nearWater(x, z) {
    for (let dz = -3; dz <= 3; dz += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        if (dx === 0 && dz === 0) continue;
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= sx || nz >= sz) continue;
        if (world.topSolid(nx, nz) + 1 <= SEA.high + 1) return true;
      }
    }
    return false;
  }

  function place(plant, cell, index, staged) {
    plant.alive = true;
    plant.x = cell.x;
    plant.z = cell.z;
    plant.top = cell.top;
    plant.y = cell.ground;
    plant.tuck = 0;
    plant.phase = rand() * Math.PI * 2;
    plant.rate = 0.8 + rand() * 0.7;
    plant.amp = 0.06 + rand() * 0.07 + (plant.kind === 'bloom' ? 0.03 : 0);
    plant.check = CHECK_EVERY * (0.4 + rand() * 0.6);
    plant.group.position.set(cell.x + 0.5, cell.ground, cell.z + 0.5);
    plant.group.rotation.set(0, staged ? 0.4 + index * 1.37 : rand() * Math.PI * 2, 0);
    plant.group.scale.set(1, 1, 1);
    plant.group.visible = true;
  }

  function hideAll() {
    for (const plant of plants) {
      plant.alive = false;
      plant.group.visible = false;
    }
  }

  /** A fresh shore: hide the old planting and root a new one on the bank the sea has just made. */
  function reset() {
    hideAll();
    rand = createRandom(baseSeed ^ 0x5a17e9);
    const free = { tuft: [], bloom: [] };
    plants.forEach((plant, i) => free[plant.kind].push(i));
    const used = [];
    let planted = 0;
    for (let tries = 0; tries < 9000 && planted < plants.length; tries += 1) {
      const x = 4 + Math.floor(rand() * (sx - 8));
      const z = 4 + Math.floor(rand() * (sz - 8));
      const cell = cellAt(x, z);
      if (!cell) continue;
      if (!nearWater(x, z)) continue;
      if (Math.hypot(x - world.state.camp.x, z - world.state.camp.z) < 4.5) continue;
      if (used.some((c) => Math.hypot(c.x - x, c.z - z) < SPACING)) continue;
      const wantBloom = cell.under === SAND ? planted % 3 !== 0 : planted % 4 === 0;
      const bucket = free[wantBloom ? 'bloom' : 'tuft'];
      if (bucket.length === 0) continue;
      place(plants[bucket.pop()], cell, planted, false);
      used.push(cell);
      planted += 1;
    }
  }

  /**
   * Root plants on the bank around a staged camera focus, so a screenshot shows the cover where the
   * scene is: cells nearest the focus first, spread out, all above the salt line.
   */
  function stageNear(fx, fz, radius = 14, count = 20) {
    const r = Math.max(3, Math.round(radius));
    const cells = [];
    for (let dz = -r; dz <= r; dz += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        const d = Math.hypot(dx, dz);
        if (d < 2.2 || d > radius) continue;
        const cell = cellAt(Math.round(fx + dx), Math.round(fz + dz));
        if (!cell) continue;
        if (!nearWater(cell.x, cell.z)) continue;
        cells.push({ ...cell, d });
      }
    }
    cells.sort((a, b) => a.d - b.d);
    const staged = [];
    for (const cell of cells) {
      if (staged.length >= count) break;
      if (staged.some((c) => Math.hypot(c.x - cell.x, c.z - cell.z) < SPACING)) continue;
      staged.push(cell);
    }
    // Keep the seeded shore and add this row on the bank in view: take free plants first, then move
    // the plants farthest from the focus, so nothing else on the shore is lost.
    const free = plants.filter((p) => !p.alive);
    const movable = plants
      .filter((p) => p.alive)
      .sort((a, b) => Math.hypot(b.x - fx, b.z - fz) - Math.hypot(a.x - fx, a.z - fz));
    const pool = [...free, ...movable];
    const taken = new Set(plants.filter((p) => p.alive).map((p) => `${p.x},${p.z}`));
    let rooted = 0;
    for (const cell of staged) {
      const key = `${cell.x},${cell.z}`;
      if (taken.has(key)) continue;
      const plant = pool.shift();
      if (!plant) break;
      if (plant.alive) taken.delete(`${plant.x},${plant.z}`);
      place(plant, cell, rooted, true);
      taken.add(key);
      rooted += 1;
    }
    return rooted;
  }

  const time = { value: 0 };

  /**
   * A step of the shore's cover. `reach` is the line this tide climbs to: when the water is coming
   * for their row the plants lean away from it, and once it is over their roots they flatten and
   * vanish under it, standing back up as the ebb bares them. A plant the sea has taken the ground
   * from is gone for the rest of the run.
   */
  function update(dt, waterLevel, reach = SEA.high) {
    time.value += dt;
    for (const plant of plants) {
      if (!plant.alive) continue;
      plant.check -= dt;
      if (plant.check <= 0) {
        plant.check = CHECK_EVERY;
        if (!world.get(plant.x, plant.top, plant.z)) {
          // The tide ate the ground out from under it: washed away, and the run does not regrow it.
          plant.alive = false;
          plant.group.visible = false;
          continue;
        }
      }
      const covered = waterLevel > plant.y - 0.06;
      const target = covered ? 1 : 0;
      const ease = covered ? 6.5 : 2.6;
      plant.tuck += (target - plant.tuck) * Math.min(1, dt * ease);
      const standing = 1 - plant.tuck;
      const threatened = reach + 0.5 > plant.y;
      const gust = threatened ? 2.2 : 1;
      const sway = Math.sin(time.value * plant.rate + plant.phase);
      const cross = Math.cos(time.value * plant.rate * 0.8 + plant.phase * 1.3);
      plant.group.rotation.z = (sway * plant.amp + 0.09) * standing * gust;
      plant.group.rotation.x = cross * plant.amp * 0.7 * standing * gust;
      // Flatten toward its roots as the water closes over them, then disappear under it.
      plant.group.scale.y = 0.3 + standing * 0.7;
      plant.group.position.y = plant.y - plant.tuck * 0.04;
      plant.group.visible = waterLevel < plant.y + 0.42;
    }
  }

  return { update, reset, stageNear, plants };
}
