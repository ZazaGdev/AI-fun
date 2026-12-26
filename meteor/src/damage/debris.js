// This file runs once, on the start, before the engine has made its loops fast. So no short lists are made and taken
// apart for every piece: a quaternion is worked out into a row of its own.
import { clamp, randomFrom, smooth } from '../ground/noise.js';
import { PITCH, SPILL } from './rubble.js';
import { SHAPE, SHAPES } from './shapes.js';

const NESTS_PER_M2 = { heap: 0.22, torn: 0.156 };
const ALONE_PER_M2 = { heap: 0.022, torn: 0.014 };
// Heaps of concrete houses are all one grey: without their big floors and walls they read as gravel.
const CONCRETE_ALONE = 2.5;
const BARRED = 0.4;
const LEAST_DEEP = 0.012;
const LEAST_HIGH = 0.06;
// Many small and few large, or lumps of one shape look like equal cubes.
const SKEW = 2.2;
// Boards that stand upright read as a fence and not as a fallen house. In radians against the level.
const BOARD_LIES = 0.48;
const BOARD_LEANS = 0.8;
const BOARD_LEANING = 0.07;

export const LOOKS = { masonry: 0, grain: 1, wood: 2, plaster: 3 };
export const PAINTED = 4;

const RED = [[0.3, 0.12, 0.068], [0.37, 0.165, 0.092], [0.24, 0.1, 0.066], [0.33, 0.19, 0.13]];
const MORTAR = [[0.36, 0.31, 0.24], [0.29, 0.25, 0.2], [0.42, 0.37, 0.29]];
const GREY = [[0.3, 0.29, 0.26], [0.25, 0.24, 0.22], [0.36, 0.33, 0.28]];
const WOOD = [[0.3, 0.2, 0.105], [0.21, 0.135, 0.072], [0.37, 0.27, 0.16], [0.16, 0.115, 0.08]];
const CLAY = [[0.3, 0.095, 0.055], [0.23, 0.078, 0.05], [0.34, 0.14, 0.075]];
const RUSTY = [[0.085, 0.045, 0.03], [0.06, 0.04, 0.032]];
const PALE = [[0.5, 0.46, 0.38], [0.42, 0.39, 0.33], [0.55, 0.52, 0.45]];
// Near white, because the brick picture brings its own colours and these only move them.
const AS_BRICK = [[1, 1, 1], [0.85, 0.82, 0.8], [1.15, 1.08, 1], [0.95, 0.88, 0.8]];

