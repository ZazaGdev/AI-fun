import { clamp, randomFrom, smooth } from '../ground/noise.js';
import { PITCH, SPILL } from './rubble.js';
import { SHAPE, SHAPES } from './shapes.js';

const NESTS_PER_M2 = { heap: 0.24, torn: 0.17 };
const ALONE_PER_M2 = { heap: 0.022, torn: 0.014 };
const LEAST_DEEP = 0.012;
const LEAST_HIGH = 0.06;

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

const PIECE = {
  chunk: { shape: 'lump', size: [[0.24, 0.66], [0.15, 0.42], [0.2, 0.52]], colors: AS_BRICK, look: LOOKS.masonry, painted: 0.35 },
  course: { shape: 'brick', size: [[0.4, 0.95], [0.14, 0.3], [0.11, 0.23]], colors: AS_BRICK, look: LOOKS.masonry, lies: 'flat', painted: 0.25 },
  block: { shape: 'lump', size: [[0.22, 0.6], [0.15, 0.4], [0.18, 0.5]], colors: GREY, look: LOOKS.grain, painted: 0.25 },
  stone: { shape: 'lump', size: [[0.1, 0.28], [0.07, 0.18], [0.08, 0.24]], colors: MORTAR, look: LOOKS.grain },
  grit: { shape: 'wedge', size: [[0.1, 0.3], [0.05, 0.16], [0.08, 0.24]], colors: GREY, look: LOOKS.grain },
  shard: { shape: 'wedge', size: [[0.14, 0.44], [0.07, 0.22], [0.1, 0.34]], colors: MORTAR, look: LOOKS.grain },
  redShard: { shape: 'wedge', size: [[0.12, 0.34], [0.06, 0.18], [0.09, 0.26]], colors: RED, look: LOOKS.grain },
  brick: { shape: 'brick', size: [[0.23, 0.25], [0.07, 0.078], [0.11, 0.12]], colors: RED, look: LOOKS.grain, lies: 'flat' },
  half: { shape: 'brick', size: [[0.1, 0.15], [0.07, 0.078], [0.11, 0.12]], colors: RED, look: LOOKS.grain },
  slab: { shape: 'slab', size: [[0.9, 2.3], [0.2, 0.25], [0.7, 1.6]], colors: AS_BRICK, look: LOOKS.masonry, lies: 'flat', painted: 1 },
  leaf: { shape: 'slab', size: [[0.4, 0.95], [0.11, 0.22], [0.3, 0.75]], colors: AS_BRICK, look: LOOKS.masonry, lies: 'flat', painted: 1 },
  deck: { shape: 'slab', size: [[1.4, 3], [0.17, 0.22], [1, 2.1]], colors: GREY, look: LOOKS.grain, lies: 'flat', painted: 0.2 },
  panel: { shape: 'slab', size: [[0.5, 1.4], [0.18, 0.24], [0.4, 1]], colors: GREY, look: LOOKS.grain, lies: 'flat', painted: 0.6 },
  plate: { shape: 'slab', size: [[0.3, 0.85], [0.022, 0.045], [0.25, 0.65]], colors: PALE, look: LOOKS.plaster, lies: 'flat', painted: 0.5 },
  tile: { shape: 'tile', size: [[0.24, 0.4], [0.018, 0.028], [0.16, 0.27]], colors: CLAY, look: LOOKS.grain, lies: 'flat' },
  board: { shape: 'board', size: [[0.7, 2.3], [0.025, 0.04], [0.11, 0.2]], colors: WOOD, look: LOOKS.wood, lies: 'out', painted: 0.2 },
  beam: { shape: 'board', size: [[1.3, 3.3], [0.09, 0.16], [0.07, 0.13]], colors: WOOD, look: LOOKS.wood, lies: 'out' },
  lath: { shape: 'board', size: [[0.35, 1.1], [0.014, 0.024], [0.028, 0.055]], colors: WOOD, look: LOOKS.wood, lies: 'out' },
  bar: { shape: 'board', size: [[0.6, 1.5], [0.018, 0.024], [0.018, 0.024]], colors: RUSTY, look: LOOKS.grain, lies: 'out' },
  girder: { shape: 'board', size: [[1.3, 3], [0.2, 0.3], [0.2, 0.3]], colors: GREY, look: LOOKS.grain, lies: 'out' },
};

