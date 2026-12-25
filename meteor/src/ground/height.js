import { noise2, smooth, mix, clamp } from './noise.js';

export const WALL_X = 60;
export const WALL_TOP = 2.5;
export const KERB = 0.15;
export const SHORE_ROAD = { from: 72, to: 81 };
export const STREET_HALF = 3.5;
export const CROSS = [118, 182, 240, 296];
export const LANES = [-168, -112, -58, 62, 118, 172];
export const MAIN = { z: 4, half: 5.5 };
export const SQUARE = { x0: 124, x1: 178, z0: -26, z1: 34 };
export const HIT = { x: 150, z: 4 };
export const TOWN = { x1: 310, z0: -200, z1: 200 };
export const HARBOUR = { z0: 92, z1: 150, bed: -3 };
export const PIER = { x0: -13, x1: WALL_X, z0: 147.75, z1: 152.25, y: 2.3 };
export const PIER_HEAD = { x0: -13, x1: -5.5, z0: 146.5, z1: 153.5 };
export const TERRACE = { x0: 396, x1: 416, z0: 2, z1: 40, y: 41 };
export const ROAD_END = 392;

const HILL_FROM = 300;

const sloped = (x) => mix(WALL_TOP, 14, clamp((x - SHORE_ROAD.to) / (HILL_FROM - SHORE_ROAD.to), 0, 1));

export function cityHeight(x) {
  if (x <= HILL_FROM) return sloped(x);
  return 14 + 58 * smooth(HILL_FROM, HILL_FROM + 220, x);
}

export const inMain = (x, z) => Math.abs(z - MAIN.z) <= MAIN.half && ((x >= SHORE_ROAD.to && x <= SQUARE.x0 - 2.5) || (x >= SQUARE.x1 + 0.5 && x <= ROAD_END));

export function isRoad(x, z) {
  if (x >= SHORE_ROAD.from && x <= SHORE_ROAD.to) return Math.abs(z) <= 215;
  if (inMain(x, z)) return true;
  if (x < SHORE_ROAD.to || x > TOWN.x1 || z < TOWN.z0 || z > TOWN.z1) return false;
  if (CROSS.some((c) => Math.abs(x - c) <= STREET_HALF)) return true;
  return x <= CROSS.at(-1) && LANES.some((c) => Math.abs(z - c) <= STREET_HALF);
}

export const inHarbour = (x, z) => x < WALL_X && z > HARBOUR.z0 && z < HARBOUR.z1;
export const onTerrace = (x, z, more = 0) => x > TERRACE.x0 - more && x < TERRACE.x1 + more && z > TERRACE.z0 - more && z < TERRACE.z1 + more;

function seaBed(x, z) {
  const base = 0.0215 * x - 2.4 * (1 - Math.exp(x / 55));
  const deep = smooth(0, -60, x);
  const bars = 0.11 * noise2(x * 0.021 + 7, z * 0.006 + 3) + 0.06 * noise2(x * 0.06, z * 0.017 + 9);
  return base + deep * bars + reefAt(x, z) * (0.85 + 0.55 * noise2(x * 0.4, z * 0.4) + 0.2 * noise2(x * 1.1, z * 1.1));
}

const reefAt = (x, z) => smooth(0.22, 0.6, noise2(x * 0.045 + 50, z * 0.038 + 80)) * smooth(-14, -42, x);

const beach = (x, z) => 1.45 * smooth(0, 1, x / 52) * 0.75 + 0.0068 * Math.min(x, 52)
  + (0.1 * noise2(x * 0.08 + 3, z * 0.05) + 0.05 * noise2(x * 0.3, z * 0.3 + 40)) * smooth(2, 16, x) * smooth(60, 54, x);

function hill(x, z) {
  const bumps = 5 * noise2(x * 0.014, z * 0.014) * smooth(TERRACE.x1 + 10, TERRACE.x1 + 90, x) + 3 * noise2(x * 0.02 + 5, z * 0.02) * smooth(320, 380, x) * smooth(20, 80, Math.abs(z - 20));
  return cityHeight(x) + bumps + 0.015 * Math.max(0, x - 520);
}

function headland(x, z) {
  const side = Math.abs(z) - 400 - 90 * noise2(x * 0.004 + (z > 0 ? 20 : 60), 3);
  const reach = z > 0 ? -560 : -820;
  const inside = smooth(0, 190, side) * smooth(reach, reach + 330, x);
  if (inside <= 0) return -Infinity;
  return -14 + inside * (62 + 26 * noise2(x * 0.007, z * 0.007) + 9 * noise2(x * 0.03, z * 0.03) + 3 * noise2(x * 0.11, z * 0.11));
}

export function groundHeight(x, z) {
  let y;
  if (inHarbour(x, z)) y = HARBOUR.bed;
  else if (x < 0) y = seaBed(x, z);
  else if (x < WALL_X) y = beach(x, z);
  else if (x <= HILL_FROM) y = cityHeight(x) - (isRoad(x, z) ? KERB : 0);
  else {
    y = hill(x, z);
    const road = smooth(MAIN.half + 7, MAIN.half + 1, Math.abs(z - MAIN.z)) * smooth(ROAD_END + 4, ROAD_END - 4, x);
    y = mix(y, cityHeight(x), road);
    if (onTerrace(x, z)) y = TERRACE.y;
    else if (x <= ROAD_END && isRoad(x, z)) y -= KERB;
  }
  if (x < -350) y = Math.min(y, -9 + 0.4 * noise2(x * 0.02, z * 0.02)) + (x + 350) * 0.02;
  if (Math.abs(z) > 300) y = Math.max(y, headland(x, z));
  return y;
}

const onSlab = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
export const onPier = (x, z) => onSlab(PIER, x, z) || onSlab(PIER_HEAD, x, z);
// Apart from groundHeight, because the ground's mesh and the sea's depth must go on as if no pier stood there.
export const walkHeight = (x, z) => (onPier(x, z) ? PIER.y : groundHeight(x, z));

export const scrubAt = (x, z) => smooth(-0.12, 0.3, noise2(x * 0.011, z * 0.011) * 0.55 + noise2(x * 0.034 + 9, z * 0.034) * 0.5 + noise2(x * 0.09, z * 0.09 + 5) * 0.25);

export function groundKind(x, z) {
  const land = Math.max(x > TOWN.x1 + 4 ? smooth(0, 6, x - TOWN.x1 - 4) : 0, x > WALL_X + 14 ? smooth(TOWN.z1 + 2, TOWN.z1 + 14, Math.abs(z)) : 0);
  const rise = Math.abs(z) > 300 ? headland(x, z) : -Infinity;
  const crag = 9 * noise2(x * 0.021 + 3, z * 0.021) + 5 * noise2(x * 0.07, z * 0.07 + 8);
  const cape = rise > -3 ? smooth(5, 11, rise + crag) : 0;
  const shoreRock = rise > -14 ? 1 - cape : 0;
  const paved = inMain(x, z) || onTerrace(x, z, 0.2) ? 1 : 0;
  return [Math.max(x < 0 ? reefAt(x, z) : 0, shoreRock), Math.max(land, cape) * (1 - paved), land + cape > 0 ? scrubAt(x, z) : 0];
}