export const PIECE = {
  chunk: { shape: 'lump', size: [[0.27, 0.79], [0.11, 0.5], [0.18, 0.62]], skew: SKEW, colors: AS_BRICK, look: LOOKS.masonry, painted: 0.35 },
  course: { shape: 'brick', size: [[0.4, 0.95], [0.14, 0.3], [0.11, 0.23]], colors: AS_BRICK, look: LOOKS.masonry, lies: 'flat', painted: 0.25 },
  block: { shape: 'lump', size: [[0.26, 0.72], [0.11, 0.48], [0.16, 0.6]], skew: SKEW, colors: GREY, look: LOOKS.grain, painted: 0.25 },
  stone: { shape: 'lump', size: [[0.12, 0.34], [0.052, 0.22], [0.08, 0.29]], skew: SKEW, colors: MORTAR, look: LOOKS.grain },
  grit: { shape: 'wedge', size: [[0.12, 0.36], [0.04, 0.19], [0.07, 0.29]], skew: SKEW, colors: GREY, look: LOOKS.grain },
  shard: { shape: 'wedge', size: [[0.17, 0.53], [0.055, 0.26], [0.1, 0.41]], skew: SKEW, colors: MORTAR, look: LOOKS.grain },
  redShard: { shape: 'wedge', size: [[0.14, 0.41], [0.045, 0.22], [0.08, 0.31]], skew: SKEW, colors: RED, look: LOOKS.grain },
  brick: { shape: 'brick', size: [[0.23, 0.25], [0.07, 0.078], [0.11, 0.12]], colors: RED, look: LOOKS.grain, lies: 'flat' },
  half: { shape: 'brick', size: [[0.1, 0.15], [0.07, 0.078], [0.11, 0.12]], colors: RED, look: LOOKS.grain },
  slab: { shape: 'slab', size: [[0.9, 2.3], [0.2, 0.25], [0.7, 1.6]], colors: AS_BRICK, look: LOOKS.masonry, lies: 'flat', painted: 1 },
  leaf: { shape: 'slab', size: [[0.4, 0.95], [0.11, 0.22], [0.3, 0.75]], colors: AS_BRICK, look: LOOKS.masonry, lies: 'flat', painted: 1 },
  wall: { shape: 'slab', size: [[1.4, 2.8], [0.18, 0.24], [1.1, 1.9]], colors: GREY, look: LOOKS.grain, lies: 'flat', painted: 0.7, reaches: 0.8 },
  deck: { shape: 'slab', size: [[1.4, 3], [0.17, 0.22], [1, 2.1]], colors: GREY, look: LOOKS.grain, lies: 'flat', painted: 0.2, reaches: 0.8 },
  panel: { shape: 'slab', size: [[0.5, 1.4], [0.18, 0.24], [0.4, 1]], colors: GREY, look: LOOKS.grain, lies: 'flat', painted: 0.6 },
  plate: { shape: 'slab', size: [[0.3, 0.85], [0.022, 0.045], [0.25, 0.65]], colors: PALE, look: LOOKS.plaster, lies: 'flat', painted: 0.5 },
  tile: { shape: 'tile', size: [[0.24, 0.4], [0.018, 0.028], [0.16, 0.27]], colors: CLAY, look: LOOKS.grain, lies: 'flat' },
  board: { shape: 'board', size: [[0.7, 2.3], [0.025, 0.04], [0.11, 0.2]], colors: WOOD, look: LOOKS.wood, lies: 'out', painted: 0.2 },
  beam: { shape: 'board', size: [[1.3, 3.3], [0.09, 0.16], [0.07, 0.13]], colors: WOOD, look: LOOKS.wood, lies: 'out' },
  lath: { shape: 'board', size: [[0.35, 1.1], [0.014, 0.024], [0.028, 0.055]], colors: WOOD, look: LOOKS.wood, lies: 'out' },
  bar: { shape: 'board', size: [[0.6, 1.5], [0.018, 0.024], [0.018, 0.024]], colors: RUSTY, look: LOOKS.grain, lies: 'out' },
  girder: { shape: 'board', size: [[1.3, 3], [0.2, 0.3], [0.2, 0.3]], colors: GREY, look: LOOKS.grain, lies: 'out' },
};
for (const name of Object.keys(PIECE)) PIECE[name].name = name;

// The total first, so that a choice by weight does not add the list up again every time.
const byWeight = (entries) => ({ entries, total: entries.reduce((sum, [, w]) => sum + w, 0) });
const nest = (share, count, lead, members) => ({ share, count, lead, members: byWeight(Object.entries(members)) });
const NESTS = {
  brick: [
    nest(0.2, [5, 11], ['leaf', 'slab', 'leaf'], { chunk: 4, course: 2, brick: 3, redShard: 2 }),
    nest(0.2, [5, 12], ['course'], { course: 2, brick: 4, half: 2, stone: 2 }),
    nest(0.2, [4, 10], null, { brick: 3, half: 3, stone: 2, redShard: 2 }),
    nest(0.16, [3, 9], ['chunk'], { chunk: 4, shard: 3, stone: 3, redShard: 1 }),
    nest(0.09, [4, 10], null, { tile: 8, lath: 2 }),
    nest(0.07, [3, 8], ['board', 'beam'], { board: 3, lath: 5, beam: 1 }),
    nest(0.08, [3, 8], null, { plate: 4, shard: 3, stone: 3 }),
  ],
  concrete: [
    nest(0.16, [4, 9], ['deck', 'panel'], { block: 4, shard: 2, bar: 3, grit: 1 }),
    nest(0.32, [4, 11], ['block'], { block: 4, grit: 3, shard: 2, stone: 2, bar: 1 }),
    nest(0.2, [4, 11], null, { brick: 4, half: 3, course: 2, stone: 2 }),
    nest(0.14, [3, 8], ['panel'], { panel: 1, block: 3, grit: 3 }),
    nest(0.07, [3, 6], null, { board: 3, lath: 4, bar: 2 }),
    nest(0.11, [3, 8], null, { plate: 3, grit: 3, shard: 2 }),
  ],
  timber: [
    nest(0.27, [5, 12], ['board', 'beam'], { board: 5, lath: 4, beam: 1 }),
    nest(0.08, [3, 6], ['beam'], { beam: 3, lath: 4, board: 1 }),
    nest(0.23, [4, 11], null, { tile: 7, lath: 2, shard: 1 }),
    nest(0.17, [4, 12], ['course'], { brick: 4, half: 3, course: 1, stone: 2 }),
    nest(0.19, [3, 8], null, { plate: 4, shard: 3, lath: 3 }),
    nest(0.06, [3, 7], ['leaf'], { board: 3, shard: 3, lath: 2 }),
  ],
};
const TABLES = Object.fromEntries(Object.entries(NESTS).map(([material, list]) => [material, byWeight(list.map((entry) => [entry, entry.share]))]));
const BIG = {
  brick: byWeight(Object.entries({ slab: 4, leaf: 3, beam: 2, course: 3 })),
  concrete: byWeight(Object.entries({ deck: 4, wall: 4, girder: 1 })),
  timber: byWeight(Object.entries({ beam: 5, slab: 1, leaf: 1, board: 3 })),
};

