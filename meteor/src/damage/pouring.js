// Worked out after the paths of falling.js, because both follow where and when the parts of the houses land.
// The card works out the same formulas in materials/rubble.js, so a change to lumpAt or grownAt has to be made there
// too. Runs while loading, for some forty thousand lumps, so no short lists are made and taken apart for each.
import { GRAVITY } from '../blast/jets.js';
import { SETTLE, STRIDE } from '../city/pieces.js';
import { clamp, noise2, randomFrom, smooth } from '../ground/noise.js';
import { through, wallsRound } from './debris.js';
import { airTime, placeOf } from './falling.js';
import { PITCH } from './rubble.js';

export const LUMP_STRIDE = 28;

// Parts lighter than this do not make a heap where they come down.
const HEAVY = 40;
const CELL = 1.2;
// The skin is begun this long before the first heavy part is down, or the parts that are first would lie in the air.
// Inside the house it can be begun sooner, because its own walls and roof still hide it there.
const LEAD = { inside: 0.55, outside: 0.2 };
// Not while the walls still stand whole, or a heap comes up out of the street before anything has fallen on it.
const EARLIEST = { inside: 0.08, outside: 0.28 };
// Also where nothing lands near, or the thin edge of a heap would still be growing long after the house is down.
const LATEST = 1;
const SPAN = 0.7;

const SOURCES = new Set(['shard', 'roof', 'lid']);
const BUCKET = 3;
// Upward, in m/s. A lump that would have to go higher than this to wait for the skin leaves its part later instead.
const LOFT = 4.5;
const LEAST_DROP = 0.6;
const SHED_REACH = 3;
const SLAB = 0.8;
// Seconds in which a lump reaches its size, or in slow motion each is seen to pop up beside the part it breaks from.
export const BREAKS_OFF = 0.12;

export const grownAt = (start, span, since) => smooth(start, start + span, since);

const wayOf = (drag, t) => (1 - Math.exp(-drag * t)) / drag;

/** Where lump `n` is as [x, y, z, qx, qy, qz, qw], the turn on top of how it lies at rest; null before it lets go. */
export function lumpAt(data, n, since, out = new Array(7)) {
  const k = n * LUMP_STRIDE;
  const drag = data[k + 15], hop = data[k + 19], go = data[k + 23], land = data[k + 27];
  if (since < go) return null;
  const vx = data[k + 20], vy = data[k + 21], vz = data[k + 22];
  const long = Math.max(land - go, 1e-3);
  const tau = clamp(since - go, 0, long);
  const r = clamp((since - land) / SETTLE, 0, 1);
  const short = wayOf(drag, tau) - wayOf(drag, long);
  const skid = (Math.exp(-drag * long) * SETTLE / 3) * (1 - r) ** 3;
  const fall = GRAVITY / drag;
  out[0] = data[k] + vx * (short - skid);
  out[1] = data[k + 1] + (vy + fall) * short - fall * (tau - long) + hop * 4 * r * (1 - r);
  out[2] = data[k + 2] + vz * (short - skid);
  const tx = data[k + 24], ty = data[k + 25], tz = data[k + 26];
  const total = Math.sqrt(tx * tx + ty * ty + tz * tz);
  const u = tau / long;
  const angle = total * (1 - 0.85 * u * (0.35 + 0.65 * u)) * (1 - smooth(0, 1, r));
  const share = total > 1e-6 ? Math.sin(angle / 2) / total : 0;
  out[3] = tx * share;
  out[4] = ty * share;
  out[5] = tz * share;
  out[6] = total > 1e-6 ? Math.cos(angle / 2) : 1;
  return out;
}

const PART = new Array(7);

