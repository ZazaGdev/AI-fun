import { SOD, THICK } from './layout.js';
import { fbm, hash, smooth, wave } from './noise.js';

export const HALF_SOD = SOD / 2;
export const CORNER = 0.05;

export function edgeAt(square, x, z) {
  return wave(x * 23 + square * 7.3, z * 23 - square * 3.1, 11) * 0.007 + wave(x * 61 - square, z * 61 + square, 12) * 0.004;
}

export function rimDistance(x, z) {
  const qx = Math.abs(x) - (HALF_SOD - CORNER);
  const qz = Math.abs(z) - (HALF_SOD - CORNER);
  return CORNER - Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - Math.min(Math.max(qx, qz), 0);
}

export function topAt(square, x, z) {
  const bumps = fbm(x * 14 + square * 5.7, z * 14 + square * 2.9, 21) * 0.006 + wave(x * 4 + square, z * 4 - square, 22) * 0.005;
  const shoulder = 1 - smooth(0, 0.045, rimDistance(x, z));
  return THICK / 2 + bumps - shoulder * shoulder * 0.014;
}

export const liftOf = (square) => (hash(square, 3, 31) - 0.5) * 0.012;
export const yawOf = (square) => (hash(square, 5, 31) - 0.5) * 0.045;
export const tiltOf = (square) => [(hash(square, 7, 31) - 0.5) * 0.02, (hash(square, 9, 31) - 0.5) * 0.02];