export const materialFor = (b) => (b.family === 'timber' || b.family === 'kiosk' ? 'timber' : b.family === 'block' ? 'concrete' : 'brick');
export const coreColor = (b) => ({ brick: RED, concrete: GREY, timber: WOOD })[materialFor(b)][0];

const CORNERS_OF = SHAPES.map(({ points }) => Float64Array.from(points.flat()));
const [TURN, STEP, FROM] = [new Float64Array(4), new Float64Array(4), new Float64Array(4)];
const POINTS = new Float64Array(36);
const GAPS = new Float64Array(12);
const SEGMENT = new Float64Array(6);

function about(out, x, y, z, angle) {
  const s = Math.sin(angle / 2) / (Math.sqrt(x * x + y * y + z * z) || 1);
  out[0] = x * s;
  out[1] = y * s;
  out[2] = z * s;
  out[3] = Math.cos(angle / 2);
}

// out may be a or b, because both are read whole before it is written.
function times(out, a, b) {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3];
  const bx = b[0], by = b[1], bz = b[2], bw = b[3];
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
}

// The long side of a board is its own x, as shapes.js makes it. A turn that stays too steep cannot come from smaller
// random numbers, because the slope and the lean on the middle of the nest add to them.
function lowered(turn, most) {
  const qx = turn[0], qy = turn[1], qz = turn[2], qw = turn[3];
  const x = 1 - 2 * (qy * qy + qz * qz), y = 2 * (qx * qy + qw * qz), z = 2 * (qx * qz - qw * qy);
  const pitch = Math.asin(clamp(y, -1, 1));
  if (Math.abs(pitch) <= most) return;
  const level = Math.sqrt(x * x + z * z) > 1e-6;
  about(STEP, level ? -z : 0, 0, level ? x : 1, Math.sign(pitch) * most - pitch);
  times(turn, STEP, turn);
}