function landings(rubble, list, paths) {
  const { x0, z0, nx, nz } = rubble;
  const wide = Math.ceil((nx * PITCH) / CELL) + 1, deep = Math.ceil((nz * PITCH) / CELL) + 1;
  const own = new Float32Array(wide * deep).fill(Infinity);
  for (let n = 0; n < list.length; n++) {
    const piece = list[n];
    const k = piece.id * STRIDE;
    if (!paths[k + 15] || piece.mass < HEAVY) continue;
    placeOf(paths, piece.id, piece.at, paths[k + 7], PART);
    const i = Math.floor((PART[0] - x0) / CELL), j = Math.floor((PART[2] - z0) / CELL);
    if (i < 0 || j < 0 || i >= wide || j >= deep) continue;
    own[j * wide + i] = Math.min(own[j * wide + i], paths[k + 7]);
  }
  const near = new Float32Array(wide * deep).fill(Infinity);
  for (let j = 1; j < deep - 1; j++) for (let i = 1; i < wide - 1; i++) {
    let least = Infinity;
    for (let c = -wide; c <= wide; c += wide) for (let a = -1; a <= 1; a++) least = Math.min(least, own[j * wide + i + c + a]);
    near[j * wide + i] = least;
  }
  return (x, z, none) => {
    const u = clamp((x - x0) / CELL - 0.5, 0, wide - 1.001), v = clamp((z - z0) / CELL - 0.5, 0, deep - 1.001);
    const i = u | 0, j = v | 0, s = u - i, t = v - j;
    const k = j * wide + i;
    const a = Math.min(near[k], none), b = Math.min(near[k + 1], none), c = Math.min(near[k + wide], none), d = Math.min(near[k + wide + 1], none);
    return (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t;
  };
}

/** When the skin begins to grow at each node of the rubble and for how long, in seconds after the hit. */
export function skinTimes(rubble, list, paths) {
  const { x0, z0, nx, nz, high, owner, houses } = rubble;
  const first = landings(rubble, list, paths);
  // Nowhere a span of nothing, because the card divides by it where no rubble lies too.
  const start = new Float32Array(nx * nz), span = new Float32Array(nx * nz).fill(SPAN);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (!(high[k] > 0) || owner[k] < 0) continue;
    const x = x0 + i * PITCH, z = z0 + j * PITCH;
    const b = houses[owner[k]];
    const front = b.fate.arrival;
    const where = x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 ? 'inside' : 'outside';
    const down = first(x, z, front + LATEST + LEAD[where]);
    // Uneven by place, or the heap grows as one sheet.
    start[k] = clamp(down - LEAD[where], front + EARLIEST[where], front + LATEST) + 0.14 * (1 + noise2(x / 1.3, z / 1.3, 73));
    span[k] = SPAN + 0.1 * noise2(x / 2.3, z / 2.3, 74);
  }
  return { start, span };
}

// Of the nodes round a place too, because the skin there is drawn between them.
function doneAt(rubble, { start, span }, x, z) {
  const { x0, z0, nx, nz } = rubble;
  const i = Math.floor((x - x0) / PITCH), j = Math.floor((z - z0) / PITCH);
  let done = 0;
  for (let q = Math.max(0, j - 1); q <= Math.min(nz - 1, j + 2); q++) {
    for (let p = Math.max(0, i - 1); p <= Math.min(nx - 1, i + 2); p++) done = Math.max(done, start[q * nx + p] + span[q * nx + p]);
  }
  return done;
}

function sourcesOf(rubble, list, paths) {
  const made = new Map(rubble.houses.map((b) => {
    const wide = Math.ceil((b.x1 - b.x0) / BUCKET), deep = Math.ceil((b.z1 - b.z0) / BUCKET);
    return [b.id, { b, wide, deep, cells: Array.from({ length: wide * deep }, () => []), walls: null }];
  }));
  for (const piece of list) {
    const house = made.get(piece.building);
    if (!house || !paths[piece.id * STRIDE + 15] || !SOURCES.has(piece.kind)) continue;
    const { at, box } = piece;
    const i = clamp(Math.floor((at[0] + (box[0] + box[3]) / 2 - house.b.x0) / BUCKET), 0, house.wide - 1);
    const j = clamp(Math.floor((at[2] + (box[2] + box[5]) / 2 - house.b.z0) / BUCKET), 0, house.deep - 1);
    house.cells[j * house.wide + i].push(piece);
  }
  return made;
}

