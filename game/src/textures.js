// Tideforge's own block art: a 4x4 atlas of 32-pixel canvas tiles painted from code, with a
// speckled, hand-cut look. Nothing is loaded from disk or the network.
import { createRandom } from './random.js';

export const ATLAS_TILES = 4;
export const TILE_PX = 32;

/** The uv rectangle of one atlas tile, in three.js texture space (v runs up). */
export function tileUV(tile) {
  const span = 1 / ATLAS_TILES;
  const col = tile % ATLAS_TILES;
  const row = Math.floor(tile / ATLAS_TILES);
  return {
    u0: col * span,
    v0: 1 - (row + 1) * span,
    u1: (col + 1) * span,
    v1: 1 - row * span,
  };
}

/** One 2x2 "pixel" of a 32px tile. */
const PX = 2;

/** Fill a tile with a base colour and scattered 2px specks. */
function speckle(ctx, rand, base, specks, count) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TILE_PX, TILE_PX);
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = specks[Math.floor(rand() * specks.length)];
    const w = PX * (1 + Math.floor(rand() * 2));
    ctx.fillRect(Math.floor(rand() * 16) * PX, Math.floor(rand() * 16) * PX, w, PX);
  }
}

/** Draw the atlas on a fresh canvas and hand three.js a nearest-filtered texture. */
export function createAtlas(THREE) {
  const size = ATLAS_TILES * TILE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const rand = createRandom(0x71def0);

  const tile = (index, paint) => {
    ctx.save();
    ctx.translate((index % ATLAS_TILES) * TILE_PX, Math.floor(index / ATLAS_TILES) * TILE_PX);
    ctx.beginPath();
    ctx.rect(0, 0, TILE_PX, TILE_PX);
    ctx.clip();
    paint();
    ctx.restore();
  };

  // 0: turf top, bright jade with darker clumps.
  tile(0, () => {
    speckle(ctx, rand, '#4e9a45', ['#5cb052', '#438a3d', '#6fc463', '#3d7d38'], 90);
    ctx.fillStyle = '#7fd070';
    for (let i = 0; i < 7; i += 1) ctx.fillRect(Math.floor(rand() * 15) * PX, Math.floor(rand() * 15) * PX, PX, PX);
  });

  // 1: turf side, soil with a ragged grass fringe along the top.
  tile(1, () => {
    speckle(ctx, rand, '#6b4a33', ['#7a573c', '#5c3f2b', '#835f42'], 70);
    ctx.fillStyle = '#4e9a45';
    ctx.fillRect(0, 0, TILE_PX, PX * 5);
    for (let x = 0; x < 16; x += 1) {
      if (rand() < 0.55) {
        ctx.fillStyle = rand() < 0.5 ? '#5cb052' : '#438a3d';
        ctx.fillRect(x * PX, PX * 5, PX, PX * (1 + Math.floor(rand() * 3)));
      }
    }
  });

  // 2: packed soil beneath the turf.
  tile(2, () => {
    speckle(ctx, rand, '#6b4a33', ['#7c5840', '#5b3e2a', '#8a6548', '#523827'], 110);
  });

  // 3: pale sand with shell flecks.
  tile(3, () => {
    speckle(ctx, rand, '#d9c184', ['#c9ae6f', '#e7d49b', '#bfa263', '#efdfae'], 100);
    ctx.fillStyle = '#f6ecc9';
    for (let i = 0; i < 4; i += 1) ctx.fillRect(Math.floor(rand() * 15) * PX, Math.floor(rand() * 15) * PX, PX, PX);
  });

  // 4: slate stone with cracks and pale edges.
  tile(4, () => {
    speckle(ctx, rand, '#78828f', ['#6b7582', '#8b95a2', '#626b77', '#98a2ae'], 100);
    ctx.strokeStyle = '#59616d';
    ctx.lineWidth = PX;
    ctx.beginPath();
    ctx.moveTo(PX * 3, 0);
    ctx.lineTo(PX * 5, PX * 7);
    ctx.lineTo(PX * 3, PX * 13);
    ctx.moveTo(PX * 9, PX * 4);
    ctx.lineTo(PX * 13, PX * 9);
    ctx.stroke();
  });

  // 5: amberwood bark, vertical grain and knots.
  tile(5, () => {
    speckle(ctx, rand, '#8d5c36', ['#9c6a3f', '#7b4d2c', '#a9764a'], 40);
    ctx.fillStyle = '#6d4227';
    for (let x = 0; x < 16; x += 2) if (rand() < 0.5) ctx.fillRect(x * PX, 0, PX, TILE_PX);
    ctx.fillStyle = '#5a3520';
    ctx.fillRect(PX * 4, PX * 6, PX * 2, PX * 2);
    ctx.fillRect(PX * 11, PX * 11, PX * 2, PX * 2);
    ctx.fillStyle = '#c08a58';
    ctx.fillRect(PX * 4, PX * 6, PX, PX);
  });

  // 6: amberwood rings on a cut end.
  tile(6, () => {
    speckle(ctx, rand, '#a9764a', ['#9a683f', '#b98554'], 30);
    ctx.strokeStyle = '#7b4d2c';
    ctx.lineWidth = PX;
    for (let r = 3; r < 15; r += 4) {
      ctx.beginPath();
      ctx.arc(PX * 8, PX * 8, PX * r * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#6d4227';
    ctx.fillRect(PX * 7, PX * 7, PX * 2, PX * 2);
  });

  // 7: jadeleaf canopy, clumped leaves with dark gaps.
  tile(7, () => {
    speckle(ctx, rand, '#2f7f4a', ['#266b3d', '#3f9a5c', '#225f36', '#4aa867'], 120);
    ctx.fillStyle = '#194c2b';
    for (let i = 0; i < 6; i += 1) ctx.fillRect(Math.floor(rand() * 15) * PX, Math.floor(rand() * 15) * PX, PX, PX);
    ctx.fillStyle = '#63b878';
    for (let i = 0; i < 5; i += 1) ctx.fillRect(Math.floor(rand() * 15) * PX, Math.floor(rand() * 15) * PX, PX, PX);
  });

  // 8: tideglass, a pale pane with a bright frame and a diagonal shine.
  tile(8, () => {
    ctx.clearRect(0, 0, TILE_PX, TILE_PX);
    ctx.fillStyle = 'rgba(168, 224, 234, 0.42)';
    ctx.fillRect(0, 0, TILE_PX, TILE_PX);
    ctx.strokeStyle = 'rgba(222, 248, 252, 0.95)';
    ctx.lineWidth = PX;
    ctx.strokeRect(PX, PX, TILE_PX - PX * 2, TILE_PX - PX * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.moveTo(PX * 4, PX * 13);
    ctx.lineTo(PX * 11, PX * 4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillRect(PX * 5, PX * 4, PX, PX);
  });

  // 9: sunstone, an amber crystal cut into facets.
  tile(9, () => {
    speckle(ctx, rand, '#e89a2e', ['#f2ad46', '#d98622', '#ffc963'], 60);
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath();
    ctx.moveTo(PX * 8, PX * 1);
    ctx.lineTo(PX * 13, PX * 6);
    ctx.lineTo(PX * 10, PX * 13);
    ctx.lineTo(PX * 5, PX * 11);
    ctx.lineTo(PX * 4, PX * 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff6d6';
    ctx.fillRect(PX * 7, PX * 3, PX * 2, PX * 4);
    ctx.fillStyle = '#b96916';
    ctx.fillRect(PX * 2, PX * 2, PX, PX * 3);
    ctx.fillRect(PX * 12, PX * 11, PX * 2, PX);
  });

  // 10: understone, dark and dense with hairline cracks.
  tile(10, () => {
    speckle(ctx, rand, '#2f333c', ['#3b404a', '#262a31', '#474d58'], 90);
    ctx.strokeStyle = '#1c2027';
    ctx.lineWidth = PX;
    ctx.beginPath();
    ctx.moveTo(PX * 2, PX * 3);
    ctx.lineTo(PX * 7, PX * 7);
    ctx.lineTo(PX * 6, PX * 12);
    ctx.moveTo(PX * 11, PX * 1);
    ctx.lineTo(PX * 13, PX * 6);
    ctx.stroke();
  });

  // 11: the beacon's pale pillar with an amber channel.
  tile(11, () => {
    speckle(ctx, rand, '#d8cba6', ['#c7b992', '#e4d9b8', '#bfae86'], 60);
    ctx.fillStyle = '#ffb84d';
    ctx.fillRect(PX * 7, 0, PX * 2, TILE_PX);
    ctx.fillStyle = '#ffe3a8';
    ctx.fillRect(PX * 7, PX * 2, PX, PX * 2);
    ctx.fillRect(PX * 7, PX * 10, PX, PX * 2);
    ctx.fillStyle = '#8f7f5b';
    ctx.fillRect(0, PX * 14, TILE_PX, PX);
  });

  // 13: weirstone, pale salt-bitten rock banded with the marks the ebb left on it.
  tile(13, () => {
    speckle(ctx, rand, '#b3c4bd', ['#a2b3ac', '#c6d6ce', '#93a49d', '#d3e2da'], 90);
    ctx.fillStyle = 'rgba(240, 250, 244, 0.9)';
    for (let i = 0; i < 5; i += 1) {
      const y = Math.floor(rand() * 5) * PX;
      ctx.fillRect(Math.floor(rand() * 9) * PX, y, PX * (2 + Math.floor(rand() * 4)), PX);
    }
    ctx.fillStyle = 'rgba(236, 249, 243, 0.75)';
    ctx.fillRect(0, 0, TILE_PX, PX);
    ctx.strokeStyle = '#6f8b84';
    ctx.lineWidth = PX;
    ctx.beginPath();
    ctx.moveTo(0, PX * 9);
    ctx.lineTo(PX * 6, PX * 10);
    ctx.lineTo(PX * 9, PX * 14);
    ctx.moveTo(PX * 10, PX * 3);
    ctx.lineTo(PX * 13, PX * 6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(92, 132, 130, 0.55)';
    ctx.fillRect(PX * 3, PX * 12, PX * 3, PX);
  });

  // 12 and 14 to 15: a mossy stone accent for the summit plinth.
  tile(12, () => {
    speckle(ctx, rand, '#6f7a86', ['#7f8a96', '#5f6975', '#8b96a2'], 80);
    ctx.fillStyle = '#4e8a54';
    ctx.fillRect(0, 0, PX * 6, PX * 2);
    ctx.fillRect(PX * 10, PX * 2, PX * 5, PX);
    ctx.fillRect(PX * 2, PX * 13, PX * 7, PX * 2);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
