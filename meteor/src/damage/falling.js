// The path of every part of a ruin that falls, as a formula of the time since the hit. The parts are no longer drawn by
// it but by the baked fall; only the small lumps and the skin of the heaps still follow it. Runs while loading, for some
// forty thousand parts, so the numbers of one path are kept in rows made once.
import { sidesOf } from '../city/facade.js';
import { CRACK, SETTLE, STRIDE, TREMBLE } from '../city/pieces.js';
import { GRAVITY } from '../blast/jets.js';
import { clamp, noise2, randomFrom, smooth } from '../ground/noise.js';
import { through, wallsRound } from './debris.js';
import { isRuin } from './rubble.js';

export { CRACK, SETTLE, STRIDE };

// Parts that lie on the walls and not in them: they wait for what carries them.
const CARRIED = new Set(['roof', 'lid', 'tank', 'dish', 'cloth', 'furniture']);
const SLABS = new Set(['roof', 'lid']);

const easing = (u) => u * (0.35 + 0.65 * u);

/** Where a part is and how it is turned, as [x, y, z, qx, qy, qz, qw]. `home` is its place before the hit. */
export function placeOf(paths, id, home, since, out = new Array(7)) {
  const k = id * STRIDE;
  const vx = paths[k], vy = paths[k + 1], vz = paths[k + 2], go = paths[k + 3];
  const tx = paths[k + 4], ty = paths[k + 5], tz = paths[k + 6], land = paths[k + 7];
  const cx = paths[k + 8], cy = paths[k + 9], cz = paths[k + 10], front = paths[k + 11];
  const drag = paths[k + 12], hop = paths[k + 13], left = paths[k + 14];
  let x = home[0], y = home[1], z = home[2], angle = 0;
  const total = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (paths[k + 15] && since > front) {
    const cracked = Math.sqrt(cx * cx + cy * cy + cz * cz) * 0.7;
    const opened = smooth(0, Math.min(CRACK, Math.max(1e-3, go - front)), since - front);
    const shake = since < go ? 1 + 0.5 * Math.sin(since * TREMBLE + id) * Math.sin(Math.PI * clamp((since - front) / Math.max(1e-3, go - front), 0, 1)) : 1;
    x += cx * opened * shake;
    y += cy * opened * shake;
    z += cz * opened * shake;
    angle = cracked * opened;
    if (since > go) {
      const tau = Math.min(since, land) - go;
      const way = (1 - Math.exp(-drag * tau)) / drag;
      x += vx * way;
      y += (vy + GRAVITY / drag) * way - (GRAVITY / drag) * tau;
      z += vz * way;
      angle = cracked + (total - left - cracked) * easing(tau / Math.max(1e-3, land - go));
    }
    if (since > land) {
      const r = Math.min(1, (since - land) / SETTLE);
      // Begins at the speed it landed with, or a part would stop dead where it comes down.
      const skid = (Math.exp(-drag * (land - go)) * SETTLE / 3) * (1 - (1 - r) ** 3);
      x += vx * skid;
      y += hop * 4 * r * (1 - r);
      z += vz * skid;
      angle = total - left + left * smooth(0, 1, r);
    }
  }
  const share = total > 1e-6 ? Math.sin(angle / 2) / total : 0;
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = tx * share;
  out[4] = ty * share;
  out[5] = tz * share;
  out[6] = total > 1e-6 ? Math.cos(angle / 2) : 1;
  return out;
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

function about(out, x, y, z, angle) {
  const size = Math.sqrt(x * x + y * y + z * z);
  const s = size > 1e-6 ? Math.sin(angle / 2) / size : 0;
  out[0] = x * s;
  out[1] = y * s;
  out[2] = z * s;
  out[3] = size > 1e-6 ? Math.cos(angle / 2) : 1;
}

const [TURN, STEP] = [new Float64Array(4), new Float64Array(4)];
const M = new Float64Array(9);
const REST = new Float64Array(3);
const GAPS = new Float64Array(4);
const CORNERS = new Float64Array(15);
const FLIGHT = new Float64Array(24);
const PATH = new Float64Array(7);

function matrixOf(q) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  M[0] = 1 - 2 * (y * y + z * z); M[1] = 2 * (x * y - z * w); M[2] = 2 * (x * z + y * w);
  M[3] = 2 * (x * y + z * w); M[4] = 1 - 2 * (x * x + z * z); M[5] = 2 * (y * z - x * w);
  M[6] = 2 * (x * z - y * w); M[7] = 2 * (y * z + x * w); M[8] = 1 - 2 * (x * x + y * y);
}

