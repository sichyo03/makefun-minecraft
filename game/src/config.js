// Tideforge's tuning, in one place: the island's size, the tidal clock, every block kind
// (its name, texture tiles and whether the salt water can eat it) and the player's body.

/** The fixed simulation step, in seconds. */
export const STEP = 1 / 60;

/** The voxel grid, in cells: two shores sit inside it with open water all around them. */
export const WORLD = { sx: 72, sy: 48, sz: 72, chunk: 16 };

/**
 * The tide: the sea climbs from low to high and back every `period` seconds. `warn` is how many
 * seconds before high water the HUD raises its flood warning, so a crossing or a build can be
 * called off in time. Every `kingEvery`th high water is a king tide: it climbs one block higher
 * than the salt line (`king`), and raises its warning `kingWarn` seconds out instead of `warn`.
 */
export const SEA = { low: 10, high: 15, king: 16, kingEvery: 4, period: 40, warn: 8, kingWarn: 15 };

/** The high-water line of the tide whose high water falls at the end of `cycle` (0-based). */
export function tideHighOf(cycle) {
  return (cycle + 1) % SEA.kingEvery === 0 ? SEA.king : SEA.high;
}

/** True when the high water ending `cycle` is a king tide. */
export function isKingTide(cycle) {
  return tideHighOf(cycle) > SEA.high;
}

/** How many sunstones a seed hides: six on each shore, the ladder's twelve. */
export const GEMS = 12;

/** The part of the shore the tide can eat, and how fast it chews. */
export const ERODE = { min: SEA.low - 1, max: SEA.king + 0.6, interval: 0.62, perTick: 4, attempts: 110 };

/**
 * The ebb's wrack: at every low water the sea strands a handful of weirstone along the shore — the
 * one stone it cannot eat — and the flood takes back whatever the player has not carried off.
 */
export const WRACK = { nodes: 10, min: 7, max: 13, yield: 2, band: 2 };

/** The player's body, speed and reach, in blocks and seconds. */
export const PLAYER = {
  height: 1.75,
  eye: 1.62,
  radius: 0.31,
  speed: 5.6,
  sprint: 8.4,
  jump: 8.4,
  gravity: 26,
  reach: 6.4,
  maxHealth: 100,
};

/**
 * The sea as a place to be, not only a hazard: how far a body floats with its face clear of the
 * surface, how hard the water lifts a swimmer who goes under, how fast they swim, and how long a
 * breath lasts before the deep starts taking vigor.
 */
export const WATER = {
  floatDepth: 1.42, // feet sit this far below the surface when the sea holds the body up
  drift: 3.4, // how firmly buoyancy brings the body back to its float line
  rise: 2.6, // the fastest the sea lifts a swimmer, in blocks a second
  kick: 1.6, // extra rise a held jump (Space) adds, enough to catch a shore block
  swimSpeed: 0.56, // a swimmer moves at this share of walking speed
  breath: 9, // seconds of full submersion before the breath is gone
  drown: 18, // vigor a second lost once the breath is gone
  recover: 34, // breath a second regained with the face in the air
};

export const AIR = 0;
export const GRASS = 1;
export const SAND = 2;
export const STONE = 3;
export const WOOD = 4;
export const LEAVES = 5;
export const GLASS = 6;
export const SUNSTONE = 7;
export const BEDROCK = 8;
export const BEACON = 9;
export const EBB = 10;

/** Every block: a tile for its top, side and bottom faces, and whether the tide can eat it. */
export const BLOCKS = [
  { id: AIR, name: 'Air', solid: false, glass: false, erodable: false, drop: null, color: 0x000000, tiles: null },
  { id: GRASS, name: 'Verdant Turf', solid: true, glass: false, erodable: true, drop: GRASS, color: 0x5aa94b, tiles: { top: 0, side: 1, bottom: 2 } },
  { id: SAND, name: 'Pale Sand', solid: true, glass: false, erodable: true, drop: SAND, color: 0xd9c184, tiles: { top: 3, side: 3, bottom: 3 } },
  { id: STONE, name: 'Slate Stone', solid: true, glass: false, erodable: true, drop: STONE, color: 0x7c8794, tiles: { top: 4, side: 4, bottom: 4 } },
  { id: WOOD, name: 'Amberwood', solid: true, glass: false, erodable: true, drop: WOOD, color: 0xb07a42, tiles: { top: 6, side: 5, bottom: 6 } },
  { id: LEAVES, name: 'Jadeleaf', solid: true, glass: false, erodable: true, drop: LEAVES, color: 0x2f7f4a, tiles: { top: 7, side: 7, bottom: 7 } },
  { id: GLASS, name: 'Tideglass', solid: true, glass: true, erodable: true, drop: GLASS, color: 0xa9dfe8, tiles: { top: 8, side: 8, bottom: 8 } },
  { id: SUNSTONE, name: 'Sunstone', solid: true, glass: false, erodable: false, drop: null, color: 0xffc247, tiles: { top: 9, side: 9, bottom: 9 } },
  { id: BEDROCK, name: 'Understone', solid: true, glass: false, erodable: false, drop: null, color: 0x2b2f38, tiles: { top: 10, side: 10, bottom: 10 } },
  { id: BEACON, name: 'Tide Beacon', solid: true, glass: false, erodable: false, drop: null, color: 0xffd27a, tiles: { top: 11, side: 11, bottom: 11 } },
  // The sea leaves this one behind and cannot take it back: weir-stone rides the ebb, and only the
  // player can set it down above the water it was stranded by.
  { id: EBB, name: 'Weirstone', solid: true, glass: false, erodable: false, drop: null, color: 0xc9d6cd, tiles: { top: 13, side: 13, bottom: 13 } },
];

/** The hotbar: what the player can place, in key order. */
export const HOTBAR = [STONE, WOOD, GLASS, LEAVES, SAND, GRASS, EBB];

/** What a fresh forge begins with: a few weirstone, so the sea-proof stone can be tried at once. */
export const START_INV = { [STONE]: 40, [WOOD]: 24, [GLASS]: 16, [LEAVES]: 20, [SAND]: 24, [GRASS]: 12, [EBB]: 4 };

/** Minutes and seconds, for the end screens. */
export function clockText(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
