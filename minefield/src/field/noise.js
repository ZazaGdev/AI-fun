export function hash(x, y, salt = 0) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(salt | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const ease = (t) => t * t * (3 - 2 * t);

export function noise(x, y, salt = 0) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = ease(x - ix);
  const fy = ease(y - iy);
  const a = hash(ix, iy, salt);
  const b = hash(ix + 1, iy, salt);
  const c = hash(ix, iy + 1, salt);
  const d = hash(ix + 1, iy + 1, salt);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export const wave = (x, y, salt = 0) => noise(x, y, salt) * 2 - 1;

export const fbm = (x, y, salt = 0) => wave(x, y, salt) * 0.62 + wave(x * 2.13 + 7.1, y * 2.13 - 3.3, salt + 1) * 0.26 + wave(x * 4.7 - 1.9, y * 4.7 + 5.2, salt + 2) * 0.12;

export const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));
