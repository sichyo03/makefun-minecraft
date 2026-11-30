// Boot and the one loop: build the island, the renderer and the HUD, read input, advance the game
// in fixed 1/60 s steps and paint. Title, play, paused, won and lost are all states of one game.
//
// ?seed=N fixes the world. ?shot=start|play|build|end stages that scene, paints it a few frames
// and sets window.__shotReady for a screenshot.
import { BLOCKS, EBB, PLAYER, SEA, STEP } from './config.js';
import { createAudio } from './audio.js';
import { createCrabs } from './crabs.js';
import { createDaylight } from './daylight.js';
import { createEffects } from './effects.js';
import { featCount } from './feats.js';
import { createFish } from './fish.js';
import { createGame, MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createPlayer } from './player.js';
import { createScenery } from './scenery.js';
import { createShorePlants } from './shore-plants.js';
import { createAtlas } from './textures.js';
import { createTerrain, setTideReach } from './voxel-mesh.js';
import { createWeather } from './weather.js';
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
let weather = null;
const player = createPlayer(THREE);
const atlas = createAtlas(THREE);
const terrain = createTerrain(THREE, scene, world, atlas);
const effects = createEffects(THREE, scene);
const scenery = createScenery(THREE, scene, world);
const crabs = createCrabs(THREE, scene, world, { seed });
const shorePlants = createShorePlants(THREE, scene, world, { seed });
const hud = createHud();
const input = createInput(canvas);
const audio = createAudio();
const fish = createFish(THREE, scene, world, { seed, audio, effects });

const hemiLight = new THREE.HemisphereLight(0xd7eef5, 0x2b3a2c, 1.0);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight(0xffe9c4, 1.35);
sunLight.position.set(68, 96, 34);
sunLight.target.position.set((world.width - 1) / 2, 10, (world.depth - 1) / 2);
scene.add(sunLight);
scene.add(sunLight.target);

// The sea's clock: the light keeps the tide's hours, so high water always arrives at dusk.
const daylight = createDaylight(THREE, { scenery, sunLight, hemiLight, renderer });

let crabSeen = false;

const hooks = {
  mine(hit) {
    effects.burst(hit.x, hit.y, hit.z, 0x9aa6b4, 8, 2.6);
    audio.mine(hit.id);
  },
  place(cell, id) {
    effects.burst(cell.x, cell.y, cell.z, 0xd8e6df, 5, 1.5);
    audio.place();
  },
  wrack(cells) {
    // Salt spray where the ebb sets its weirstone down on the wet sand.
    for (const c of cells) effects.burst(c.x + 0.5, c.y + 0.9, c.z + 0.5, 0xe4f2ea, 6, 1.9);
  },
  wash(cells) {
    // The flood closing over the wrack it left behind.
    for (const c of cells) {
      effects.dissolve(c.x, c.y, c.z, EBB);
      effects.burst(c.x + 0.5, game.state.waterLevel + 0.1, c.z + 0.5, 0xdcf6f7, 8, 2.2);
    }
    if (cells.length > 0) audio.splash();
  },
  erode({ x, y, z, id }) {
    effects.dissolve(x, y, z, id);
    // A white wash at the waterline where the sea is taking the stone under it.
    if (y + 1 >= game.state.waterLevel - 1) effects.burst(x, game.state.waterLevel, z, 0xdcf6f7, 3, 1.4);
    audio.erode();
  },
  crumble(cells) {
    // The rim sliding into the hole the sea just opened: chips of its own stone, a wash of spray
    // where the lip goes under, and the low grumble of a shore losing its footing.
    let wet = 0;
    for (const cell of cells) {
      effects.burst(cell.x + 0.5, cell.to + 0.7, cell.z + 0.5, BLOCKS[cell.id].color, 6, 2.4);
      if (cell.to + 1 < game.state.waterLevel) {
        effects.dissolve(cell.x, cell.to, cell.z, cell.id);
        wet += 1;
      }
    }
    audio.crumble();
    if (wet > 0) audio.splash();
  },
  fell(cells) {
    // A whole mass coming down at once: chips where it lands, and the long grind of stone settling.
    let wet = 0;
    for (const cell of cells) {
      effects.burst(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5, BLOCKS[cell.id].color, 3, 2.0);
      effects.burst(cell.x + 0.5, cell.to + 0.6, cell.z + 0.5, BLOCKS[cell.id].color, 3, 2.6);
      if (cell.to + 1 < game.state.waterLevel) {
        effects.dissolve(cell.x, cell.to, cell.z, cell.id);
        wet += 1;
      }
    }
    audio.crumble();
    if (wet > 0) audio.splash();
  },
  sandFall(cells) {
    // Loose sand dropping out of the air: a scatter of pale grains and a soft thud where it lands.
    for (const cell of cells) {
      effects.burst(cell.x + 0.5, cell.to + 0.9, cell.z + 0.5, 0xd9c184, 4, 1.8);
    }
    audio.sand?.();
  },
  gem(hit) {
    effects.burst(hit.x, hit.y, hit.z, 0xffc247, 24, 5.2);
    audio.gem();
  },
  splash(power = 0.5) {
    // A body breaking the surface: a foam ring and spray, more the harder it came down. The sea
    // catches the fall, so this is the whole cost of a plunge — no damage, just noise.
    audio.splash();
    effects.splash(player.pos.x, game.state.waterLevel + 0.12, player.pos.z, power);
  },
  swim() {
    // A stroke through open water: a small foam wake at the surface and a quiet wet sound.
    audio.swim();
    effects.splash(player.pos.x, game.state.waterLevel + 0.1, player.pos.z, 0.22);
  },
  hurt() {
    audio.hurt();
    hud.flash();
  },
  win() {
    audio.win();
    hud.showScreen('win', { time: game.state.time, gems: game.state.gems, lost: game.state.workEaten, fell: game.state.fell, feats: featCount(game.state.feats) });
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
    weather?.clear();
    scenery.syncGems();
    crabs.reset();
    fish.reset();
    shorePlants.reset();
    crabSeen = false;
  },
};

