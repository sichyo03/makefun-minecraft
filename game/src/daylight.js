// The sea's clock, and the light that keeps its hours: the day runs backwards with the water.
// Low tide is dawn over a pale salt sea; as the sea climbs the sun slides down the western sky
// into the haze, and high water lands at dusk, when the sea goes dark under its own warm foam and
// everything amber on the island — sunstones, the beacon, the drift camp's fire — burns harder
// against the failing day. One palette drives the sky dome, the sun disc, the fog, the sea and the
// two lights, so every part of the island changes hour together and a rising tide is something
// the player can see coming from inside the world.
import { SEA } from './config.js';

/** Three hours of the same day: dawn at low water, the long afternoon, dusk at high water. */
const HOURS = [
  {
    at: 0,
    skyTop: 0x163a58, skyHorizon: 0xbfe0dc, skyLow: 0x7fa9ad,
    fog: 0xa9cfd8,
    sun: 0xffe9c4, sunPower: 1.35,
    hemiSky: 0xd7eef5, hemiGround: 0x2b3a2c, hemiPower: 1.0,
    waterDeep: 0x0d4252, waterShallow: 0x2f93a4, waterFoam: 0xbfe9ee,
    cloud: 0xf7fbf8, cloudAlpha: 0.82,
    disc: 0xffd68e, discAlpha: 0.62, discScale: 38, discY: 72, discShift: 0,
    exposure: 1.08,
  },
  {
    at: 0.55,
    skyTop: 0x1e3f5a, skyHorizon: 0xd2ddd2, skyLow: 0x84999b,
    fog: 0xb6cdc9,
    sun: 0xffe8c8, sunPower: 1.3,
    hemiSky: 0xdfeaf0, hemiGround: 0x35402f, hemiPower: 1.02,
    waterDeep: 0x113c4d, waterShallow: 0x348192, waterFoam: 0xcfdccb,
    cloud: 0xf6f4e8, cloudAlpha: 0.8,
    disc: 0xffd59a, discAlpha: 0.66, discScale: 42, discY: 60, discShift: 8,
    exposure: 1.1,
  },
  {
    at: 1,
    skyTop: 0x353a63, skyHorizon: 0xeda97c, skyLow: 0x8f8095,
    fog: 0xbfa6a2,
    sun: 0xffc493, sunPower: 1.05,
    hemiSky: 0xd9c0b6, hemiGround: 0x4a3f45, hemiPower: 0.95,
    waterDeep: 0x1c4155, waterShallow: 0x3d8b9c, waterFoam: 0xf0caa6,
    cloud: 0xf6c9a4, cloudAlpha: 0.6,
    disc: 0xffb37a, discAlpha: 0.8, discScale: 46, discY: 34, discShift: 20,
    exposure: 1.12,
  },
];

const COLOR_KEYS = [
  'skyTop', 'skyHorizon', 'skyLow', 'fog', 'sun', 'hemiSky', 'hemiGround',
  'waterDeep', 'waterShallow', 'waterFoam', 'cloud', 'disc',
];
const NUMBER_KEYS = ['sunPower', 'hemiPower', 'cloudAlpha', 'discAlpha', 'discScale', 'discY', 'discShift', 'exposure'];

/** Where the sea sits between low and high water, 0 to 1: the hour of the day. */
function seaSink(waterLevel) {
  return Math.max(0, Math.min(1, (waterLevel - SEA.low) / (SEA.high - SEA.low)));
}

export function createDaylight(THREE, { scenery, sunLight, hemiLight, renderer }) {
  const palette = { sink: 0 };
  for (const key of COLOR_KEYS) palette[key] = new THREE.Color();
  for (const key of NUMBER_KEYS) palette[key] = 0;
  const scratch = new THREE.Color();

  /** Blend the two hours the water sits between and hand the result to the world. */
  function update(waterLevel) {
    const sink = seaSink(waterLevel);
    let i = 0;
    while (i < HOURS.length - 2 && sink > HOURS[i + 1].at) i += 1;
    const from = HOURS[i];
    const to = HOURS[i + 1];
    const span = to.at - from.at || 1;
    const t = Math.max(0, Math.min(1, (sink - from.at) / span));
    for (const key of COLOR_KEYS) palette[key].setHex(from[key]).lerp(scratch.setHex(to[key]), t);
    for (const key of NUMBER_KEYS) palette[key] = from[key] + (to[key] - from[key]) * t;
    palette.sink = sink;

    sunLight.color.copy(palette.sun);
    sunLight.intensity = palette.sunPower;
    sunLight.position.set(68 + palette.discShift * 1.6, 96 - palette.discY * 0.55, 34 - palette.discShift);
    hemiLight.color.copy(palette.hemiSky);
    hemiLight.groundColor.copy(palette.hemiGround);
    hemiLight.intensity = palette.hemiPower;
    renderer.toneMappingExposure = palette.exposure;
    scenery.setLight(palette);
    return palette;
  }

  return { update, palette };
}