const nest = (share, count, lead, members) => ({ share, count, lead, members: Object.entries(members) });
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
    nest(0.38, [5, 12], ['board', 'beam'], { board: 5, lath: 4, beam: 1 }),
    nest(0.12, [3, 6], ['beam'], { beam: 3, lath: 4, board: 1 }),
    nest(0.18, [4, 11], null, { tile: 7, lath: 2, shard: 1 }),
    nest(0.12, [4, 12], ['course'], { brick: 4, half: 3, course: 1, stone: 2 }),
    nest(0.14, [3, 8], null, { plate: 4, shard: 3, lath: 3 }),
    nest(0.06, [3, 7], ['leaf'], { board: 3, shard: 3, lath: 2 }),
  ],
};
const BIG = {
  brick: { slab: 4, leaf: 3, beam: 2, course: 3 },
  concrete: { deck: 4, panel: 3, girder: 2 },
  timber: { beam: 5, slab: 1, leaf: 1, board: 3 },
};

export const materialFor = (b) => (b.family === 'timber' || b.family === 'kiosk' ? 'timber' : b.family === 'block' ? 'concrete' : 'brick');
export const coreColor = (b) => ({ brick: RED, concrete: GREY, timber: WOOD })[materialFor(b)][0];

const times = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz,
];
const about = (x, y, z, angle) => {
  const s = Math.sin(angle / 2) / (Math.hypot(x, y, z) || 1);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
};

// Weighted, because rubble gathers on crests and at the foot of walls and thins out at the edge.
function spotsOf(rubble, index, random) {
  const b = rubble.houses[index];
  const { x0, z0, nx, nz, high, owner } = rubble;
  const spots = [];
  const stands = (x, z) => b.fate.standsTo(clamp(x, b.x0 + 0.1, b.x1 - 0.1), clamp(z, b.z0 + 0.1, b.z1 - 0.1));
  const [i0, i1] = [Math.max(1, Math.floor((b.x0 - SPILL - x0) / PITCH)), Math.min(nx - 2, Math.ceil((b.x1 + SPILL - x0) / PITCH))];
  const [j0, j1] = [Math.max(1, Math.floor((b.z0 - SPILL - z0) / PITCH)), Math.min(nz - 2, Math.ceil((b.z1 + SPILL - z0) / PITCH))];
  let [total, area] = [0, 0];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * nx + i;
    const h = high[k];
    if (owner[k] !== index || h < LEAST_HIGH) continue;
    const [x, z] = [x0 + i * PITCH, z0 + j * PITCH];
    const crest = clamp((h - (high[k - 2] + high[k + 2] + high[k - 2 * nx] + high[k + 2 * nx]) / 4) / 0.14, 0, 1);
    const toWall = Math.min(Math.abs(x - b.x0), Math.abs(x - b.x1), Math.abs(z - b.z0), Math.abs(z - b.z1));
    const foot = toWall < 1.4 && stands(x, z) > 1 ? 1 : 0;
    const weight = (0.15 + 0.85 * smooth(0.06, 0.7, h)) * (1 + 1.3 * crest + 1.2 * foot);
    total += weight;
    area += PITCH * PITCH;
    spots.push(x, z, total);
  }
  const pick = () => {
    const at = random() * total;
    let [low, up] = [0, spots.length / 3 - 1];
    while (low < up) {
      const mid = (low + up) >> 1;
      if (spots[mid * 3 + 2] < at) low = mid + 1;
      else up = mid;
    }
    return [spots[low * 3] + (random() - 0.5) * PITCH, spots[low * 3 + 1] + (random() - 0.5) * PITCH];
  };
  return { pick, area };
}