// How a part comes to lie: its thinnest side down, tipped the way it flew, leaning a little, on the slope it lands on.
// The same numbers give the same pose on every slope, so the three rounds to the landing place do not jump about.
function poseOf(part, dx, dz, pose) {
  const { thin } = part;
  const toward = thin === 0 ? dx : thin === 2 ? dz : 1;
  const up = thin === 1 ? 1 : Math.abs(toward) > 0.2 ? -Math.sign(toward) : pose.flip;
  if (thin === 0) about(TURN, 0, 0, up, Math.PI / 2);
  else if (thin === 2) about(TURN, -up, 0, 0, Math.PI / 2);
  else about(TURN, 0, 1, 0, 0);
  about(STEP, 0, 1, 0, pose.yaw);
  times(TURN, STEP, TURN);
  about(STEP, Math.cos(pose.tip), 0, Math.sin(pose.tip), pose.lean);
  times(TURN, STEP, TURN);
  return up;
}

function onSlope(rubble, x, z) {
  const e = 0.6;
  const sx = clamp((rubble.top(x + e, z) - rubble.top(x - e, z)) / (2 * e), -0.7, 0.7);
  const sz = clamp((rubble.top(x, z + e) - rubble.top(x, z - e)) / (2 * e), -0.7, 0.7);
  about(STEP, sz, 0, -sx, Math.atan(Math.sqrt(sx * sx + sz * sz)));
  times(TURN, STEP, TURN);
}

// The middle of the box of a part at rest, in REST. Never higher than at home, or low parts would rise into the heap.
function restOn(rubble, part, up, x, z) {
  const { half, thin } = part;
  matrixOf(TURN);
  const deep = half[thin];
  const surface = rubble.top(x, z);
  let y = surface + deep * 0.4;
  const a = (thin + 1) % 3, b = (thin + 2) % 3;
  for (let n = 0; n < 4; n++) {
    const p = (n & 1 ? 1 : -1) * half[a], q = (n & 2 ? 1 : -1) * half[b], r = -up * deep;
    const px = x + M[a] * p + M[b] * q + M[thin] * r;
    const py = y + M[3 + a] * p + M[3 + b] * q + M[3 + thin] * r;
    const pz = z + M[6 + a] * p + M[6 + b] * q + M[6 + thin] * r;
    CORNERS[n * 3] = px;
    CORNERS[n * 3 + 1] = py;
    CORNERS[n * 3 + 2] = pz;
    GAPS[n] = py - rubble.top(px, pz);
  }
  CORNERS[12] = x;
  CORNERS[14] = z;
  let low = Infinity, second = Infinity;
  for (let n = 0; n < 4; n++) {
    if (GAPS[n] < low) {
      second = low;
      low = GAPS[n];
    } else if (GAPS[n] < second) second = GAPS[n];
  }
  // Two corners in the rubble at least, or it would stand on one point with the rest in the air.
  if (second > 0.02) y -= second - 0.02;
  y = Math.min(Math.max(y, surface), part.centre[1]);
  CORNERS[13] = y;
  REST[0] = x;
  REST[1] = y;
  REST[2] = z;
}

// The place of a part is not the middle of its box, so it lands where the turned box puts it.
function placeFor(part, axis) {
  const o = part.off;
  return REST[axis] - (M[axis * 3] * o[0] + M[axis * 3 + 1] * o[1] + M[axis * 3 + 2] * o[2]);
}

