// Boot and the one loop: build the island, the renderer and the HUD, read input, advance the game
// in fixed 1/60 s steps and paint. Title, play, paused, won and lost are all states of one game.
//
// ?seed=N fixes the world. ?shot=start|play|build|end stages that scene, paints it a few frames
// and sets window.__shotReady for a screenshot.
import { PLAYER, SEA, STEP } from './config.js';
import { createAudio } from './audio.js';
import { createEffects } from './effects.js';
import { createGame, MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createPlayer } from './player.js';
import { createScenery } from './scenery.js';
import { createAtlas } from './textures.js';
import { createTerrain } from './voxel-mesh.js';
import { createWorld } from './world.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc4cf);
scene.fog = new THREE.Fog(0xa9cfd8, 78, 205);

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 430);

const world = createWorld(seed);
const player = createPlayer(THREE);
const atlas = createAtlas(THREE);
const terrain = createTerrain(THREE, scene, world, atlas);
const effects = createEffects(THREE, scene);
const scenery = createScenery(THREE, scene, world);
const hud = createHud();
const input = createInput(canvas);
const audio = createAudio();

scene.add(new THREE.HemisphereLight(0xd7eef5, 0x2b3a2c, 1.0));
const sunLight = new THREE.DirectionalLight(0xffe9c4, 1.35);
sunLight.position.set(68, 96, 34);
sunLight.target.position.set((world.width - 1) / 2, 10, (world.depth - 1) / 2);
scene.add(sunLight);
scene.add(sunLight.target);

const hooks = {
  mine(hit) {
    effects.burst(hit.x, hit.y, hit.z, 0x9aa6b4, 8, 2.6);
    audio.mine(hit.id);
  },
  place(cell, id) {
    effects.burst(cell.x, cell.y, cell.z, 0xd8e6df, 5, 1.5);
    audio.place();
  },
  erode({ x, y, z, id }) {
    effects.dissolve(x, y, z, id);
    audio.erode();
  },
  gem(hit) {
    effects.burst(hit.x, hit.y, hit.z, 0xffc247, 24, 5.2);
    audio.gem();
  },
  splash() {
    audio.splash();
  },
  hurt() {
    audio.hurt();
    hud.flash();
  },
  win() {
    audio.win();
    hud.showScreen('win', { time: game.state.time, gems: game.state.gems });
    if (document.pointerLockElement) document.exitPointerLock();
  },
  lose(reason) {
    audio.lose();
    hud.showScreen('lose', { reason, gems: game.state.gems });
    if (document.pointerLockElement) document.exitPointerLock();
  },
  toast(text) {
    hud.toast(text);
  },
  onReset() {
    effects.clear();
    scenery.syncGems();
  },
};

const game = createGame(world, player, hooks);
hud.setSeed(seed);
hud.showHud(false);
hud.showScreen('title');

function startPlaying() {
  audio.resume();
  game.reset();
  input.reset();
  hud.showScreen(null);
  hud.showHud(true);
  input.requestLock();
  accumulator = 0;
}

function resume() {
  if (game.state.mode !== MODE_PAUSED) return;
  game.state.mode = MODE_PLAY;
  hud.showScreen(null);
  input.requestLock();
}

function pause() {
  if (game.state.mode !== MODE_PLAY) return;
  game.state.mode = MODE_PAUSED;
  hud.showScreen('pause');
}

document.getElementById('start-button').addEventListener('click', startPlaying);
document.getElementById('pause-resume').addEventListener('click', resume);
document.getElementById('pause-restart').addEventListener('click', startPlaying);
document.getElementById('win-restart').addEventListener('click', startPlaying);
document.getElementById('lose-restart').addEventListener('click', startPlaying);

canvas.addEventListener('click', () => {
  audio.resume();
  if (game.state.mode === MODE_TITLE) startPlaying();
  else if (game.state.mode === MODE_PAUSED) resume();
  else if (game.state.mode === MODE_PLAY && !input.isLocked()) input.requestLock();
});

