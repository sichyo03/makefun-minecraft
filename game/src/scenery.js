// The island's surroundings: a gradient sky with a low sun, voxel clouds, the animated sea whose
// height is the tide, a faint glow for each uncollected sunstone, and the beacon's amber beam.
import { GEMS, SEA, SUNSTONE } from './config.js';
import { createRandom } from './random.js';

function glowTexture(THREE, color, size = 96) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.35, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createScenery(THREE, scene, world) {
  const cx = (world.width - 1) / 2;
  const cz = (world.depth - 1) / 2;
  const rand = createRandom((world.state.seed | 0) ^ 0x51f0a3);

  // Sky dome: a deep top fading to a pale salt horizon.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(300, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: {
        top: { value: new THREE.Color(0x163a58) },
        horizon: { value: new THREE.Color(0xbfe0dc) },
        low: { value: new THREE.Color(0x7fa9ad) },
      },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform vec3 top;
        uniform vec3 horizon;
        uniform vec3 low;
        varying vec3 vWorld;
        void main() {
          float h = normalize(vWorld - vec3(${cx.toFixed(1)}, 0.0, ${cz.toFixed(1)})).y;
          vec3 col = mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.62));
          col = mix(low, col, smoothstep(-0.12, 0.08, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
    }),
  );
  sky.position.set(cx, 0, cz);
  scene.add(sky);

  // Low sun, a warm disc behind the island.
  const sun = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(THREE, 'rgba(255,214,142,0.62)'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  sun.position.set(cx + 96, 72, cz - 150);
  sun.scale.set(38, 38, 1);
  scene.add(sun);

  // Voxel clouds, drifting very slowly.
  const cloudMaterial = new THREE.MeshBasicMaterial({ color: 0xf7fbf8, transparent: true, opacity: 0.82 });
  const clouds = [];
  for (let i = 0; i < 11; i += 1) {
    const group = new THREE.Group();
    const puffs = 3 + Math.floor(rand() * 3);
    for (let j = 0; j < puffs; j += 1) {
      const w = 3 + rand() * 6;
      const h = 1 + rand() * 1.6;
      const d = 2.5 + rand() * 4;
      const puff = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cloudMaterial);
      puff.position.set((rand() - 0.5) * 10, (rand() - 0.5) * 1.2, (rand() - 0.5) * 6);
      group.add(puff);
    }
    const angle = rand() * Math.PI * 2;
    const radius = 38 + rand() * 62;
    group.position.set(cx + Math.cos(angle) * radius, 36 + rand() * 10, cz + Math.sin(angle) * radius);
    group.userData.speed = 0.32 + rand() * 0.3;
    scene.add(group);
    clouds.push(group);
  }

  // A dark seabed far below, so the water reads as deep.
  const seabed = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshBasicMaterial({ color: 0x0b2b34 }));
  seabed.rotation.x = -Math.PI / 2;
  seabed.position.set(cx, 1.4, cz);
  scene.add(seabed);

  // The sea: a wave-displaced plane whose whole height is the tide.
  const waterGeometry = new THREE.PlaneGeometry(460, 460, 110, 110);
  waterGeometry.rotateX(-Math.PI / 2);
  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(0x0d4252) },
      uShallow: { value: new THREE.Color(0x2f93a4) },
      uFoam: { value: new THREE.Color(0xbfe9ee) },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      varying float vWave;
      void main() {
        vec3 p = position;
        float wave = sin(p.x * 0.16 + uTime * 1.1) * 0.10 + sin(p.z * 0.21 - uTime * 0.85) * 0.08;
        p.y += wave;
        vWave = wave;
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uFoam;
      uniform float uTime;
      varying vec3 vWorld;
      varying float vWave;
      void main() {
        vec3 view = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - clamp(view.y, 0.0, 1.0), 2.2);
        float shimmer = sin(vWorld.x * 0.9 + vWorld.z * 0.7 + uTime * 1.6) * 0.5 + 0.5;
        vec3 col = mix(uDeep, uShallow, clamp(vWave * 2.2 + 0.5, 0.0, 1.0));
        col = mix(col, uFoam, fres * 0.5 + shimmer * 0.06);
        gl_FragColor = vec4(col, 0.87);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.position.set(cx, SEA.low, cz);
  water.renderOrder = 3;
  scene.add(water);

  // Sunstone glow: a faint amber mote that shows through stone when the player is near.
  const gemTexture = glowTexture(THREE, 'rgba(255,178,64,0.85)', 64);
  const gemSprites = [];
  for (let i = 0; i < GEMS; i += 1) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: gemTexture,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
      }),
    );
    sprite.scale.set(1.5, 1.5, 1);
    sprite.renderOrder = 6;
    scene.add(sprite);
    gemSprites.push(sprite);
  }

  function syncGems() {
    for (let i = 0; i < gemSprites.length; i += 1) {
      const gem = world.state.gems[i];
      if (!gem) {
        gemSprites[i].visible = false;
        continue;
      }
      gemSprites[i].position.set(gem.x + 0.5, gem.y + 0.55, gem.z + 0.5);
      gemSprites[i].visible = true;
    }
  }

  // The beacon's beam, a narrow amber column visible from the far shore.
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.95, 24, 14, 1, true),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float fade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - vUv.y);
          float pulse = 0.75 + 0.25 * sin(uTime * 2.2 + vUv.y * 9.0);
          gl_FragColor = vec4(1.0, 0.78, 0.38, fade * 0.3 * pulse);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  beam.renderOrder = 4;
  scene.add(beam);

  const beaconLight = new THREE.PointLight(0xffc36a, 1.6, 26, 1.6);
  scene.add(beaconLight);

  // The drift camp's fire: a warm mote across the channel, the first sign that another forger
  // once crossed this water and got above the salt line.
  const camp = world.state.camp;
  let fireLight = null;
  let fireGlow = null;
  if (camp?.fire) {
    fireGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(THREE, 'rgba(255,146,58,0.92)', 64),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    fireGlow.position.set(camp.fire.x + 0.5, camp.fire.y + 0.55, camp.fire.z + 0.5);
    fireGlow.scale.set(2.6, 2.6, 1);
    fireGlow.renderOrder = 5;
    scene.add(fireGlow);
    fireLight = new THREE.PointLight(0xff9c4a, 1.4, 14, 1.5);
    fireLight.position.copy(fireGlow.position);
    scene.add(fireLight);
  }

  // How hard the amber things on the island burn: the sea clock turns it up as the day fails.
  let amber = 1;

  /**
   * The sea clock's palette: the dome, the sun disc, the sea's own three colours and the clouds
   * all take the same hour, and the glows brighten against it.
   */
  function setLight(p) {
    sky.material.uniforms.top.value.copy(p.skyTop);
    sky.material.uniforms.horizon.value.copy(p.skyHorizon);
    sky.material.uniforms.low.value.copy(p.skyLow);
    sun.position.set(cx + 96 + p.discShift, p.discY, cz - 150);
    sun.scale.set(p.discScale, p.discScale, 1);
    sun.material.color.copy(p.disc);
    sun.material.opacity = p.discAlpha;
    waterMaterial.uniforms.uDeep.value.copy(p.waterDeep);
    waterMaterial.uniforms.uShallow.value.copy(p.waterShallow);
    waterMaterial.uniforms.uFoam.value.copy(p.waterFoam);
    cloudMaterial.color.copy(p.cloud);
    cloudMaterial.opacity = p.cloudAlpha;
    amber = 1 + p.sink * 1.1;
  }

  function update(dt, level, time, playerPos) {
    water.position.y = level;
    waterMaterial.uniforms.uTime.value = time;
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.speed * dt;
      if (cloud.position.x > cx + 120) cloud.position.x = cx - 120;
    }
    const beacon = world.state.beacon;
    beam.position.set(beacon.x + 0.5, beacon.top + 12, beacon.z + 0.5);
    beam.material.uniforms.uTime.value = time;
    beaconLight.position.set(beacon.x + 0.5, beacon.top + 1.2, beacon.z + 0.5);
    beaconLight.intensity = 1.0 + amber * 0.75;

    if (fireLight) {
      const flicker = 0.86 + 0.1 * Math.sin(time * 6.7) + 0.06 * Math.sin(time * 11.3);
      fireLight.intensity = (0.9 + flicker * 0.65) * (0.75 + amber * 0.4);
      fireGlow.material.opacity = Math.min(1, (0.55 + flicker * 0.3) * (0.8 + amber * 0.35));
      fireGlow.scale.set(2.2 + flicker * 0.6, 2.2 + flicker * 0.6, 1);
    }

    for (let i = 0; i < gemSprites.length; i += 1) {
      const gem = world.state.gems[i];
      const sprite = gemSprites[i];
      if (!gem || gem.taken || world.get(gem.x, gem.y, gem.z) !== SUNSTONE) {
        sprite.material.opacity = 0;
        continue;
      }
      let opacity = 0.5;
      if (playerPos) {
        const d = Math.hypot(playerPos.x - gem.x, playerPos.z - gem.z);
        opacity = d < 30 ? 0.14 + (1 - d / 30) * 0.42 : 0.06;
      }
      sprite.material.opacity = Math.min(1, opacity * amber * (0.75 + 0.25 * Math.sin(time * 2.4 + i)));
      const scale = 1.3 + 0.25 * Math.sin(time * 1.8 + i * 1.3);
      sprite.scale.set(scale, scale, 1);
    }
  }

  syncGems();
  return { update, syncGems, setLight, water };
}