const NEAR = [];
function near({ b, wide, deep, cells }, x, z) {
  const i = clamp(Math.floor((x - b.x0) / BUCKET), 0, wide - 1), j = clamp(Math.floor((z - b.z0) / BUCKET), 0, deep - 1);
  NEAR.length = 0;
  for (let ring = 0; !NEAR.length && ring < Math.max(wide, deep); ring++) {
    for (let q = Math.max(0, j - ring); q <= Math.min(deep - 1, j + ring); q++) {
      for (let p = Math.max(0, i - ring); p <= Math.min(wide - 1, i + ring); p++) if (cells[q * wide + p].length) NEAR.push(cells[q * wide + p]);
    }
  }
  return NEAR;
}

const FLIGHT = new Float64Array(24);
const SEGMENT = new Float64Array(6);
const PLACE = new Array(7);

function throughWall(walls, data, n) {
  const k = n * LUMP_STRIDE;
  const go = data[k + 23], land = data[k + 27];
  let low = Infinity;
  for (let s = 0; s < 8; s++) {
    lumpAt(data, n, s < 7 ? go + ((land - go) * s) / 6 : land + SETTLE, PLACE);
    FLIGHT[s * 3] = PLACE[0];
    FLIGHT[s * 3 + 1] = PLACE[1];
    FLIGHT[s * 3 + 2] = PLACE[2];
    low = Math.min(low, PLACE[1]);
  }
  if (!through(walls, FLIGHT, 24, low)) return false;
  for (let s = 0; s < 7; s++) {
    for (let c = 0; c < 6; c++) SEGMENT[c] = FLIGHT[s * 3 + c];
    if (through(walls, SEGMENT, 6, Math.min(SEGMENT[1], SEGMENT[4]))) return true;
  }
  return false;
}

function aim(data, k, sx, sy, sz, go, long) {
  const drag = data[k + 15];
  const whole = wayOf(drag, long), fall = GRAVITY / drag;
  const way = whole + (Math.exp(-drag * long) * SETTLE) / 3;
  data[k + 20] = (data[k] - sx) / way;
  data[k + 21] = (data[k + 1] - sy + fall * long) / whole - fall;
  data[k + 22] = (data[k + 2] - sz) / way;
  data[k + 23] = go;
  data[k + 27] = go + long;
}