// Of the neighbours too, because their walls stand in the spill of this house.
function wallsRound(rubble, b, buildings) {
  const reach = SPILL + 3;
  return buildings.filter((o) => o.x0 < b.x1 + reach && o.x1 > b.x0 - reach && o.z0 < b.z1 + reach && o.z1 > b.z0 - reach).flatMap((o) => [[0, o.x0], [0, o.x1], [1, o.z0], [1, o.z1]].map(([axis, at]) => ({
    axis, at, low: axis ? o.x0 : o.z0, up: axis ? o.x1 : o.z1, inward: at === (axis ? o.z0 : o.x0) ? 0.1 : -0.1,
    ground: o.ground, height: o.height, standsTo: o.fate?.ring === 'heap' || o.fate?.ring === 'torn' ? o.fate.standsTo : null,
  })));
}

function through(walls, points, length, low) {
  let [ax, bx, az, bz] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < length; i += 3) {
    [ax, bx] = [Math.min(ax, points[i]), Math.max(bx, points[i])];
    [az, bz] = [Math.min(az, points[i + 2]), Math.max(bz, points[i + 2])];
  }
  for (const wall of walls) {
    const { axis, at } = wall;
    if (axis ? !(az < at && bz > at && bx > wall.low && ax < wall.up) : !(ax < at && bx > at && bz > wall.low && az < wall.up)) continue;
    const along = clamp(axis ? (ax + bx) / 2 : (az + bz) / 2, wall.low + 0.1, wall.up - 0.1);
    const stand = !wall.standsTo ? wall.height : axis ? wall.standsTo(along, at + wall.inward) : wall.standsTo(at + wall.inward, along);
    if (stand > 0.6 && low < wall.ground + stand) return true;
  }
  return false;
}

