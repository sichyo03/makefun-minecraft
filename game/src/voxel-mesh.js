// Turning voxels into triangles: one merged geometry per 16x16 chunk, with hidden faces culled,
// a face-shaded vertex colour and the atlas uv of each block's top, side or bottom tile. Glass
// goes into its own transparent mesh so the sea shows through it.
import { AIR, BLOCKS, SEA, WORLD } from './config.js';
import { tileUV } from './textures.js';

const FACES = [
  { n: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], uvs: [[0, 0], [0, 1], [1, 1], [1, 0]], shade: 0.82, side: 'side' },
  { n: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], uvs: [[0, 0], [0, 1], [1, 1], [1, 0]], shade: 0.64, side: 'side' },
  { n: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 1.0, side: 'top' },
  { n: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.44, side: 'bottom' },
  { n: [0, 0, 1], corners: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], uvs: [[0, 0], [0, 1], [1, 1], [1, 0]], shade: 0.9, side: 'side' },
  { n: [0, 0, -1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], uvs: [[0, 0], [0, 1], [1, 1], [1, 0]], shade: 0.72, side: 'side' },
];

/** A stable 0.94 to 1.06 tint per block, so large walls do not look flat. */
function tintAt(x, y, z) {
  let h = Math.imul(x + 17, 73856093) ^ Math.imul(y + 31, 19349663) ^ Math.imul(z + 53, 83492791);
  h = Math.imul(h ^ (h >>> 11), 2654435761);
  return 0.94 + 0.12 * ((h >>> 0) % 1000) / 1000;
}

/**
 * The tide's handwriting on the island. Everything the sea covers at high water is stained cold and
 * dark like wet stone; the shelf below the low-water mark grows darker still with weed. The first
 * row that stays dry carries a pale salt crust, so the high-water line reads as a ring around every
 * shore and around anything the player builds in the tide's reach. The line itself is not fixed: a
 * king tide reaches a block higher, so the wet stain and the crust climb with it and the extra row
 * that will go under reads on the shore before the water arrives.
 */
let tideReach = SEA.high;

/** Move the stained line to `reach` (the high-water line of the tide in play); true when it moved. */
export function setTideReach(reach) {
  if (reach === tideReach) return false;
  tideReach = reach;
  return true;
}

function tideTint(x, y, z) {
  const t = tintAt(x, y, z);
  if (y + 1 <= SEA.low + 1) return [t * 0.76, t * 0.86, t * 0.92];
  if (y + 1 <= tideReach) return [t * 0.83, t * 0.89, t * 0.95];
  if (y === Math.floor(tideReach)) return [t * 1.12, t * 1.09, t * 1.02];
  return [t, t, t];
}

/** One surface's arrays while a chunk is built. */
function makeSurface() {
  return { position: [], normal: [], uv: [], color: [], index: [], count: 0 };
}

function addFace(surface, x, y, z, face, tile, tint) {
  const rect = tileUV(tile);
  const base = surface.count;
  for (let i = 0; i < 4; i += 1) {
    const corner = face.corners[i];
    surface.position.push(x + corner[0], y + corner[1], z + corner[2]);
    surface.normal.push(face.n[0], face.n[1], face.n[2]);
    const uv = face.uvs[i];
    surface.uv.push(rect.u0 + uv[0] * (rect.u1 - rect.u0), rect.v0 + uv[1] * (rect.v1 - rect.v0));
    surface.color.push(face.shade * tint[0], face.shade * tint[1], face.shade * tint[2]);
  }
  surface.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  surface.count += 4;
}

function toGeometry(THREE, surface) {
  if (surface.count === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(surface.normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(surface.uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(surface.color, 3));
  geometry.setIndex(surface.index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Build the opaque and glass geometry of one chunk. */
export function buildChunkGeometry(THREE, world, gx, gz) {
  const size = WORLD.chunk;
  const opaque = makeSurface();
  const glass = makeSurface();
  const x0 = gx * size;
  const z0 = gz * size;
  const x1 = Math.min(world.width, x0 + size);
  const z1 = Math.min(world.depth, z0 + size);

  for (let z = z0; z < z1; z += 1) {
    for (let x = x0; x < x1; x += 1) {
      for (let y = 0; y < world.height; y += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        const target = block.glass ? glass : opaque;
        const tint = tideTint(x, y, z);
        for (const face of FACES) {
          const nb = world.get(x + face.n[0], y + face.n[1], z + face.n[2]);
          if (nb !== AIR && !BLOCKS[nb].glass) continue;
          if (nb !== AIR && BLOCKS[nb].glass && block.glass) continue;
          const tile = block.tiles[face.side];
          addFace(target, x, y, z, face, tile, tint);
        }
      }
    }
  }

  return { opaque: toGeometry(THREE, opaque), glass: toGeometry(THREE, glass) };
}

/**
 * The chunk meshes of a world: build them all once, then rebuild only the chunks a mined, placed
 * or eroded block touched, a few per frame.
 */
export function createTerrain(THREE, scene, world, texture) {
  const opaqueMaterial = new THREE.MeshLambertMaterial({ map: texture, vertexColors: true });
  const glassMaterial = new THREE.MeshLambertMaterial({
    map: texture,
    vertexColors: true,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const chunks = new Map();
  const c = WORLD.chunk;
  const cols = Math.ceil(world.width / c);
  const rows = Math.ceil(world.depth / c);

  function keyOf(gx, gz) {
    return `${gx},${gz}`;
  }

  function disposeChunk(key) {
    const chunk = chunks.get(key);
    if (!chunk) return;
    for (const mesh of [chunk.opaque, chunk.glass]) {
      if (!mesh) continue;
      scene.remove(mesh);
      mesh.geometry.dispose();
    }
    chunks.delete(key);
  }

  function buildChunk(gx, gz) {
    const key = keyOf(gx, gz);
    disposeChunk(key);
    const { opaque, glass } = buildChunkGeometry(THREE, world, gx, gz);
    const chunk = { opaque: null, glass: null };
    if (opaque) {
      chunk.opaque = new THREE.Mesh(opaque, opaqueMaterial);
      chunk.opaque.castShadow = false;
      chunk.opaque.receiveShadow = false;
      scene.add(chunk.opaque);
    }
    if (glass) {
      chunk.glass = new THREE.Mesh(glass, glassMaterial);
      chunk.glass.renderOrder = 2;
      scene.add(chunk.glass);
    }
    chunks.set(key, chunk);
  }

  function buildAll() {
    for (const key of [...chunks.keys()]) disposeChunk(key);
    for (let gz = 0; gz < rows; gz += 1) for (let gx = 0; gx < cols; gx += 1) buildChunk(gx, gz);
  }

  // Chunks left over from a busy frame wait for the next one.
  const pending = [];

  function update(maxRebuilds = 6) {
    for (const key of world.takeDirty()) pending.push(key);
    let done = 0;
    while (pending.length > 0 && done < maxRebuilds) {
      const key = pending.shift();
      const [gx, gz] = key.split(',').map(Number);
      if (gx < 0 || gz < 0 || gx >= cols || gz >= rows) continue;
      buildChunk(gx, gz);
      done += 1;
    }
    return done;
  }

  buildAll();
  return {
    buildAll,
    update,
    rebuild: (x, z) => buildChunk(Math.floor(x / c), Math.floor(z / c)),
  };
}
