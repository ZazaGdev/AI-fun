import { noise2, smooth, clamp, mix } from './noise.js';
import { END_U, offWay, wayHeight, xAt } from './path.js';
import { APEX_U, BED as SILL, POOL, WATER, lipNear, zoneAt } from './river-shape.js';

export { POOL };
export const LIP_U = APEX_U;
const X_END = xAt(END_U);

export const riverMiddle = (u) => X_END + (8 * Math.sin((u - END_U) / 17) + 2.2 * Math.sin((u - END_U) / 5.3)) * smooth(END_U + 2, END_U + 14, u);
// The ground bends later than the trees were strewn for, because an early bend puts a bare cliff across the pool.
export const riverCourse = (u) => X_END + (8 * Math.sin((u - END_U) / 17) + 2.2 * Math.sin((u - END_U) / 5.3)) * smooth(END_U + 11, END_U + 27, u);
export const riverHalf = (u) => 6.2 + noise2(u * 0.13, 4, 23) * 2.6 - 2.4 * smooth(END_U + 45, END_U + 110, u)
  - 2.6 * smooth(0.05, 0.7, noise2(u * 0.17, 9, 31)) * smooth(END_U + 8, END_U + 14, u);

export function mossNoise(x, z) {
  return noise2(x * 1.3, z * 1.3, 11) + noise2(x * 3.3, z * 3.3, 12) * 0.55 + noise2(x * 8.8, z * 8.8, 13) * 0.25;
}

// Nothing has trodden the bed, so the trail only shows towards the mouth.
export const trailAt = (x, z) => (1 - smooth(0.32, 0.56, offWay(x, z) + noise2(x * 2.4, z * 2.4, 6) * 0.08)) * smooth(1.2, 3.8, -z);

// Dressed apart, because nowhere else does the eye come within a hand of the ground.
export const BED = { x: 0.05, z: -0.5 };
export const fromBed = (x, z) => Math.hypot(x - BED.x, z - BED.z);

export function mossAt(x, z) {
  const bed = 1 - smooth(0.8, 2.2, Math.hypot(x, z + 0.4) + noise2(x * 3, z * 3, 16) * 0.3);
  return Math.max(bed, smooth(-0.35, 0.6, mossNoise(x, z)) * (1 - trailAt(x, z)));
}

// The hill that the outcrop of the cave stands out of, so that it is no lone lump on flat ground.
export function bankAt(x, z) {
  const beside = smooth(3.3, 5.6, Math.abs(x - 0.1) + noise2(x * 0.5, z * 0.5, 17) * 0.7) * smooth(-6.8, -3.2, z + noise2(x * 0.4, 2, 18) * 0.8);
  const behind = smooth(3.4, 6.2, z + noise2(x * 0.6, z * 0.6, 19) * 0.6);
  return Math.max(beside * 1.5, behind * 2.4);
}

export function riverAt(x, z) {
  const u = -z;
  const bank = noise2(x * 0.35, z * 0.35, 21) * 1.2;
  const half = riverHalf(u);
  return smooth(END_U - 1.6, END_U - 0.5, u + bank * 0.3) * (1 - smooth(half - 1.8, half + 0.8, Math.abs(x - riverMiddle(u)) + bank));
}

