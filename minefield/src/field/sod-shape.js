import { SOD, THICK } from './layout.js';
import { clamp, fbm, hash, smooth, wave } from './noise.js';

export const HALF_SOD = SOD / 2;

function edgeOffset(square, side, along) {
  const shift = (hash(square, side, 41) - 0.5) * 0.007;
  const amp = 0.8 + hash(square, side, 42) * 0.8;
  const ragged = wave(along * 9 + square * 3.1, side * 7.7, 43) * 0.0065 + wave(along * 23, square * 1.7 + side * 5, 48) * 0.0045 + wave(along * 55, square + side * 13.3, 44) * 0.002;
  return clamp(shift + amp * ragged, -0.012, 0.0065);
}

function cornerRadius(square, x, z) {
  const corner = (x > 0 ? 1 : 0) + (z > 0 ? 2 : 0);
  const size = hash(square, corner, 46);
  return hash(square, corner, 45) < 0.18 ? 0.065 + size * 0.05 : 0.01 + size * 0.022;
}

// Taken in the plain square's own numbers, before warp(), so that blades, roots and mesh agree without undoing it.
export function rimDistance(square, x, z) {
  const radius = cornerRadius(square, x, z);
  const qx = Math.abs(x) - (HALF_SOD - radius);
  const qz = Math.abs(z) - (HALF_SOD - radius);
  return radius - Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - Math.min(Math.max(qx, qz), 0);
}

export function warp(square, x, z) {
  const radius = cornerRadius(square, x, z);
  const inner = HALF_SOD - radius;
  let dx = Math.max(Math.abs(x) - inner, 0);
  let dz = Math.max(Math.abs(z) - inner, 0);
  if (dx > 0 && dz > 0) {
    const share = Math.max(dx, dz) / Math.hypot(dx, dz);
    const broken = radius > 0.04 ? 1 + wave(x * 90 + square, z * 90, 47) * 0.22 : 1;
    dx *= share * broken;
    dz *= share * broken;
  }
  const wx = Math.sign(x) * (Math.min(Math.abs(x), inner) + dx);
  const wz = Math.sign(z) * (Math.min(Math.abs(z), inner) + dz);
  return [
    wx + Math.sign(x) * edgeOffset(square, x > 0 ? 0 : 1, z) * smooth(HALF_SOD - 0.07, HALF_SOD, Math.abs(x)),
    wz + Math.sign(z) * edgeOffset(square, z > 0 ? 2 : 3, x) * smooth(HALF_SOD - 0.07, HALF_SOD, Math.abs(z)),
  ];
}

// How far the wall stands out (below zero: in) at a height y, in the plain square's own numbers. Waves flatter than tall,
// because upright ones read as planks. The mesh, the crumbs and the threads all sit on this one wall.
export function wallPush(square, x, z, y) {
  const depth = (THICK / 2 - y) / THICK;
  const along = x + z;
  // Skewed, because value noise laid square to the wall shows its own cells as upright joints.
  const crumble = wave(along * 9 + y * 31 + square * 9, y * 55 - along * 4, 61) * 0.0055 + wave((x - z) * 17 - y * 47, y * 90 + (x - z) * 7 + square, 62) * 0.004;
  const under = smooth(0.4, 1, depth) * (0.014 + 0.012 * wave(along * 10 + y * 27 - square, y * 45 - along * 6, 63));
  return crumble * smooth(0.05, 0.3, depth) - under;
}

export function outwards(x, z) {
  const out = Math.hypot(x, z) || 1;
  return [Math.abs(x) > Math.abs(z) ? Math.sign(x) : (x / out) * 0.4, Math.abs(z) >= Math.abs(x) ? Math.sign(z) : (z / out) * 0.4];
}

export function wallAt(square, x, z, y) {
  const [wx, wz] = warp(square, x, z);
  const [nx, nz] = outwards(x, z);
  const push = wallPush(square, x, z, y);
  return [wx + nx * push, wz + nz * push];
}

export const underDrop = (square, x, z) => fbm(x * 7 + square, z * 7, 64) * 0.022 + wave(x * 26 + square * 3, z * 26, 66) * 0.006;

export function topAt(square, x, z) {
  const bumps = fbm(x * 14 + square * 5.7, z * 14 + square * 2.9, 21) * 0.008 + wave(x * 4 + square, z * 4 - square, 22) * 0.006;
  const shoulder = 1 - smooth(0, 0.012, rimDistance(square, x, z));
  return THICK / 2 + bumps - shoulder * shoulder * 0.005;
}

export const liftOf = (square) => (hash(square, 3, 31) - 0.5) * 0.012;
export const yawOf = (square) => (hash(square, 5, 31) - 0.5) * 0.045;
export const tiltOf = (square) => [(hash(square, 7, 31) - 0.5) * 0.02, (hash(square, 9, 31) - 0.5) * 0.02];