// Weighted, because rubble gathers on crests and at the foot of walls and thins out at the edge.
function spotsOf(rubble, index, random) {
  const b = rubble.houses[index];
  const { x0, z0, nx, nz, high, owner } = rubble;
  const stands = (x, z) => b.fate.standsTo(clamp(x, b.x0 + 0.1, b.x1 - 0.1), clamp(z, b.z0 + 0.1, b.z1 - 0.1));
  const i0 = Math.max(1, Math.floor((b.x0 - SPILL - x0) / PITCH)), i1 = Math.min(nx - 2, Math.ceil((b.x1 + SPILL - x0) / PITCH));
  const j0 = Math.max(1, Math.floor((b.z0 - SPILL - z0) / PITCH)), j1 = Math.min(nz - 2, Math.ceil((b.z1 + SPILL - z0) / PITCH));
  const spots = new Float64Array(3 * Math.max(0, i1 - i0 + 1) * Math.max(0, j1 - j0 + 1));
  let total = 0, area = 0, deep = 0, count = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * nx + i;
    const h = high[k];
    if (owner[k] !== index || h < LEAST_HIGH) continue;
    const x = x0 + i * PITCH, z = z0 + j * PITCH;
    const crest = clamp((h - (high[k - 2] + high[k + 2] + high[k - 2 * nx] + high[k + 2 * nx]) / 4) / 0.14, 0, 1);
    const toWall = Math.min(Math.abs(x - b.x0), Math.abs(x - b.x1), Math.abs(z - b.z0), Math.abs(z - b.z1));
    const foot = toWall < 1.4 && stands(x, z) > 1 ? 1 : 0;
    total += (0.04 + 0.96 * smooth(0.06, 0.7, h)) * (1 + 1.3 * crest + 1.2 * foot);
    area += PITCH * PITCH;
    // The thin edge gets fewer nests, so that there are fewer pieces where they are missed least.
    deep += PITCH * PITCH * (0.3 + 0.7 * smooth(0.06, 0.5, h));
    spots[count * 3] = x;
    spots[count * 3 + 1] = z;
    spots[count * 3 + 2] = total;
    count++;
  }
  const place = { x: 0, z: 0 };
  const pick = () => {
    const at = random() * total;
    let low = 0, up = count - 1;
    while (low < up) {
      const mid = (low + up) >> 1;
      if (spots[mid * 3 + 2] < at) low = mid + 1;
      else up = mid;
    }
    place.x = spots[low * 3] + (random() - 0.5) * PITCH;
    place.z = spots[low * 3 + 1] + (random() - 0.5) * PITCH;
    return place;
  };
  return { pick, area, deep };
}

// Of the neighbours too, because their walls stand in the spill of this house.
export function wallsRound(rubble, b, buildings) {
  const reach = SPILL + 3;
  return buildings.filter((o) => o.x0 < b.x1 + reach && o.x1 > b.x0 - reach && o.z0 < b.z1 + reach && o.z1 > b.z0 - reach).flatMap((o) => [[0, o.x0], [0, o.x1], [1, o.z0], [1, o.z1]].map(([axis, at]) => ({
    axis, at, low: axis ? o.x0 : o.z0, up: axis ? o.x1 : o.z1, inward: at === (axis ? o.z0 : o.x0) ? 0.1 : -0.1,
    ground: o.ground, height: o.height, standsTo: o.fate?.ring === 'heap' || o.fate?.ring === 'torn' ? o.fate.standsTo : null,
  })));
}

export function through(walls, points, length, low) {
  let ax = Infinity, bx = -Infinity, az = Infinity, bz = -Infinity;
  for (let i = 0; i < length; i += 3) {
    const x = points[i], z = points[i + 2];
    if (x < ax) ax = x;
    if (x > bx) bx = x;
    if (z < az) az = z;
    if (z > bz) bz = z;
  }
  for (let w = 0; w < walls.length; w++) {
    const wall = walls[w];
    const axis = wall.axis, at = wall.at;
    if (axis ? !(az < at && bz > at && bx > wall.low && ax < wall.up) : !(ax < at && bx > at && bz > wall.low && az < wall.up)) continue;
    const along = clamp(axis ? (ax + bx) / 2 : (az + bz) / 2, wall.low + 0.1, wall.up - 0.1);
    const stand = !wall.standsTo ? wall.height : axis ? wall.standsTo(along, at + wall.inward) : wall.standsTo(at + wall.inward, along);
    if (stand > 0.6 && low < wall.ground + stand) return true;
  }
  return false;
}

// The slope on one side of a wall only, because the step inside its thickness is no slope that a piece could lie on.
function slopeOf(walls, surface, x, z, dx, dz) {
  // Asked of every wall round only where a wall is near, because that takes long on the start.
  if (!surface.beside(x, z)) return (surface.top(x + dx, z + dz) - surface.top(x - dx, z - dz)) / (2 * (dx + dz));
  SEGMENT[0] = x;
  SEGMENT[2] = z;
  SEGMENT[3] = x - dx;
  SEGMENT[5] = z - dz;
  const back = through(walls, SEGMENT, 6, -Infinity) ? 0 : 1;
  SEGMENT[3] = x + dx;
  SEGMENT[5] = z + dz;
  const on = through(walls, SEGMENT, 6, -Infinity) ? 0 : 1;
  if (!back && !on) return 0;
  return (surface.top(x + on * dx, z + on * dz) - surface.top(x - back * dx, z - back * dz)) / ((back + on) * (dx + dz));
}