export function groundHeight(x, z) {
  const u = -z;
  const d = offWay(x, z);
  const beside = smooth(0.3, 0.95, d);
  let y = wayHeight(clamp(u, 0, END_U))
    + noise2(x * 0.8, z * 0.8, 1) * (0.012 + 0.055 * beside)
    + noise2(x * 2.6, z * 2.6, 2) * (0.006 + 0.028 * beside)
    + noise2(x * 8, z * 8, 3) * 0.006
    + mossAt(x, z) * (0.022 + noise2(x * 14, z * 14, 5) * 0.012 + Math.abs(noise2(x * 6.5, z * 6.5, 14)) * 0.035 * smooth(0.45, 0.8, d))
    - 0.055 * trailAt(x, z);
  const far = Math.abs(x - mix(xAt(clamp(u, 0, END_U)), riverCourse(u), smooth(END_U - 2, END_U + 3, u)));
  const half = riverHalf(u) + noise2(x * 0.4, z * 0.4, 24) * 1.5;
  const side = smooth(END_U - 3, END_U + 4, u);
  const rise = mix(clamp((d - 1.3) / 14, 0, 1.5) ** 1.35, clamp((far - half + 0.5) / 17, 0, 1.6) ** 1.05, side);
  const hill = 1 + noise2(x * 0.09, z * 0.09, 7) * 0.45 + noise2(x * 0.27, z * 0.27, 8) * 0.14;
  const low = smooth(LIP_U - 0.2, LIP_U + 0.55, u + noise2(x * 0.7, 3, 9) * 0.3 - Math.min(2.5, (x - X_END) ** 2 * 0.09));
  const wooded = rise * hill * (d > 1.3 ? 3.2 + 4 * side : 0);
  const drop = low * (POOL - 0.55 - wayHeight(END_U)) * (1 - smooth(half - 2, half + 3.5, far));
  const humps = low * (noise2(x * 0.55, z * 0.55, 25) * 0.55 + noise2(x * 1.7, z * 1.7, 26) * 0.2) * smooth(half - 3, half, far);
  y += wooded + drop + humps + bankAt(x, z);
  const zone = Math.abs(x) < 16 ? zoneAt(u) : 0;
  return zone > 0 ? mix(y, riverBed(x, u, y), zone) : y;
}

function riverBed(x, u, forest) {
  const { d } = lipNear(x, u);
  const stones = noise2(x * 3.1, u * 3.1, 61) * 0.02 + noise2(x * 9, u * 9, 62) * 0.008;
  const side = Math.abs(x) + noise2(x * 0.7, u * 0.7, 63) * 1.1;
  const shore = smooth(7.4, 10.2, side);
  const ends = smooth(APEX_U + 9.4, APEX_U + 12, u) * smooth(6.2, 8.4, side);
  // Raised, because behind the tight far end of an arm no rows of the sheet reach and the bed would lie dry.
  const head = Math.exp(-(((Math.abs(x) - 5.6) / 1.2) ** 2) - (((u - APEX_U - 7.4) / 1.3) ** 2)) * smooth(-0.15, -0.9, d);
  const upper = SILL + stones + shore * (0.8 + noise2(x * 0.5, u * 0.5, 64) * 0.3) + ends * 0.9 + head * 0.9 + smooth(-2.7, -3.6, d) * 0.45;
  const pool = POOL - 0.65 + shore * 2.9 + ends * 3;
  const made = mix(upper, pool, smooth(-0.04, 0.2, d));
  // Never below the forest where that already stands high, so the banks keep their hills.
  return mix(made, Math.max(made, forest), shore);
}

export function underWater(x, z, above = 0.02) {
  const u = -z;
  if (u < END_U - 2.6) return false;
  const level = u > APEX_U + 9 || lipNear(x, u).d > 0 ? POOL : WATER;
  return groundHeight(x, z) < level + above;
}

export const bedUnder = (z, y) => (-z > END_U - 2.6 ? smooth(WATER + 0.12, WATER + 0.03, y) : 0);

export function coverAt(x, z, y = groundHeight(x, z)) {
  const trail = trailAt(x, z);
  const river = Math.max(riverAt(x, z), bedUnder(z, y));
  return {
    needles: smooth(-0.2, 0.25, noise2(x * 0.8, z * 0.8, 71) + noise2(x * 2.6, z * 2.6, 72) * 0.45) * (1 - bedUnder(z, y)),
    // None in the cave or before its mouth, because seen this low the scan's stones smear into a pale pattern.
    stones: Math.max(river, smooth(0.55, 0.75, noise2(x * 0.9, z * 0.9, 73) + noise2(x * 3.1, z * 3.1, 74) * 0.3) * (1 - trail) * 0.7 * smooth(6.5, 8.5, -z)),
    moss: mossAt(x, z) * (1 - river),
    trail: trail * (1 - river),
  };
}