// Newton, from the time without drag. The height only bends downward, so it cannot run off.
export function airTime(drop, vy, drag) {
  const fall = GRAVITY / drag;
  let t = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * Math.max(drop, 0))) / GRAVITY;
  for (let n = 0; n < 6; n++) {
    const kept = Math.exp(-drag * t);
    const f = drop + ((vy + fall) * (1 - kept)) / drag - fall * t;
    const slope = (vy + fall) * kept - fall;
    if (slope > -0.05) t += 0.2;
    else t -= f / slope;
  }
  return Math.max(t, 0.08);
}

function fly(paths, id, part, rubble, vx, vy, vz) {
  const { home, drag, crack, pose } = part;
  const startY = home[1] + crack[1];
  // A part with nothing to fall would otherwise be at rest the moment it lets go.
  if (startY - part.centre[1] < 0.3 && vy < 1) vy = 1 + pose.hop * 4;
  const speed = Math.sqrt(vx * vx + vz * vz);
  const dx = speed > 0.3 ? vx / speed : part.away[0], dz = speed > 0.3 ? vz / speed : part.away[1];
  let target = Math.min(home[1], startY);
  let t = 0, x = 0, z = 0;
  for (let round = 0; round < 3; round++) {
    t = airTime(startY - target, vy, drag);
    const way = (1 - Math.exp(-drag * t)) / drag + (Math.exp(-drag * t) * SETTLE) / 3;
    x = home[0] + crack[0] + vx * way;
    z = home[2] + crack[2] + vz * way;
    const up = poseOf(part, dx, dz, pose);
    onSlope(rubble, x + part.shift[0], z + part.shift[1]);
    restOn(rubble, part, up, x + part.shift[0], z + part.shift[1]);
    // A turned box can ask for a place above the start, which no flight would reach.
    target = Math.min(placeFor(part, 1), startY);
  }
  // The turned box sits a little beside the place, so the speed is set to end exactly over it.
  t = airTime(startY - target, vy, drag);
  const way = (1 - Math.exp(-drag * t)) / drag + (Math.exp(-drag * t) * SETTLE) / 3;
  const fx = (placeFor(part, 0) - home[0] - crack[0]) / way, fz = (placeFor(part, 2) - home[2] - crack[2]) / way;

  const w = TURN[3] < 0 ? -1 : 1;
  const sine = Math.sqrt(TURN[0] ** 2 + TURN[1] ** 2 + TURN[2] ** 2);
  const angle = 2 * Math.atan2(sine, TURN[3] * w);
  const whole = angle + 2 * Math.PI * pose.turns(t);
  const share = sine > 1e-6 ? (w * whole) / sine : 0;
  const k = id * STRIDE;
  paths[k] = fx;
  paths[k + 1] = vy;
  paths[k + 2] = fz;
  paths[k + 3] = part.go;
  paths[k + 4] = TURN[0] * share;
  paths[k + 5] = TURN[1] * share;
  paths[k + 6] = TURN[2] * share;
  paths[k + 7] = part.go + t;
  paths[k + 8] = crack[0];
  paths[k + 9] = crack[1];
  paths[k + 10] = crack[2];
  paths[k + 11] = part.front;
  paths[k + 12] = drag;
  paths[k + 13] = pose.hop;
  paths[k + 14] = angle * 0.15;
  paths[k + 15] = part.piece.kind === 'glass' ? 2 : 1;
}

function blocked(paths, id, part, walls, houses, ends) {
  const k = id * STRIDE;
  const go = paths[k + 3], land = paths[k + 7];
  let low = Infinity;
  for (let n = 0; n < 8; n++) {
    placeOf(paths, id, part.home, n < 7 ? go + ((land - go) * n) / 6 : land + SETTLE, PATH);
    FLIGHT[n * 3] = PATH[0];
    FLIGHT[n * 3 + 1] = PATH[1];
    FLIGHT[n * 3 + 2] = PATH[2];
    if (PATH[1] < low) low = PATH[1];
  }
  for (const house of houses) {
    if (REST[0] > house.x0 && REST[0] < house.x1 && REST[2] > house.z0 && REST[2] < house.z1 && REST[1] < house.ground + house.height) return true;
  }
  if (through(ends, CORNERS, 15, REST[1])) return true;
  if (!through(walls, FLIGHT, 24, low)) return false;
  const segment = FLIGHT.subarray(0, 6);
  for (let n = 0; n < 7; n++) {
    const at = n * 3;
    const least = Math.min(FLIGHT[at + 1], FLIGHT[at + 4]);
    if (n) for (let c = 0; c < 6; c++) segment[c] = FLIGHT[at + c];
    if (through(walls, segment, 6, least)) return true;
  }
  return false;
}

