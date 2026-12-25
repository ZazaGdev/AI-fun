import { hash2, smooth } from './noise.js';

// The ground repeats after this far, a whole number of strides, so that the walk can go round for ever.
export const PERIOD = 6.96;

export function loopNoise(x, z, cells, seed = 0) {
  const size = PERIOD / cells;
  const gx = x / size;
  const gz = z / size;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const wrap = (k) => ((k % cells) + cells) % cells;
  const a = hash2(ix, wrap(iz), seed);
  const b = hash2(ix + 1, wrap(iz), seed);
  const c = hash2(ix, wrap(iz + 1), seed);
  const d = hash2(ix + 1, wrap(iz + 1), seed);
  return 2 * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) - 1;
}

export function mossNoise(x, z) {
  return loopNoise(x, z, 9, 11) + loopNoise(x, z, 23, 12) * 0.55 + loopNoise(x, z, 61, 13) * 0.25;
}

export const mossAt = (x, z) => smooth(-0.38, 0.55, mossNoise(x, z));

export function groundHeight(x, z) {
  const rise = loopNoise(x, z, 5, 1) * 0.028 + loopNoise(x, z, 17, 2) * 0.01 + loopNoise(x, z, 49, 3) * 0.004;
  const bank = smooth(0.55, 2.6, Math.abs(x)) * (0.14 + 0.16 * (loopNoise(x, z, 7, 4) + 1) / 2);
  return rise + bank + mossAt(x, z) * (0.022 + loopNoise(x, z, 130, 5) * 0.009);
}
