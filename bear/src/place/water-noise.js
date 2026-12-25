import { hash2, mix } from './noise.js';

const fade = (t) => t * t * (3 - 2 * t);

function value(x, y, period, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const u = fade(x - ix);
  const v = fade(y - iy);
  const at = (i, j) => hash2(((i % period) + period) % period, ((j % period) + period) % period, seed);
  return mix(mix(at(ix, iy), at(ix + 1, iy), u), mix(at(ix, iy + 1), at(ix + 1, iy + 1), u), v);
}

function fbm(x, y, cells, octaves, seed) {
  let sum = 0;
  let weight = 0;
  for (let k = 0, amount = 1; k < octaves; k++, amount *= 0.55) {
    const period = cells << k;
    sum += value(x * period, y * period, period, seed + k) * amount;
    weight += amount;
  }
  return sum / weight;
}

function lace(x, y, cells, seed) {
  const px = x * cells;
  const py = y * cells;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  let first = 9;
  let second = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const [wx, wy] = [(ix + i + cells) % cells, (iy + j + cells) % cells];
      const far = Math.hypot(ix + i + hash2(wx, wy, seed) - px, iy + j + hash2(wx, wy, seed + 1) - py);
      if (far < first) {
        second = first;
        first = far;
      } else if (far < second) second = far;
    }
  }
  return Math.max(0, 1 - (second - first) * 2.4);
}

export const NOISE_SIZE = 256;

// One tile of four patterns, because noise worked out in the shader of this much water costs milliseconds.
export function waterNoise() {
  const data = new Uint8Array(NOISE_SIZE * NOISE_SIZE * 4);
  const stretched = (v) => Math.max(0, Math.min(255, Math.round(((v - 0.5) * 1.7 + 0.5) * 255)));
  for (let j = 0; j < NOISE_SIZE; j++) {
    for (let i = 0; i < NOISE_SIZE; i++) {
      const [x, y] = [i / NOISE_SIZE, j / NOISE_SIZE];
      const warpX = (value(x * 8, y * 8, 8, 91) - 0.5) * 0.06;
      const warpY = (value(x * 8, y * 8, 8, 92) - 0.5) * 0.06;
      const at = (j * NOISE_SIZE + i) * 4;
      data[at] = stretched(fbm(x, y, 6, 4, 81));
      data[at + 1] = stretched(fbm(x, y, 7, 4, 85));
      data[at + 2] = Math.round(lace((x + warpX + 1) % 1, (y + warpY + 1) % 1, 9, 87) * 255);
      data[at + 3] = stretched(fbm(x, y, 24, 3, 89));
    }
  }
  return data;
}