// Slower before anything else, because a part that only drops at its wall reads as one that was left out.
const TRIES = [[1, 0], [0.5, 0], [0.25, 0], [0.12, 0], [0, 0], [0, 0.45], [0, -0.45], [0, 0.9], [0, -0.9]];

function send(paths, id, part, rubble, walls, houses, ends) {
  const [vx, vy, vz] = part.speed;
  const [nx, nz] = part.normal;
  for (const [share, step] of TRIES) {
    part.shift[0] = nx * step;
    part.shift[1] = nz * step;
    fly(paths, id, part, rubble, vx * share, vy, vz * share);
    if (!blocked(paths, id, part, walls, houses, ends)) return;
  }
  part.shift[0] = part.shift[1] = 0;
  fly(paths, id, part, rubble, 0, Math.min(vy, 0), 0);
}

function partOf(piece, b, random) {
  const { at, box } = piece;
  const half = [(box[3] - box[0]) / 2, (box[4] - box[1]) / 2, (box[5] - box[2]) / 2];
  const off = [(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2];
  const centre = [at[0] + off[0], at[1] + off[1], at[2] + off[2]];
  const long = Math.max(...half) * 2;
  const thin = half[1] <= half[0] && half[1] <= half[2] ? 1 : half[0] <= half[2] ? 0 : 2;
  const [ax, az] = b.fate.away;
  const crack = 0.01 + 0.04 * random();
  const small = long < 0.7;
  const spins = random();
  return {
    piece, home: at, half, off, centre, long, thin, away: b.fate.away, normal: [ax, az], shift: [0, 0],
    front: piece.falls, go: 0, speed: [0, 0, 0],
    crack: [ax * crack, -0.3 * crack * random(), az * crack],
    drag: piece.kind === 'cloth' ? 2.2 : clamp(0.14 / Math.sqrt(Math.max(long, 0.1)), 0.05, 0.4),
    pose: {
      flip: random() < 0.5 ? -1 : 1,
      // Big parts keep their bearing, or a wall would come down as a spray of spinning cards.
      yaw: (random() - 0.5) * (long > 1.2 ? 0.8 : 2 * Math.PI),
      tip: random() * 2 * Math.PI,
      // Broken slabs lie aslant on one another, or a fallen roof reads as a floor laid out.
      lean: random() * (SLABS.has(piece.kind) ? 0.32 : Math.min(0.45, 0.6 / Math.max(1, long * long))),
      hop: long > 0.6 ? 0.05 + 0.2 * random() : 0.03 * random(),
      turns: (t) => (small && t > 0.8 ? Math.floor(spins * Math.min(2.5, t * 1.8)) : 0),
    },
  };
}

function behind(b, x, z) {
  const [ax, az] = b.fate.away;
  const along = Math.abs(ax) * (b.x1 - b.x0) + Math.abs(az) * (b.z1 - b.z0);
  return clamp(((x - (b.x0 + b.x1) / 2) * ax + (z - (b.z0 + b.z1) / 2) * az) / along + 0.5, 0, 1);
}

// By noise of the place and not by chance alone, so that neighbours go together and a wall breaks in patches.
function delayOf(b, part, random) {
  const [x, y, z] = part.centre;
  const patch = 0.5 + 0.5 * noise2((x + z) / 2.6, y / 2.2, b.id * 7 + 1);
  const storey = clamp(Math.floor((y - part.half[1] - b.ground + 0.4) / 3), 0, 6);
  const far = behind(b, x, z);
  if (b.fate.ring === 'heap') return 0.02 + 0.09 * far + 0.07 * patch + 0.03 * random() + 0.08 * storey;
  return 0.05 + 0.18 * patch + 0.06 * random() + 0.85 * smooth(0.12, 1, far) + 0.1 * storey;
}

function throwOf(b, part, side, random) {
  const heap = b.fate.ring === 'heap';
  const [x, y, z] = part.centre;
  const { kind, mass } = part.piece;
  const [ax, az] = b.fate.away;
  const swell = clamp(0.5 + 0.45 * noise2(x / 3.4, (z + y) / 3.4, b.id * 7 + 3) + 0.3 * (random() - 0.5), 0, 1);
  // Slow enough that a house is seen to come down over its own ground before its parts are strewn about.
  let speed = heap ? 2.5 + 8 * swell : 0.8 + 4 * swell;
  speed *= 1 - 0.45 * smooth(60, 1500, mass);
  // A wall goes over like a gate on its hinge, about its foot or the stump that stays: the higher a part, the faster.
  const foot = heap ? 0 : b.fate.standsTo(clamp(x, b.x0 + 0.1, b.x1 - 0.1), clamp(z, b.z0 + 0.1, b.z1 - 0.1));
  speed *= 0.3 + 0.7 * smooth(0, heap ? 5 : 3.5, y - b.ground - foot);
  if (kind === 'lid') speed *= 0.5;
  const aside = (random() - 0.5) * 1.6;
  const out = side ? random() * (heap ? 2.5 : 1.8) : 0;
  const [nx, nz] = side ? side.n : [0, 0];
  const up = kind === 'roof' ? -0.8 + 2.6 * random() : kind === 'lid' ? -1 + 1.2 * random() : -1 + (heap ? 2.6 : 2) * random();
  return [ax * speed + nx * out - az * aside, up, az * speed + nz * out + ax * aside];
}

const boxGap = (part, x, y, z) => Math.hypot(
  Math.max(0, Math.abs(x - part.centre[0]) - part.half[0]),
  Math.max(0, Math.abs(y - part.centre[1]) - part.half[1]),
  Math.max(0, Math.abs(z - part.centre[2]) - part.half[2]));

const overPlan = (a, b, room) => Math.abs(a.centre[0] - b.centre[0]) < a.half[0] + b.half[0] - room && Math.abs(a.centre[2] - b.centre[2]) < a.half[2] + b.half[2] - room;

// Nothing lets go before what is under it in its column, or a part would hang in the air or fall through what still holds.
function fromBelow(parts) {
  const cells = new Map();
  const sorted = [...parts].sort((a, b) => a.centre[1] - b.centre[1]);
  for (const part of sorted) {
    const [x, y, z] = part.centre;
    const i0 = Math.floor((x - part.half[0]) / 2), i1 = Math.floor((x + part.half[0]) / 2);
    const j0 = Math.floor((z - part.half[2]) / 2), j1 = Math.floor((z + part.half[2]) / 2);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const key = i * 4096 + j;
      let under = cells.get(key);
      if (!under) cells.set(key, (under = []));
      for (let n = 0; n < under.length; n++) {
        const other = under[n];
        if (other.go > part.go && other.centre[1] < y - 0.05 && overPlan(part, other, 0.05)) part.go = other.go;
      }
      under.push(part);
    }
  }
}