const game = createGame(world, player, hooks);
weather = createWeather(THREE, scene, world, { audio, effects, game, player, hooks });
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
    scene.fog.color.copy(daylight.palette.fog);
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
  // Weather first, so a storm surge is known before the staining and reach are decided.
  weather?.update(dt, game.state.waterLevel, player.pos);
  daylight.update(game.state.waterLevel);
  const tide = game.tideInfo();
  // A king tide reaches one row higher, and a storm surge splashes another: re-stain the island
  // with the extra wet row before the water climbs into it.
  const stormReach = game.state.stormy ? Math.max(tide.high, game.state.waterLevel + 1) : tide.high;
  if (setTideReach(stormReach)) terrain.buildAll();
  terrain.update();
  effects.update(dt);
  scenery.update(dt, game.state.waterLevel, elapsed, player.pos);
  crabs.update(dt, game.state.waterLevel, stormReach);
  fish.update(dt, game.state.waterLevel);
  shorePlants.update(dt, game.state.waterLevel, stormReach);
  if (!crabSeen && game.state.mode === MODE_PLAY && crabs.nearPlayer(player.pos)) {
    crabSeen = true;
    hud.toast('Shore crabs ride the ebb — they give ground when the flood comes.');
  }
  hud.update(game.state, tide, player, world);
  setWaterFog();
  audio.setTide(game.state.waterLevel, SEA.low, SEA.high);
  renderer.render(scene, camera);
}

function runShot(name) {
  stageShot(name, { game, world, player, camera, hud, effects, scenery, crabs, fish, shorePlants, terrain });
  // The staged frame keeps its own water level and hour, but the tide's reach is read from its clock,
  // so a scene staged at the king high water carries the higher stain and the king-tide forecast.
  const shotTide = game.tideInfo();
  const stormReach = game.state.stormy ? Math.max(shotTide.high, game.state.waterLevel + 1) : shotTide.high;
  game.state.tideReach = stormReach;
  game.state.nextReach = shotTide.nextHigh;
  game.state.king = shotTide.king;
  setTideReach(stormReach);
  terrain.buildAll();
  scenery.syncGems();
  let painted = 0;
  function paint() {
    daylight.update(game.state.waterLevel);
    weather?.update(0.016, game.state.waterLevel, player.pos);
    scenery.update(0.016, game.state.waterLevel, 2, player.pos);
    const shotTide2 = game.tideInfo();
    const stormReach2 = game.state.stormy ? Math.max(shotTide2.high, game.state.waterLevel + 1) : shotTide2.high;
    game.state.tideReach = stormReach2;
    game.state.nextReach = shotTide2.nextHigh;
    game.state.king = shotTide2.king;
    if (setTideReach(stormReach2)) terrain.buildAll();
    crabs.update(0.016, game.state.waterLevel, stormReach2);
    fish.update(0.016, game.state.waterLevel);
    shorePlants.update(0.016, game.state.waterLevel, stormReach2);
    hud.update(game.state, game.tideInfo(), player, world);
    setWaterFog();
    renderer.render(scene, camera);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

window.__tideforge = { game, world, player, camera, terrain, effects, scenery, crabs, fish, shorePlants };

if (shotName) {
  titleStarted = performance.now();
  runShot(shotName);
} else {
  requestAnimationFrame(frame);
}