export function lumpsOf(rubble, index, surface, paint, buildings = rubble.houses) {
  const b = rubble.houses[index];
  const material = materialFor(b);
  const random = randomFrom(b.id * 613 + 29);
  const { pick: spot, area } = spotsOf(rubble, index, random);
  if (!area) return [];
  const walls = wallsRound(rubble, b, buildings);
  const out = [];
  const between = ([a, c]) => a + (c - a) * random();
  const one = (list) => list[Math.floor(random() * list.length)];
  const weighted = (entries) => {
    let roll = random() * entries.reduce((sum, [, w]) => sum + w, 0);
    return (entries.find(([, w]) => (roll -= w) <= 0) ?? entries.at(-1))[0];
  };
  const points = new Float64Array(36);
  const gaps = new Float64Array(12);

  function settle(kind, x, z, turn, size, color, lumpPaint) {
    const shape = SHAPE[kind.shape];
    const row = shape.from + Math.floor(random() * shape.count);
    const corners = SHAPES[row].points;
    const [qx, qy, qz, qw] = turn;
    let [low, lowY, top, most] = [0, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < corners.length; i++) {
      const [a, c, d] = [corners[i][0] * size[0], corners[i][1] * size[1], corners[i][2] * size[2]];
      const [tx, ty, tz] = [qy * d - qz * c + qw * a, qz * a - qx * d + qw * c, qx * c - qy * a + qw * d];
      const px = x + a + 2 * (qy * tz - qz * ty);
      const py = c + 2 * (qz * tx - qx * tz);
      const pz = z + d + 2 * (qx * ty - qy * tx);
      points[i * 3] = px;
      points[i * 3 + 1] = py;
      points[i * 3 + 2] = pz;
      const gap = py - surface.top(px, pz);
      gaps[i] = gap;
      if (py < lowY) [low, lowY] = [i, py];
      top = Math.max(top, py);
      most = Math.max(most, gap);
    }
    let least = Infinity;
    for (let i = 0; i < corners.length; i++) least = Math.min(least, gaps[i]);
    const room = most - gaps[low];
    // Turned against the slope, no height would do both.
    if (room < 0.02) return false;
    const extent = top - lowY;
    const margin = Math.min(0.03, room * 0.3);
    let y = -least - Math.max(LEAST_DEEP, extent * (kind.lies === 'out' ? 0.1 + random() * 0.25 : 0.18 + random() * 0.3));
    // A flat piece that only touched with one corner would hang over the slope.
    if (kind.lies === 'flat') y = Math.min(y, surface.top(x, z) + extent * 0.12);
    y = Math.max(Math.min(y, -gaps[low] - margin), -most + margin);
    if (through(walls, points, corners.length * 3, y + lowY)) return false;
    const big = Math.max(...size) > 0.5;
    const painted = lumpPaint && kind.painted && random() < kind.painted;
    out.push({ house: b.id, shape: kind.shape, row, size, turn, at: [x, y, z], top: y + top, color, paint: painted ? paint : null, look: kind.look + (painted ? PAINTED : 0), big });
    return true;
  }

  function turnOf(kind, x, z, toward, yaw) {
    const e = 0.45;
    const sx = (surface.top(x + e, z) - surface.top(x - e, z)) / (2 * e);
    const sz = (surface.top(x, z + e) - surface.top(x, z - e)) / (2 * e);
    // About the level line across the slope, which leans the upright the way the ground falls.
    const lean = about(-sz, 0, sx, Math.atan(Math.hypot(sx, sz)));
    const spin = about(0, 1, 0, yaw);
    if (!kind.lies) return times(spin, about(random() - 0.5, random() - 0.5, random() - 0.5, random() * Math.PI));
    const jolt = about(random() - 0.5, 0, random() - 0.5, (random() - 0.5) * (kind.lies === 'flat' ? 1 : 0.5));
    let turn = times(spin, jolt);
    if (kind.lies === 'out') turn = times(spin, times(about(0, 0, 1, (random() - 0.35) * random() * 1.5), about(1, 0, 0, (random() - 0.5) * 1.6)));
    turn = times(lean, turn);
    if (toward) {
      const [dx, dz] = [toward[0] - x, toward[1] - z];
      turn = times(about(dz, 0, -dx, -random() * 0.5), turn);
    }
    return turn;
  }

  function lay(kind, x, z, toward, yaw, shade, grow) {
    const size = kind.size.map(between);
    if (grow !== 1) for (let k = 0; k < 3; k++) size[k] *= grow;
    const color = (kind.colors === AS_BRICK ? shade.brick : one(kind.colors)).map((v) => v * (0.82 + random() * 0.36));
    return settle(kind, x, z, turnOf(kind, x, z, toward, yaw), size, color, paint);
  }

  const table = NESTS[material].map((entry) => [entry, entry.share]);
  const nests = Math.round(area * NESTS_PER_M2[b.fate.ring]);
  for (let n = 0; n < nests; n++) {
    const kindOf = weighted(table);
    const [x, z] = spot();
    const yaw = random() * Math.PI * 2;
    const shade = { brick: one(AS_BRICK) };
    const count = Math.round(between(kindOf.count));
    if (kindOf.lead) lay(PIECE[one(kindOf.lead)], x, z, null, yaw, shade, 1);
    for (let m = kindOf.lead ? 1 : 0; m < count; m++) {
      const [far, way] = [0.12 + Math.sqrt(random()) * (0.16 + 0.055 * count), random() * Math.PI * 2];
      const [px, pz] = [x + Math.cos(way) * far, z + Math.sin(way) * far];
      lay(PIECE[weighted(kindOf.members)], px, pz, [x, z], yaw + (random() - 0.5) * 1.3, shade, 1.12 - far * 0.3);
    }
  }
  const alone = Object.entries(BIG[material]);
  for (let n = Math.round(area * ALONE_PER_M2[b.fate.ring]); n > 0; n--) {
    const [x, z] = spot();
    lay(PIECE[weighted(alone)], x, z, null, random() * Math.PI * 2, { brick: one(AS_BRICK) }, 1);
  }
  return out;
}