document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && game.state.mode === MODE_PLAY) pause();
});

window.addEventListener('keydown', (event) => {
  const mode = game.state.mode;
  if (event.code === 'Enter' && (mode === MODE_TITLE || mode === MODE_WON || mode === MODE_LOST)) startPlaying();
  if (event.code === 'KeyR' && (mode === MODE_WON || mode === MODE_LOST || mode === MODE_PAUSED)) startPlaying();
  if (event.code === 'Escape' && mode === MODE_PLAY) pause();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let last = performance.now();
let accumulator = 0;
let elapsed = 0;
let lastFov = 74;
let titleStarted = performance.now();

function syncCamera(dt) {
  const mode = game.state.mode;
  if (mode === MODE_TITLE) {
    const t = (performance.now() - titleStarted) / 1000;
    const angle = 0.62 + t * 0.045;
    camera.position.set((world.width - 1) / 2 + Math.cos(angle) * 62, 27 + Math.sin(t * 0.2) * 1.4, (world.depth - 1) / 2 + Math.sin(angle) * 62);
    camera.lookAt((world.width - 1) / 2 - 2, 13, (world.depth - 1) / 2 - 2);
    camera.fov = 55;
  } else if (mode === MODE_WON) {
    const beacon = world.state.beacon;
    const angle = 0.9 + elapsed * 0.07;
    camera.position.set(beacon.x + 0.5 + Math.cos(angle) * 19, beacon.top + 9, beacon.z + 0.5 + Math.sin(angle) * 19);
    camera.lookAt(beacon.x + 0.5, beacon.top - 1, beacon.z + 0.5);
    camera.fov = 52;
  } else {
    player.applyCamera(camera);
    camera.fov = 74;
  }
  if (camera.fov !== lastFov) {
    camera.updateProjectionMatrix();
    lastFov = camera.fov;
  }
}

function setWaterFog() {
  const under = camera.position.y < game.state.waterLevel - 0.02;
  if (under) {
    scene.fog.color.setHex(0x1a5a6e);
    scene.fog.near = 2;
    scene.fog.far = 36;
  } else {
    scene.fog.color.setHex(0xa9cfd8);
    scene.fog.near = 78;
    scene.fog.far = 205;
  }
  hud.setUnderwater(under, game.state.waterLevel - camera.position.y > 4);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  elapsed += dt;

  const mode = game.state.mode;
  if (mode === MODE_PLAY) {
    const controls = input.consume();
    accumulator += dt;
    let steps = 0;
    let first = true;
    while (accumulator >= STEP && steps < 6) {
      game.step(STEP, { ...controls, place: first ? controls.place : false, lookX: first ? controls.lookX : 0, lookY: first ? controls.lookY : 0 });
      first = false;
      accumulator -= STEP;
      steps += 1;
      if (game.state.mode !== MODE_PLAY) break;
    }
  } else {
    input.consume();
    accumulator = 0;
  }

  syncCamera(dt);
  terrain.update();
  effects.update(dt);
  scenery.update(dt, game.state.waterLevel, elapsed, player.pos);
  hud.update(game.state, game.tideInfo(), player, world);
  setWaterFog();
  audio.setTide(game.state.waterLevel, SEA.low, SEA.high);
  renderer.render(scene, camera);
}

function runShot(name) {
  stageShot(name, { game, world, player, camera, hud, effects, scenery, terrain });
  terrain.buildAll();
  scenery.syncGems();
  let painted = 0;
  function paint() {
    scenery.update(0.016, game.state.waterLevel, 2, player.pos);
    hud.update(game.state, game.tideInfo(), player, world);
    setWaterFog();
    renderer.render(scene, camera);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

window.__tideforge = { game, world, player, terrain, effects, scenery };

if (shotName) {
  titleStarted = performance.now();
  runShot(shotName);
} else {
  requestAnimationFrame(frame);
}
