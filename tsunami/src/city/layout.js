import { CITY_END, CROSS_STREETS, SHORE_ROAD, STREET_HALF, STREET_STEP, cityHeight, groundHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';

export const FOOTPATH = 2;
export const FLOOR = 3;
export const DETAIL_HALF = 120;
export const DETAIL_END = 190;

const half = (v) => Math.round(v * 2) / 2;

// Lots end on half metres, so that every wall lies on an edge between two cells of the water.
function fillRow(buildings, random, { x0, x1, z0, z1, first, detailed }) {
  let z = z0;
  while (z < z1 - 8) {
    let width = half(9 + random() * 9);
    if (z1 - (z + width) < 9) width = z1 - z;
    const setBack = half(random() * 2);
    const depth = half((x1 - x0) * (0.78 + 0.2 * random()));
    const draw = random();
    let family = 'block';
    if (draw < (first ? 0.25 : 0.42)) family = 'house';
    else if (draw < (first ? 0.45 : 0.62)) family = 'timber';
    const floors = { block: 4 + Math.floor(random() * 5), house: 2 + Math.floor(random() * 2), timber: 1 + Math.floor(random() * 2) }[family];
    const from = first ? x0 + setBack : x1 - setBack - depth;
    buildings.push({
      id: buildings.length, family, floors, detailed, tint: random(), x0: from, x1: from + depth, z0: z, z1: z + width, height: floors * FLOOR + (family === 'block' ? 0.9 : 0.4),
    });
    z += width + half(1.5 + random() * 3);
  }
}

export function createLayout(seed = 11) {
  const random = randomFrom(seed);
  const buildings = [];
  const walls = [SHORE_ROAD.to, ...CROSS_STREETS.flatMap(({ from, to }) => [from, to]), CITY_END + 6];
  for (let row = 0; row < walls.length - 1; row += 2) {
    const x0 = walls[row] + FOOTPATH + 1;
    const x1 = walls[row + 1] - FOOTPATH - 0.5;
    for (let k = -5; k < 5; k++) {
      const z0 = k * STREET_STEP + STREET_HALF + FOOTPATH;
      const z1 = (k + 1) * STREET_STEP - STREET_HALF - FOOTPATH;
      const detailed = x0 < DETAIL_END - 60 && z0 >= -DETAIL_HALF && z1 <= DETAIL_HALF;
      if (x1 - x0 < 30) fillRow(buildings, random, { x0, x1, z0, z1, first: true, detailed });
      else {
        const yard = half(5 + random() * 4);
        const middle = half((x0 + x1) / 2);
        fillRow(buildings, random, { x0, x1: middle - half(yard / 2), z0, z1, first: true, detailed });
        fillRow(buildings, random, { x0: middle + half(yard / 2), x1, z0, z1, first: false, detailed });
      }
    }
  }
  for (const [x, z, long, wide] of [[63, -44, 3, 5], [63.5, 22, 3, 4], [64, 84, 3, 6], [38, -18, 4, 7], [40, 62, 4, 8]]) {
    buildings.push({ id: buildings.length, family: 'kiosk', floors: 1, detailed: true, tint: random(), x0: x, x1: x + long, z0: z, z1: z + wide, height: 2.9 });
  }
  for (const b of buildings) {
    b.hall = b.detailed && b.family !== 'timber' && b.family !== 'kiosk';
    b.weak = b.detailed && !b.hall;
    b.ground = Math.min(...[[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].map(([x, z]) => (x < 60 ? groundHeight(x, z) : cityHeight(x))));
  }
  return buildings;
}

export const inside = (b, x, z) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
