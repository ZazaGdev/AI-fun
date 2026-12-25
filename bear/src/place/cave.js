import { roundCone, smin } from '../body/paw-shape.js';
import { surfaceNets } from '../body/surface-nets.js';
import { hash2 } from './noise.js';
import { pointAt } from './path.js';

// Read off the sky picture, because the cave is made before and apart from it: it must match layout.js, SUN_WAY.
export const SUN_ELEVATION = 0.351;
const yaw = pointAt(5.5).yaw + (25 * Math.PI) / 180;
const SUN = [-Math.sin(yaw) * Math.cos(SUN_ELEVATION), Math.sin(SUN_ELEVATION), -Math.cos(yaw) * Math.cos(SUN_ELEVATION)];

const BED_PAW = [0.18, 0.08, -0.52];
const alongSun = (d) => BED_PAW.map((v, i) => v + SUN[i] * d);

const OUTER = [
  [[0, -0.1, -0.7], [3.7, 3.35, 4.5]],
  [[-2.8, -0.2, 0.5], [2.5, 2.7, 3.1]],
  [[2.7, -0.2, -1.0], [2.5, 3.0, 3.3]],
  [[0.2, 0.2, 2.3], [3.5, 2.9, 3.0]],
  [[0.5, 2.75, -4.6], [2.3, 0.85, 1.35]],
  [[-2.35, 0.1, -4.9], [1.05, 1.5, 0.9]],
  [[2.15, 0.1, -5.15], [1.05, 1.15, 0.95]],
  [[2.35, 1.35, -3.9], [1.35, 1.65, 1.35]],
  [[-2.75, 0.9, -3.3], [1.1, 1.7, 1.35]],
];
const INNER = [
  [[0.25, 0.35, 0.7], [2.3, 1.5, 1.9]],
  [[-0.15, 0.4, -1.5], [2.5, 2.05, 2.3]],
  [[0.2, 0.45, -3.7], [2.1, 1.85, 2.3]],
  [[0.2, 0.45, -5.6], [1.65, 1.6, 1.6]],
  [[0.1, 0.45, -7.2], [2.2, 2.0, 1.8]],
];
// A gap broken out of the upper left of the mouth, because the low sun would otherwise never reach the bed.
const GAP = { from: alongSun(2.6), to: alongSun(8.6), radii: [0.62, 1.2] };

export const BOUNDS = { lo: [-6.2, -0.55, -7.4], hi: [6.2, 4.4, 6.4] };
export const CELL = 0.055;
const FLOOR = -0.4;

function noise3(x, y, z, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const at = (i, j, k) => hash2(ix + i, iz + k, seed + (iy + j) * 131);
  const a = at(0, 0, 0) + (at(1, 0, 0) - at(0, 0, 0)) * u;
  const b = at(0, 1, 0) + (at(1, 1, 0) - at(0, 1, 0)) * u;
  const c = at(0, 0, 1) + (at(1, 0, 1) - at(0, 0, 1)) * u;
  const d = at(0, 1, 1) + (at(1, 1, 1) - at(0, 1, 1)) * u;
  const low = a + (b - a) * v;
  return (low + (c + (d - c) * v - low) * w) * 2 - 1;
}

// Square roots of its own, because Math.hypot is several times slower and this is asked millions of times.
function union(list, p, k) {
  let d = 1e9;
  for (let i = 0; i < list.length; i++) {
    const [at, half] = list[i];
    const x = (p[0] - at[0]) / half[0];
    const y = (p[1] - at[1]) / half[1];
    const z = (p[2] - at[2]) / half[2];
    const k0 = Math.sqrt(x * x + y * y + z * z);
    const k1 = Math.sqrt((x / half[0]) ** 2 + (y / half[1]) ** 2 + (z / half[2]) ** 2);
    d = smin(d, k1 < 1e-9 ? -1 : (k0 * (k0 - 1)) / k1, k);
  }
  return d;
}

export const cavityAt = (p) => smin(union(INNER, p, 0.45), roundCone(p, GAP.from, GAP.to, GAP.radii[0], GAP.radii[1]), 0.3);

// Blocks broken along flat beds: a plane of its own in every cell, so that the face has facets and ledges, not bumps.
function blocks(x, y, z) {
  const warp = noise3(x * 0.7, y * 0.7, z * 0.7, 5) * 0.5;
  const a = (x * 0.93 + z * 0.37 + warp) * 1.25;
  const b = (y + x * 0.16 + warp * 0.4) * 2.7;
  const c = (z * 0.93 - x * 0.37 - warp) * 1.25;
  const i = Math.floor(a);
  const j = Math.floor(b);
  const k = Math.floor(c);
  const tilt = (n) => hash2(i + j * 57, k, n) - 0.5;
  const out = tilt(11) * 0.14 + (a - i - 0.5) * tilt(12) * 0.12 + (b - j - 0.5) * tilt(13) * 0.1 + (c - k - 0.5) * tilt(14) * 0.12;
  const edge = Math.min(a - i, i + 1 - a, (b - j) * 0.5, (j + 1 - b) * 0.5, c - k, k + 1 - c);
  return out + Math.max(0, 1 - edge / 0.06) * 0.045;
}

export function crackAt(p) {
  const bend = noise3(p[0] * 2.3, p[1] * 2.3, p[2] * 2.3, 21) * 0.35;
  const n = noise3(p[0] * 1.5 + bend, p[1] * 0.6 + bend, p[2] * 1.5, 22);
  return Math.max(0, 1 - Math.abs(n) / 0.075);
}

export function rockAt(p) {
  const base = Math.max(union(OUTER, p, 0.55), -cavityAt(p));
  if (base > 0.9 || base < -0.9) return Math.max(base, FLOOR - p[1]);
  const [x, y, z] = p;
  const rough = noise3(x * 0.85, y * 1.1, z * 0.85, 1) * 0.24
    + noise3(x * 2.6, y * 3.4, z * 2.6, 2) * 0.085
    + noise3(x * 8, y * 10, z * 8, 3) * 0.022;
  // Broken harder where the weather gets at it, because the outer face otherwise reads as one smooth boulder.
  const worn = 1 + Math.min(1, Math.max(0, cavityAt(p) - 0.35)) * 0.9;
  const r = base + rough + blocks(x, y, z) * worn + crackAt(p) * 0.075;
  return Math.max(r, FLOOR - y);
}

export const inRock = (x, z) => union(OUTER, [x, 0.3, z], 0.55) < 0.35;

export function buildCave(cell = CELL) {
  const mesh = surfaceNets(rockAt, BOUNDS.lo, BOUNDS.hi, cell, { exact: false });
  const { positions, normals } = mesh;
  const count = positions.length / 3;
  const open = new Float32Array(count);
  const crack = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const p = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    const out = (far) => Math.min(1, Math.max(0, rockAt([p[0] + normals[i * 3] * far, p[1] + normals[i * 3 + 1] * far, p[2] + normals[i * 3 + 2] * far]) / far));
    open[i] = out(0.25);
    crack[i] = crackAt(p);
  }
  return { ...mesh, open, crack };
}
