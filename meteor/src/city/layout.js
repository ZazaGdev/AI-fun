import { HIT, LANES, MAIN, SQUARE, STREET_HALF, TOWN, cityHeight, groundHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';

export const FOOTPATH = 2;
export const FLOOR = 3;
export const DETAIL_REACH = 190;
export const ROOF_HOUSE = { x0: 187.5, x1: 200, z0: 12, z1: 26 };
const COLUMNS = [[84, 112.5], [123.5, 176.5], [187.5, 234.5], [245.5, 290.5], [301.5, 330]];
const ALONG_MAIN = 12;

const half = (v) => Math.round(v * 2) / 2;

function rows() {
  const edge = STREET_HALF + FOOTPATH;
  const cuts = [...LANES, MAIN.z].sort((a, b) => a - b);
  const reach = (z) => (z === MAIN.z ? MAIN.half + FOOTPATH : edge);
  const out = [];
  let from = TOWN.z0 + 2;
  for (const street of cuts) {
    out.push({ z0: from, z1: street - reach(street), mainBelow: street === MAIN.z, mainAbove: from === MAIN.z + MAIN.half + FOOTPATH });
    from = street + reach(street);
  }
  out.push({ z0: from, z1: TOWN.z1 - 2, mainBelow: false, mainAbove: false });
  return out;
}

function lotsBeside(column, z0, z1) {
  if (column !== 1) return [{ z0, z1 }];
  const out = [];
  if (z0 < SQUARE.z0 - 3) out.push({ z0, z1: Math.min(z1, SQUARE.z0 - 3), faces: 1 });
  if (z1 > SQUARE.z1 + 3) out.push({ z0: Math.max(z0, SQUARE.z1 + 3), z1, faces: -1 });
  return out;
}

const overlaps = (a, b, room = 0) => a.x0 < b.x1 + room && a.x1 > b.x0 - room && a.z0 < b.z1 + room && a.z1 > b.z0 - room;

export function createLayout(seed = 11) {
  const random = randomFrom(seed);
  const buildings = [];
  const taken = [ROOF_HOUSE];

  const add = (lot, { family, floors, front }) => {
    if (taken.some((one) => overlaps(one, lot, 0.9))) return;
    const detailed = Math.hypot((lot.x0 + lot.x1) / 2 - HIT.x, (lot.z0 + lot.z1) / 2 - HIT.z) < DETAIL_REACH;
    buildings.push({ id: buildings.length, family, floors, detailed, front, tint: random(), ...lot, height: floors * FLOOR + (family === 'block' ? 0.9 : 0.4) });
  };

  const kindOf = (column, near) => {
    const draw = random();
    let family = 'block';
    if (column === 4) family = draw < 0.6 ? 'house' : 'timber';
    else if (draw < 0.34) family = 'house';
    else if (draw < 0.5) family = 'timber';
    const floors = {
      block: (near ? 3 : 4) + Math.floor(random() * (column === 0 ? 2 : 3)),
      house: 2 + Math.floor(random() * 2),
      timber: 1 + Math.floor(random() * 2),
    }[family];
    return { family, floors };
  };

  const alongZ = (column, x0, x1, z0, z1, side) => {
    let z = z0;
    const outer = column === 4 || z0 < -150 || z1 > 150;
    while (z < z1 - 7) {
      let width = half(11 + random() * 10);
      if (z1 - (z + width) < 8) width = z1 - z;
      const setBack = half(random() * 1.5);
      const depth = half(Math.min(x1 - x0, 21) * (0.74 + 0.24 * random()));
      const from = side < 0 ? x0 + setBack : x1 - setBack - depth;
      add({ x0: from, x1: from + depth, z0: z, z1: z + width }, { ...kindOf(column, column === 1 || column === 2), front: side < 0 ? '-x' : '+x' });
      z += width + half((outer ? 6 : 2) + random() * (outer ? 9 : 4.5));
    }
  };

  const alongX = (column, x0, x1, z0, z1, side) => {
    let x = x0;
    while (x < x1 - 7) {
      let width = half(9 + random() * 5);
      if (x1 - (x + width) < 7.5) width = x1 - x;
      const depth = half((z1 - z0) * (0.76 + 0.22 * random()));
      const from = side < 0 ? z0 : z1 - depth;
      add({ x0: x, x1: x + width, z0: from, z1: from + depth }, { ...kindOf(column, true), front: side < 0 ? '-z' : '+z' });
      x += width + half(1 + random() * 3);
    }
  };

  COLUMNS.forEach(([x0, x1], column) => {
    for (const row of rows()) {
      if (column === 4 && (row.z0 < -110 || row.z1 > 115)) continue;
      for (const lot of lotsBeside(column, row.z0, row.z1)) {
        let { z0, z1 } = lot;
        if (lot.faces) {
          alongX(column, x0, x1, z0, z1, lot.faces);
          continue;
        }
        if (row.mainBelow) {
          alongX(column, x0, x1, z1 - ALONG_MAIN, z1, 1);
          z1 -= ALONG_MAIN + 3;
        }
        if (row.mainAbove) {
          alongX(column, x0, x1, z0, z0 + ALONG_MAIN, -1);
          z0 += ALONG_MAIN + 3;
        }
        const outerRow = z1 - z0 < 26 && !row.mainBelow && !row.mainAbove;
        if (x1 - x0 < 34 || outerRow) alongZ(column, x0, x1, z0, z1, column === 0 ? -1 : 1);
        else {
          const yard = half(5 + random() * 4);
          const middle = half((x0 + x1) / 2);
          alongZ(column, x0, middle - half(yard / 2), z0, z1, -1);
          alongZ(column, middle + half(yard / 2), x1, z0, z1, 1);
        }
      }
    }
  });

  taken.length = 0;
  add(ROOF_HOUSE, { family: 'block', floors: 3, front: '-x' });
  buildings.at(-1).flat = true;
  for (const [x, z, long, wide] of [[63, -44, 3, 5], [63.5, 26, 3, 4], [63, 78, 3, 5]]) {
    buildings.push({ id: buildings.length, family: 'kiosk', floors: 1, detailed: true, front: '-x', tint: random(), x0: x, x1: x + long, z0: z, z1: z + wide, height: 2.9 });
  }
  for (const b of buildings) {
    b.hall = b.detailed && b.family !== 'timber' && b.family !== 'kiosk';
    b.weak = false;
    // The level of the front, so that no door on the street is buried or hangs in the air; a plinth takes up the slope behind.
    const at = b.front === '-x' ? b.x0 : b.front === '+x' ? b.x1 : (b.x0 + b.x1) / 2;
    b.ground = b.x0 < 81 ? groundHeight((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) : cityHeight(at);
    b.foot = b.x0 < 81 ? b.ground - 0.4 : cityHeight(b.x0);
  }
  return buildings;
}

export const inside = (b, x, z) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
