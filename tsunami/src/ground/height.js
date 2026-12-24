import { noise2, smooth, mix, clamp } from './noise.js';

export const GRID = { nx: 1800, nz: 1200, dx: 0.5, x0: -390, z0: -300 };
export const WALL_X = 60;
export const WALL_TOP = 2.5;
export const SEA_DEPTH = 9;
export const SEA_LENGTH = 350;
export const CITY_END = 410;
export const KERB = 0.15;
export const RUBBLE = 1.1;

export const SHORE_ROAD = { from: 72, to: 81 };
export const STREET_STEP = 60;
export const STREET_HALF = 4;
export const CROSS_STREETS = [134, 194, 254, 314, 374].map((x) => ({ from: x - 3.5, to: x + 3.5 }));

export const CITY_TOP = 16;
const UPHILL = { x: 134, y: 4.4 };
// Steeper from the first cross street on, because on one gentle slope the flood ran 250 m inland and could not drain in time.
const evenSlope = (x) => (x < UPHILL.x ? mix(WALL_TOP, UPHILL.y, clamp((x - WALL_X) / (UPHILL.x - WALL_X), 0, 1)) : mix(UPHILL.y, CITY_TOP, clamp((x - UPHILL.x) / (CITY_END - UPHILL.x), 0, 1)));
// The promenade meets the shore road without a step, because behind a kerb the road stayed a pond until the end.
export const cityHeight = (x) => (x < SHORE_ROAD.from && x > WALL_X ? mix(WALL_TOP, evenSlope(SHORE_ROAD.from) - KERB, (x - WALL_X) / (SHORE_ROAD.from - WALL_X)) : evenSlope(x));

const nearestStreet = (z) => z - Math.round(z / STREET_STEP) * STREET_STEP;

// Openings with ramps at the street ends, because behind a closed wall the flood stood in the streets until the end.
export const MOUTH = { from: 50, to: SHORE_ROAD.from, half: 7.5, low: 1.36 };
export const isMouth = (x, z, more = 0) => x > MOUTH.from && x < MOUTH.to && Math.abs(nearestStreet(z)) < MOUTH.half + more;

export function isRoad(x, z) {
  if (x < WALL_X || x > CITY_END) return false;
  if (x >= SHORE_ROAD.from && x <= SHORE_ROAD.to) return true;
  if (x > SHORE_ROAD.to && Math.abs(nearestStreet(z)) <= STREET_HALF) return true;
  return CROSS_STREETS.some(({ from, to }) => x >= from && x <= to);
}

function seaBed(x, z) {
  const base = 0.0215 * x - 2.4 * (1 - Math.exp(x / 55)) + 0.9 * smooth(-150, -330, x);
  const deep = smooth(0, -60, x);
  const bars = 0.11 * noise2(x * 0.021 + 7, z * 0.006 + 3) + 0.06 * noise2(x * 0.06, z * 0.017 + 9);
  const channel = -0.55 * smooth(0.25, 0.7, noise2(x * 0.007 + 31, z * 0.024 + 5)) * smooth(-10, -70, x);
  return base + deep * (bars + channel) + reefAt(x, z) * (0.85 + 0.55 * noise2(x * 0.4, z * 0.4) + 0.2 * noise2(x * 1.1, z * 1.1));
}

const reefAt = (x, z) => smooth(0.22, 0.6, noise2(x * 0.045 + 50, z * 0.038 + 80)) * smooth(-14, -42, x);

export function groundKind(x, z) {
  const land = x > CITY_END ? smooth(0, 6, x - CITY_END) : 0;
  const rise = Math.abs(z) > 300 ? headland(x, z) : -Infinity;
  const crag = 9 * noise2(x * 0.021 + 3, z * 0.021) + 5 * noise2(x * 0.07, z * 0.07 + 8);
  const cape = rise > -3 ? smooth(5, 11, rise + crag) : 0;
  const shoreRock = rise > -14 ? 1 - cape : 0;
  return [Math.max(x < 0 ? reefAt(x, z) : 0, shoreRock), Math.max(land, cape), land + cape > 0 ? scrubAt(x, z) : 0];
}

export const scrubAt = (x, z) => smooth(-0.12, 0.3, noise2(x * 0.011, z * 0.011) * 0.55 + noise2(x * 0.034 + 9, z * 0.034) * 0.5 + noise2(x * 0.09, z * 0.09 + 5) * 0.25);

const beach = (x, z) => 1.45 * smooth(0, 1, x / 52) * 0.75 + 0.0068 * Math.min(x, 52)
  + (0.1 * noise2(x * 0.08 + 3, z * 0.05) + 0.05 * noise2(x * 0.3, z * 0.3 + 40)) * smooth(2, 16, x) * smooth(60, 54, x);

function hill(x, z) {
  const up = x - CITY_END;
  return CITY_TOP + 46 * smooth(0, 260, up) + (up > 40 ? 9 * noise2(x * 0.012, z * 0.012) * smooth(40, 160, up) : 0) + 0.02 * up;
}

function headland(x, z) {
  const side = Math.abs(z) - 420 - 90 * noise2(x * 0.004 + (z > 0 ? 20 : 60), 3);
  const reach = z > 0 ? -560 : -820;
  const inside = smooth(0, 190, side) * smooth(reach, reach + 330, x);
  if (inside <= 0) return -Infinity;
  return -14 + inside * (62 + 26 * noise2(x * 0.007, z * 0.007) + 9 * noise2(x * 0.03, z * 0.03) + 3 * noise2(x * 0.11, z * 0.11));
}

export function groundHeight(x, z) {
  let y;
  if (isMouth(x, z)) y = x < WALL_X ? mix(beach(x, z), MOUTH.low, smooth(MOUTH.from, WALL_X, x)) : mix(MOUTH.low, cityHeight(MOUTH.to) - KERB, (x - WALL_X) / (MOUTH.to - WALL_X));
  else if (x < 0) y = seaBed(x, z);
  else if (x < WALL_X) y = beach(x, z);
  else if (x <= CITY_END) y = cityHeight(x) - (isRoad(x, z) ? KERB : 0);
  else y = hill(x, z);
  if (x < -SEA_LENGTH) y = Math.min(y, -SEA_DEPTH + 0.4 * noise2(x * 0.02, z * 0.02)) + (x + SEA_LENGTH) * 0.02;
  if (Math.abs(z) > 300) y = Math.max(y, headland(x, z));
  return y;
}