function house(paths, b, list, rubble, walls, houses) {
  const sides = sidesOf(b);
  const parts = list.map((piece) => {
    const random = randomFrom(piece.id * 2654435761 + 11);
    const part = partOf(piece, b, random);
    part.random = random;
    return part;
  });
  const shards = [[], [], [], []];
  for (const part of parts) if (part.piece.kind === 'shard') shards[part.piece.on[0]].push(part);

  // What is fixed to a wall goes with the shard it lies on.
  const mount = (part) => {
    const { on, kind } = part.piece;
    if (!on || kind === 'shard' || CARRIED.has(kind)) return null;
    let best = null;
    let near = 1.4;
    for (const shard of shards[on[0]]) {
      const off = boxGap(shard, ...part.centre);
      if (off < near) [best, near] = [shard, off];
    }
    return best;
  };
  for (const part of parts) {
    part.host = mount(part);
    part.go = part.front + delayOf(b, part, part.random);
  }
  const walled = parts.filter((p) => !p.host && !CARRIED.has(p.piece.kind));
  fromBelow(walled);

  // Floors and roofs after the walls under them, or after the nearest wall where none is right under.
  const carried = parts.filter((p) => !p.host && CARRIED.has(p.piece.kind));
  const slabs = carried.filter((p) => SLABS.has(p.piece.kind));
  const things = carried.filter((p) => !SLABS.has(p.piece.kind));
  const afterWalls = (part) => {
    let under = -Infinity, near = Infinity, next = null;
    for (const wall of walled) {
      if (wall.piece.kind !== 'shard' || wall.centre[1] > part.centre[1] + part.half[1]) continue;
      const off = Math.hypot(Math.max(0, Math.abs(wall.centre[0] - part.centre[0]) - part.half[0]), Math.max(0, Math.abs(wall.centre[2] - part.centre[2]) - part.half[2]));
      if (off < 0.6 && wall.go > under) under = wall.go;
      if (off < near) [near, next] = [off, wall];
    }
    const held = under > -Infinity ? under : next ? next.go : part.go;
    part.go = Math.max(part.front + CRACK, held + 0.06 + 0.12 * part.random());
  };
  // From the side of the blast on, or a roof comes down level and reads as a platform being lowered.
  for (const part of slabs) {
    afterWalls(part);
    part.go += 0.16 * behind(b, part.centre[0], part.centre[2]);
  }
  fromBelow([...walled, ...slabs]);
  // What stands on a floor or a roof leaves with it, or it would hang where that was.
  for (const part of things) {
    let floor = null;
    for (const slab of slabs) {
      if (slab.centre[1] - slab.half[1] > part.centre[1] - part.half[1] + 0.3 || !overPlan(part, slab, 0)) continue;
      if (!floor || slab.centre[1] > floor.centre[1]) floor = slab;
    }
    if (floor) part.go = floor.go + 0.04 * part.random();
    else afterWalls(part);
  }
  fromBelow([...walled, ...slabs, ...things]);

  // Its own wall does not stop a part on its way out: it starts in the thickness of it, or in one of its openings.
  const others = sides.map((side) => walls.filter((w) => !(w.own === b.id && w.axis === (side.n[0] ? 0 : 1) && w.at === side.from[side.n[0] ? 0 : 1])));
  for (const part of parts) {
    if (part.host) continue;
    const which = part.piece.on && !CARRIED.has(part.piece.kind) ? part.piece.on[0] : -1;
    part.speed = throwOf(b, part, sides[which], part.random);
    if (which >= 0) part.normal = sides[which].n;
    send(paths, part.piece.id, part, rubble, others[which] ?? walls, houses, walls);
  }
  for (const part of parts) {
    const { host } = part;
    if (!host) continue;
    const k = host.piece.id * STRIDE;
    const which = part.piece.on[0];
    part.go = paths[k + 3];
    part.front = Math.min(part.front, host.front);
    part.crack = host.crack;
    part.speed = [paths[k], paths[k + 1], paths[k + 2]];
    part.normal = sides[which].n;
    send(paths, part.piece.id, part, rubble, others[which], houses, walls);
  }
}

export function fallsOf(pieces, buildings, rubble) {
  const paths = new Float32Array(pieces.length * STRIDE);
  const ruins = new Map(buildings.filter(isRuin).map((b) => [b.id, []]));
  for (const piece of pieces) if (piece.falls !== undefined && piece.box) ruins.get(piece.building)?.push(piece);
  const standing = buildings.filter((b) => !isRuin(b) && b.fate?.ring !== 'heap');
  for (const [id, list] of ruins) {
    const b = buildings.find((o) => o.id === id);
    const near = buildings.filter((o) => o.x0 < b.x1 + 30 && o.x1 > b.x0 - 30 && o.z0 < b.z1 + 30 && o.z1 > b.z0 - 30);
    const walls = wallsRound(rubble, b, near);
    for (const wall of walls) wall.own = near.find((o) => wall.low === (wall.axis ? o.x0 : o.z0) && (wall.at === (wall.axis ? o.z0 : o.x0) || wall.at === (wall.axis ? o.z1 : o.x1)))?.id;
    house(paths, b, list, rubble, walls, standing.filter((o) => near.includes(o)));
  }
  return paths;
}