export function lumpsOf(rubble, index, surface, paint, buildings = rubble.houses) {
  const b = rubble.houses[index];
  const material = materialFor(b);
  const random = randomFrom(b.id * 613 + 29);
  const { pick: spot, area, deep } = spotsOf(rubble, index, random);
  if (!area) return [];
  const walls = wallsRound(rubble, b, buildings);
  const out = [];
  const between = (range) => range[0] + (range[1] - range[0]) * random();
  const one = (list) => list[Math.floor(random() * list.length)];
  const weighted = ({ entries, total }) => {
    let roll = random() * total;
    for (let i = 0; i < entries.length; i++) if ((roll -= entries[i][1]) <= 0) return entries[i][0];
    return entries[entries.length - 1][0];
  };

  function settle(kind, x, z, turn, size, color, lumpPaint) {
    const shape = SHAPE[kind.shape];
    const row = shape.from + Math.floor(random() * shape.count);
    const corners = CORNERS_OF[row];
    const length = corners.length;
    const qx = turn[0], qy = turn[1], qz = turn[2], qw = turn[3];
    let low = 0, lowY = Infinity, top = -Infinity, most = -Infinity;
    for (let i = 0; i < length; i += 3) {
      const a = corners[i] * size[0], c = corners[i + 1] * size[1], d = corners[i + 2] * size[2];
      const tx = qy * d - qz * c + qw * a, ty = qz * a - qx * d + qw * c, tz = qx * c - qy * a + qw * d;
      const px = x + a + 2 * (qy * tz - qz * ty);
      const py = c + 2 * (qz * tx - qx * tz);
      const pz = z + d + 2 * (qx * ty - qy * tx);
      POINTS[i] = px;
      POINTS[i + 1] = py;
      POINTS[i + 2] = pz;
      const gap = py - surface.top(px, pz);
      GAPS[i / 3] = gap;
      if (py < lowY) {
        low = i / 3;
        lowY = py;
      }
      if (py > top) top = py;
      if (gap > most) most = gap;
    }
    let least = Infinity;
    for (let i = 0; i < length / 3; i++) if (GAPS[i] < least) least = GAPS[i];
    const room = most - GAPS[low];
    // Turned against the slope, no height would do both.
    if (room < 0.02) return false;
    const extent = top - lowY;
    const margin = Math.min(0.03, room * 0.3);
    let y = -least - Math.max(LEAST_DEEP, extent * (kind.lies === 'out' ? 0.1 + random() * 0.25 : 0.18 + random() * 0.3));
    // A flat piece that only touched with one corner would hang over the slope.
    if (kind.lies === 'flat') y = Math.min(y, surface.top(x, z) + extent * 0.12);
    y = Math.max(Math.min(y, -GAPS[low] - margin), -most + margin);
    // A wide slab on a steep flank would stick out into the air with its far end.
    if (kind.reaches) y = Math.min(y, Math.max(kind.reaches, margin) - most);
    if (through(walls, POINTS, length, y + lowY)) return false;
    const big = Math.max(size[0], size[1], size[2]) > 0.5;
    const painted = lumpPaint && kind.painted && random() < kind.painted;
    out.push({ kind: kind.name, house: b.id, shape: kind.shape, row, size, turn: [qx, qy, qz, qw], at: [x, y, z], top: y + top, color, paint: painted ? paint : null, look: kind.look + (painted ? PAINTED : 0), big });
    return true;
  }

  function turnOf(kind, x, z, toward, yaw) {
    if (!kind.lies) {
      about(FROM, 0, 1, 0, yaw);
      about(STEP, random() - 0.5, random() - 0.5, random() - 0.5, random() * Math.PI);
      times(TURN, FROM, STEP);
      return TURN;
    }
    const flat = kind.lies === 'flat';
    if (flat) {
      about(FROM, 0, 1, 0, yaw);
      about(STEP, random() - 0.5, 0, random() - 0.5, random() - 0.5);
      times(TURN, FROM, STEP);
    } else {
      // Boards that fell lie across each other, so they take little of the direction of their nest.
      about(FROM, 0, 0, 1, (random() - 0.5) * random() * 0.5);
      about(STEP, 1, 0, 0, random() - 0.5);
      times(TURN, FROM, STEP);
      about(FROM, 0, 1, 0, yaw + (random() - 0.5) * Math.PI);
      times(TURN, FROM, TURN);
    }
    const e = 0.45;
    const sx = slopeOf(walls, surface, x, z, e, 0);
    const sz = slopeOf(walls, surface, x, z, 0, e);
    // About the level line across the slope, which leans the upright the way the ground falls.
    about(STEP, -sz, 0, sx, Math.atan(Math.sqrt(sx * sx + sz * sz)));
    times(TURN, STEP, TURN);
    if (toward) {
      about(STEP, toward.z - z, 0, x - toward.x, -random() * (flat ? 0.5 : 0.2));
      times(TURN, STEP, TURN);
    }
    if (!flat) lowered(TURN, random() < BOARD_LEANING ? BOARD_LEANS : BOARD_LIES);
    return TURN;
  }

  const side = (kind, k) => {
    const range = kind.size[k];
    const at = random();
    return range[0] + (range[1] - range[0]) * (kind.skew ? at ** kind.skew : at);
  };

  function lay(name, x, z, toward, yaw, shade, grow) {
    const kind = PIECE[name];
    const size = [side(kind, 0) * grow, side(kind, 1) * grow, side(kind, 2) * grow];
    const base = kind.colors === AS_BRICK ? shade : one(kind.colors);
    const color = [base[0] * (0.82 + random() * 0.36), base[1] * (0.82 + random() * 0.36), base[2] * (0.82 + random() * 0.36)];
    return settle(kind, x, z, turnOf(kind, x, z, toward, yaw), size, color, paint);
  }

  const table = TABLES[material];
  const nests = Math.round(deep * NESTS_PER_M2[b.fate.ring]);
  const middle = { x: 0, z: 0 };
  for (let n = 0; n < nests; n++) {
    const kindOf = weighted(table);
    const found = spot();
    const x = found.x, z = found.z;
    middle.x = x;
    middle.z = z;
    const yaw = random() * Math.PI * 2;
    const shade = one(AS_BRICK);
    const count = Math.round(between(kindOf.count));
    if (kindOf.lead) lay(one(kindOf.lead), x, z, null, yaw, shade, 1);
    for (let m = kindOf.lead ? 1 : 0; m < count; m++) {
      const far = 0.12 + Math.sqrt(random()) * (0.16 + 0.055 * count), way = random() * Math.PI * 2;
      lay(weighted(kindOf.members), x + Math.cos(way) * far, z + Math.sin(way) * far, middle, yaw + (random() - 0.5) * 1.3, shade, 1.12 - far * 0.3);
    }
  }
  const alone = BIG[material];
  const concrete = material === 'concrete';
  for (let n = Math.round(area * ALONE_PER_M2[b.fate.ring] * (concrete ? CONCRETE_ALONE : 1)); n > 0; n--) {
    const found = spot();
    const x = found.x, z = found.z;
    let lean = null;
    if (concrete) {
      const way = random() * Math.PI * 2;
      lean = { x: x + Math.cos(way), z: z + Math.sin(way) };
    }
    if (!lay(weighted(alone), x, z, lean, random() * Math.PI * 2, one(AS_BRICK), 1) || !concrete || random() > BARRED) continue;
    middle.x = x;
    middle.z = z;
    for (let bars = 2 + Math.floor(random() * 3); bars > 0; bars--) {
      const way = random() * Math.PI * 2, far = 0.5 + random() * 0.7;
      lay('bar', x + Math.cos(way) * far, z + Math.sin(way) * far, middle, random() * Math.PI * 2, one(AS_BRICK), 1);
    }
  }
  return out;
}
