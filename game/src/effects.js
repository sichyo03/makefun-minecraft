// All the little visible moments: chips of stone thrown by a mining swing, the ghost of a block the
// tide is dissolving, and the ring of foam a body throws up when it breaks the surface.
import { BLOCKS } from './config.js';

const MAX_PARTICLES = 190;
const MAX_GHOSTS = 26;
const MAX_RINGS = 10;

function colorToRgb(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

export function createEffects(THREE, scene) {
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 3);
  const velocity = new Float32Array(MAX_PARTICLES * 3);
  const life = new Float32Array(MAX_PARTICLES);
  const maxLife = new Float32Array(MAX_PARTICLES);
  let cursor = 0;

  for (let i = 0; i < MAX_PARTICLES; i += 1) positions[i * 3 + 1] = -999;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.14,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);

  const ghostGeometry = new THREE.BoxGeometry(0.98, 0.98, 0.98);
  const ghosts = [];
  for (let i = 0; i < MAX_GHOSTS; i += 1) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    const mesh = new THREE.Mesh(ghostGeometry, mat);
    mesh.visible = false;
    scene.add(mesh);
    ghosts.push({ mesh, life: 0, spin: 0 });
  }
  let ghostCursor = 0;

  // Splash rings: flat foam circles that spread out over the sea and fade, so a body entering the
  // water (or a swimmer's stroke) reads at a glance instead of only as a scatter of chips.
  const ringGeometry = new THREE.RingGeometry(0.43, 0.64, 28);
  ringGeometry.rotateX(-Math.PI / 2);
  const rings = [];
  for (let i = 0; i < MAX_RINGS; i += 1) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xdff6f8, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(ringGeometry, mat);
    mesh.visible = false;
    mesh.renderOrder = 5;
    scene.add(mesh);
    rings.push({ mesh, life: 0, max: 1, power: 0.5 });
  }
  let ringCursor = 0;

  /** Throw `count` coloured chips out of a block's centre. */
  function burst(x, y, z, color, count = 8, spread = 3.2) {
    const [r, g, b] = colorToRgb(color);
    for (let i = 0; i < count; i += 1) {
      const at = cursor;
      cursor = (cursor + 1) % MAX_PARTICLES;
      positions[at * 3] = x + 0.2 + Math.random() * 0.6;
      positions[at * 3 + 1] = y + 0.2 + Math.random() * 0.6;
      positions[at * 3 + 2] = z + 0.2 + Math.random() * 0.6;
      velocity[at * 3] = (Math.random() - 0.5) * spread;
      velocity[at * 3 + 1] = 1.4 + Math.random() * spread * 0.8;
      velocity[at * 3 + 2] = (Math.random() - 0.5) * spread;
      const shade = 0.75 + Math.random() * 0.4;
      colors[at * 3] = (r / 255) * shade;
      colors[at * 3 + 1] = (g / 255) * shade;
      colors[at * 3 + 2] = (b / 255) * shade;
      life[at] = 0.35 + Math.random() * 0.45;
      maxLife[at] = life[at];
    }
  }

  /**
   * Foam where the sea is broken: a ring spreading on the surface and a short throw of spray, sized
   * by how hard the body came down (or how strong the stroke).
   */
  function splash(x, y, z, power = 0.5) {
    const ring = rings[ringCursor];
    ringCursor = (ringCursor + 1) % MAX_RINGS;
    ring.mesh.position.set(x, y + 0.03, z);
    ring.power = Math.max(0.15, Math.min(1, power));
    ring.mesh.scale.setScalar(0.5 + ring.power * 0.5);
    ring.mesh.material.opacity = 0.52;
    ring.mesh.visible = true;
    ring.life = 0.65 + ring.power * 0.55;
    ring.max = ring.life;
    burst(x, y + 0.12, z, 0xdff6f8, Math.round(7 + ring.power * 15), 2.2 + ring.power * 2.4);
  }

  /** A block's dissolving ghost: water-bright, shrinking away. */
  function dissolve(x, y, z, id) {
    const ghost = ghosts[ghostCursor];
    ghostCursor = (ghostCursor + 1) % MAX_GHOSTS;
    const color = new THREE.Color(BLOCKS[id].color);
    color.lerp(new THREE.Color(0x9fe6ef), 0.35);
    ghost.mesh.material.color.copy(color);
    ghost.mesh.material.opacity = 0.62;
    ghost.mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    ghost.mesh.scale.set(1, 1, 1);
    ghost.mesh.rotation.set(0, 0, 0);
    ghost.mesh.visible = true;
    ghost.life = 0.55 + Math.random() * 0.2;
    ghost.spin = (Math.random() - 0.5) * 2.6;
    burst(x, y, z, 0x8fd6e6, 4, 1.6);
  }

  function update(dt) {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) {
        positions[i * 3 + 1] = -999;
        continue;
      }
      velocity[i * 3 + 1] -= 15 * dt;
      positions[i * 3] += velocity[i * 3] * dt;
      positions[i * 3 + 1] += velocity[i * 3 + 1] * dt;
      positions[i * 3 + 2] += velocity[i * 3 + 2] * dt;
      const fade = Math.max(0, life[i] / maxLife[i]);
      colors[i * 3] = Math.min(1, colors[i * 3] * (0.94 + fade * 0.06));
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;

    for (const ghost of ghosts) {
      if (ghost.life <= 0) continue;
      ghost.life -= dt;
      if (ghost.life <= 0) {
        ghost.mesh.visible = false;
        continue;
      }
      const t = Math.max(0, ghost.life / 0.75);
      ghost.mesh.scale.setScalar(Math.max(0.03, t));
      ghost.mesh.material.opacity = 0.62 * t;
      ghost.mesh.position.y += dt * 0.55;
      ghost.mesh.rotation.x += ghost.spin * dt;
      ghost.mesh.rotation.z += ghost.spin * 0.7 * dt;
    }

    for (const ring of rings) {
      if (ring.life <= 0) continue;
      ring.life -= dt;
      if (ring.life <= 0) {
        ring.mesh.visible = false;
        continue;
      }
      const t = Math.max(0, ring.life / ring.max);
      ring.mesh.scale.setScalar(0.5 + ring.power * 0.5 + (1 - t) * (1.5 + ring.power * 1.7));
      ring.mesh.material.opacity = 0.52 * t;
    }
  }

  /** Hide everything (a fresh island or a staged screenshot). */
  function clear() {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      life[i] = 0;
      positions[i * 3 + 1] = -999;
    }
    geometry.attributes.position.needsUpdate = true;
    for (const ghost of ghosts) {
      ghost.life = 0;
      ghost.mesh.visible = false;
    }
    for (const ring of rings) {
      ring.life = 0;
      ring.mesh.visible = false;
    }
  }

  return { burst, dissolve, splash, update, clear };
}