function pour(data, n, house, rubble, paths, done, random) {
  const k = n * LUMP_STRIDE;
  const { b } = house;
  const rx = data[k], ry = data[k + 1], rz = data[k + 2];
  const long = Math.max(data[k + 8], data[k + 9], data[k + 10]);
  const [ax, az] = b.fate.away;
  data[k + 15] = clamp(0.14 / Math.sqrt(Math.max(long, 0.1)), 0.05, 0.4);
  data[k + 19] = long > 0.6 ? 0.04 + 0.12 * random() : 0.02 + 0.06 * random();
  const tx = random() - 0.5, ty = random() - 0.5, tz = random() - 0.5;
  const turn = ((long > 0.8 ? 0.6 + 1.4 * random() : 2 + 4 * random()) * (random() < 0.5 ? -1 : 1)) / (Math.hypot(tx, ty, tz) || 1);
  data[k + 24] = tx * turn;
  data[k + 25] = ty * turn;
  data[k + 26] = tz * turn;

  // Against the blast from where it comes to lie, so that it flies the way everything does.
  const back = 1 + 6 * random();
  const found = near(house, clamp(rx - ax * back, b.x0, b.x1), clamp(rz - az * back, b.z0, b.z1));
  let piece = null, least = Infinity;
  for (let tries = 0; tries < 8; tries++) {
    const cell = found[Math.floor(random() * found.length)];
    const one = cell[Math.floor(random() * cell.length)];
    const high = one.at[1] + one.box[4];
    const off = (high > ry + LEAST_DROP ? 0 : 9 + ry - high) + Math.max(0, done - 1.3 - paths[one.id * STRIDE + 3]);
    if (off < least) [piece, least] = [one, off];
  }
  const { at, box } = piece;
  const hx = at[0] + (box[0] + box[3]) / 2 + (random() - 0.5) * 0.8 * (box[3] - box[0]);
  const hy = at[1] + (box[1] + box[4]) / 2 + (random() - 0.5) * 0.8 * (box[4] - box[1]);
  const hz = at[2] + (box[2] + box[5]) / 2 + (random() - 0.5) * 0.8 * (box[5] - box[2]);
  // Never from under the place where it comes to lie, or it would rise out of the heap.
  const floor = Math.max(ry + LEAST_DROP, b.ground + 0.4);
  // A slab starts wholly inside the house, or it is seen to appear on a roof or a wall that has only cracked so far.
  const inset = long > SLAB ? Math.min(long / 2 + 0.2, (b.x1 - b.x0) / 2, (b.z1 - b.z0) / 2) : 0.1;
  const under = long > SLAB ? b.ground + b.height - long / 2 - 0.9 : Infinity;
  let sx = clamp(hx, b.x0 + inset, b.x1 - inset), sy = Math.max(Math.min(hy, under), floor), sz = clamp(hz, b.z0 + inset, b.z1 - inset);
  const of = piece.id * STRIDE;
  const drag = data[k + 15];
  let go = paths[of + 3] + 0.12 * random();
  let air = airTime(sy - ry, -0.5 + 2.5 * random(), drag);
  if (done - go > air) {
    air = done - go;
    aim(data, k, sx, sy, sz, go, air);
    if (data[k + 21] > LOFT) {
      go = done - airTime(sy - ry, LOFT, drag);
      // Out of the part where it then is, or it would come out of the empty place it left.
      placeOf(paths, piece.id, at, Math.min(go, paths[of + 7]), PART);
      const dx = PART[0] - at[0], dz = PART[2] - at[2];
      // Not all the way of a part that flew far, or the lump would have to shoot back.
      const share = Math.min(1, SHED_REACH / Math.max(SHED_REACH, Math.hypot(dx, dz)));
      sx += dx * share;
      sy = Math.max(sy + PART[1] - at[1], floor);
      sz += dz * share;
      air = done - go;
    }
  }
  aim(data, k, sx, sy, sz, go, air);
  if (!throughWall(house.walls, data, n)) return;

  const inside = rx > b.x0 && rx < b.x1 && rz > b.z0 && rz < b.z1;
  if (!inside) {
    const wx = clamp(rx, b.x0, b.x1), wz = clamp(rz, b.z0, b.z1);
    sx = wx + 0.15 * Math.sign(rx - wx);
    sz = wz + 0.15 * Math.sign(rz - wz);
    sy = Math.max(sy, ry + 0.3);
    go = paths[of + 3] + 0.12 * random();
    aim(data, k, sx, sy, sz, go, Math.max(done - go, airTime(sy - ry, 0, drag)));
    if (!throughWall(house.walls, data, n)) return;
  }
  const drop = 0.4 + 0.6 * random();
  air = airTime(drop, 0, drag);
  aim(data, k, rx, ry + drop, rz, Math.max(paths[of + 3], done - air), air);
}

/**
 * Gives every lump of `blocks` its path: rows 5 and 6 of its data, with the drag and the hop in the free places of rows
 * 3 and 4. `houses` of a block are the ids of the houses its lumps came from.
 */
export function pourLumps(blocks, rubble, list, paths, buildings, times) {
  const sources = sourcesOf(rubble, list, paths);
  for (const house of sources.values()) house.walls = wallsRound(rubble, house.b, buildings);
  const random = randomFrom(4177);
  for (const { data, houses } of blocks) {
    for (let n = 0; n < houses.length; n++) {
      const k = n * LUMP_STRIDE;
      pour(data, n, sources.get(houses[n]), rubble, paths, doneAt(rubble, times, data[k], data[k + 2]), random);
    }
  }
}
