// The file of the baked fall, made by scripts/bake-fall.mjs. All of it is one array of 32-bit words, so that the card can
// read the keys as they lie: a head, the ids of the houses, a row for each part, a row for each block of the insides,
// and the keys of all of them. The rows are packed because the whole town has to fit in 10 MB.
//
// A part's row is two words:
//   0: its id (16 bits), and above it the id of its host plus one, or 0 for none
//   1: the count of its keys (10 bits), and above it the first of them
// A part with a host is fixed to it until the time of its own first key, or for good if it has none: it stands where the
// host's place and turn put the way from the host's home to its own, turned as the host is. A host has no host.
//
// A block's row is ten words:
//   0: its keys, as word 1 of a part
//   1: when the front reaches it, in seconds (float)
//   2: row of its shape (8 bits), look (4), whether it is a slab (1), its number among its kind (16, from bit 16)
//   3 to 5: home (floats)
//   6: half the angle it is turned by about the upright at home (float)
//   7 to 9: size in 1/256 m, colour in 1/512, paint in 1/1023: three of 10 bits each
//
// A key is three words:
//   0: time since the hit in 1/120 s (14 bits), bend (2 bits), x (16 bits)
//   1: y (16 bits), z (16 bits)
//   2: the turn by its three smallest parts: which is left out (2 bits), then three of 10 bits
// x, y, z are the way from home in 1/512 m, 32768 for none. The bend says how much of gravity curves the line to the
// next key. A turn is counted from how the thing was at home, so a block takes its home turn first.
export const MAGIC = 0x4c4c4146;
export const VERSION = 2;
export const RATE = 120;
export const HEAD = 8;
export const PART_WORDS = 2;
export const BLOCK_WORDS = 10;
export const KEY_WORDS = 3;
export const BLOCK_ID = 65536;
export const BENDS = [0, 1 / 3, 2 / 3, 1];
export const GRID = 512;
export const MIDDLE = 32768;
export const HALF_G = 9.81 / 2;
export const STEP = Math.SQRT1_2 / 511;
const COUNTS = 1024;
const SIZE = 256;
const COLOR = 512;
const PAINT = 1023;

export function packKey(words, at, time, bend, way, turn) {
  const [x, y, z] = way.map((v) => {
    const n = Math.round(v * GRID) + MIDDLE;
    if (!(n >= 0 && n <= 65535)) throw new Error(`A part went ${v.toFixed(1)} m from home, more than a key can hold: cap its speed in scripts/fall/blast.mjs.`);
    return n;
  });
  let left = 0;
  for (let k = 1; k < 4; k++) if (Math.abs(turn[k]) > Math.abs(turn[left])) left = k;
  const sign = turn[left] < 0 ? -1 : 1;
  let packed = left;
  let shift = 2;
  for (let k = 0; k < 4; k++) {
    if (k === left) continue;
    packed |= Math.max(0, Math.min(1022, Math.round((sign * turn[k]) / STEP) + 511)) << shift;
    shift += 10;
  }
  words[at] = time | (bend << 14) | (x << 16);
  words[at + 1] = y | (z << 16);
  words[at + 2] = packed;
}

function keysWord(first, count) {
  if (count >= COUNTS || first * COUNTS + count > 0xffffffff) throw new Error(`A row of the fall file cannot hold ${count} keys from key ${first}: give the rows of src/damage/fall-file.js more room.`);
  return first * COUNTS + count;
}

export function packPart(words, at, id, host, first, count) {
  if (id >= 0xffff) throw new Error(`Part ${id} has an id too large for a row of the fall file: give the rows of src/damage/fall-file.js more room.`);
  words[at] = (id | ((host === null ? 0 : host + 1) << 16)) >>> 0;
  words[at + 1] = keysWord(first, count);
}

function packThree(values, scale) {
  return values.reduce((packed, v, k) => {
    const n = Math.round(v * scale);
    if (!(n >= 0 && n <= 1023)) throw new Error(`A block's size or colour of ${v} is past what its row of the fall file holds: lower its step in src/damage/fall-file.js.`);
    return (packed | (n << (10 * k))) >>> 0;
  }, 0);
}

const threeOf = (word, scale) => [(word & 1023) / scale, ((word >>> 10) & 1023) / scale, ((word >>> 20) & 1023) / scale];

export function packBlock(words, at, { front, at: home, home: turn, lump }, first, count) {
  const floats = new Float32Array(words.buffer, words.byteOffset, words.length);
  words[at] = keysWord(first, count);
  floats[at + 1] = front;
  words[at + 2] = (lump.row | (lump.look << 8) | ((lump.slab ? 1 : 0) << 12) | (lump.index << 16)) >>> 0;
  floats.set(home, at + 3);
  floats[at + 6] = Math.atan2(turn[1], turn[3]);
  words[at + 7] = packThree(lump.size, SIZE);
  words[at + 8] = packThree(lump.color, COLOR);
  words[at + 9] = packThree(lump.paint, PAINT);
}

export const timeOf = (words, at) => words[at] & 0x3fff;

function readKey(words, at, out) {
  out[0] = ((words[at] >>> 16) - MIDDLE) / GRID;
  out[1] = ((words[at + 1] & 0xffff) - MIDDLE) / GRID;
  out[2] = ((words[at + 1] >>> 16) - MIDDLE) / GRID;
  const packed = words[at + 2];
  const left = packed & 3;
  let rest = 1;
  let shift = 2;
  for (let k = 0; k < 4; k++) {
    if (k === left) continue;
    const v = (((packed >>> shift) & 1023) - 511) * STEP;
    out[3 + k] = v;
    rest -= v * v;
    shift += 10;
  }
  out[3 + left] = Math.sqrt(Math.max(0, rest));
  return out;
}

const [A, B] = [new Float64Array(7), new Float64Array(7)];

// The way from home and the turn at `time` (in 1/120 s), between the key at `at` and the one at `next`.
export function between(words, at, next, time, out) {
  readKey(words, at, A);
  readKey(words, next, B);
  const from = timeOf(words, at), to = timeOf(words, next);
  const u = (time - from) / (to - from);
  for (let k = 0; k < 3; k++) out[k] = A[k] + (B[k] - A[k]) * u;
  out[1] += (BENDS[(words[at] >>> 14) & 3] * HALF_G * (time - from) * (to - time)) / (RATE * RATE);
  // The shorter way round: a turn and its negative are the same turn.
  const side = A[3] * B[3] + A[4] * B[4] + A[5] * B[5] + A[6] * B[6] < 0 ? -1 : 1;
  let long = 0;
  for (let k = 3; k < 7; k++) {
    out[k] = A[k] + (side * B[k] - A[k]) * u;
    long += out[k] * out[k];
  }
  long = Math.sqrt(long);
  for (let k = 3; k < 7; k++) out[k] /= long;
  return out;
}

/** A sum over what the fall was worked out for. `ground` is the ground after the hit, `cars` the parked cars. */
export function sumOf(pieces, houses, { ground, cars = [] }) {
  const wanted = new Set(houses);
  let sum = 0x811c9dc5;
  const add = (v) => { sum = Math.imul(sum ^ Math.round(v * 500), 0x01000193) >>> 0; };
  for (const p of pieces) {
    if (p.falls === undefined || !p.box || !wanted.has(p.building)) continue;
    add(p.id);
    p.at.forEach(add);
    p.box.forEach(add);
    add(ground(p.at[0], p.at[2]));
  }
  for (const car of cars) [car.x, car.z, car.yaw].forEach(add);
  return sum;
}

// The host's pose, rewritten in place as that of what is fixed to it.
function carried(home, hostHome, pose) {
  const [x, y, z] = [home[0] - hostHome[0], home[1] - hostHome[1], home[2] - hostHome[2]];
  const [, , , qx, qy, qz, qw] = pose;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  pose[0] += x + qw * tx + qy * tz - qz * ty;
  pose[1] += y + qw * ty + qz * tx - qx * tz;
  pose[2] += z + qw * tz + qx * ty - qy * tx;
  return pose;
}

/** Throws unless the file is of this version and was made for the town given: { pieces, ground, cars }, as for sumOf. */
export function checkFall(buffer, town) {
  const words = new Uint32Array(buffer);
  const [magic, version, sum, houseCount] = words;
  if (magic !== MAGIC || version !== VERSION) throw new Error('This is no fall file of this version: run npm run bake.');
  if (sumOf(town.pieces, [...words.subarray(HEAD, HEAD + houseCount)], town) !== sum) throw new Error('The fall file was made for another town than the one built now: run npm run bake.');
}

export function readFall(buffer, town) {
  checkFall(buffer, town);
  return openFall(buffer, town);
}

/** The reading alone, apart from checkFall so that the page can draw its message between the two. */
export function openFall(buffer, town) {
  const words = new Uint32Array(buffer), floats = new Float32Array(buffer);
  const [, , , houseCount, partCount, blockCount, keyCount] = words;
  const houses = [...words.subarray(HEAD, HEAD + houseCount)];
  let at = HEAD + houseCount;
  const bodies = new Map();
  const spanOf = (word) => ({ first: Math.floor(word / COUNTS), count: word % COUNTS });
  for (let n = 0; n < partCount; n++, at += PART_WORDS) {
    const id = words[at] & 0xffff;
    const host = (words[at] >>> 16) - 1;
    bodies.set(id, { home: town.pieces[id].at, host: host < 0 ? null : host, ...spanOf(words[at + 1]) });
  }
  const blocks = [];
  for (let n = 0; n < blockCount; n++, at += BLOCK_WORDS) {
    const what = words[at + 2];
    const half = floats[at + 6];
    const block = {
      id: BLOCK_ID + n, ...spanOf(words[at]), front: floats[at + 1], row: what & 255, look: (what >>> 8) & 15, slab: ((what >>> 12) & 1) === 1, index: what >>> 16,
      home: [floats[at + 3], floats[at + 4], floats[at + 5]], turn: [0, Math.sin(half), 0, Math.cos(half)],
      size: threeOf(words[at + 7], SIZE), color: threeOf(words[at + 8], COLOR), paint: threeOf(words[at + 9], PAINT),
    };
    blocks.push(block);
    bodies.set(block.id, block);
  }
  const keys = words.subarray(at, at + keyCount * KEY_WORDS);
  const got = new Float64Array(7);

  /** [x, y, z, qx, qy, qz, qw] of a part or block at `since` seconds, or null for an id the file does not move. */
  function poseAt(id, since, out = new Array(7)) {
    const body = bodies.get(id);
    if (!body) return null;
    const { home, first, count, host = null } = body;
    const time = since * RATE;
    if (!count || time <= timeOf(keys, first * KEY_WORDS)) {
      if (host !== null) return carried(home, bodies.get(host).home, poseAt(host, since, out));
      out.splice(0, 7, ...home, 0, 0, 0, 1);
      return out;
    }
    let low = first, high = first + count - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (timeOf(keys, mid * KEY_WORDS) <= time) low = mid;
      else high = mid;
    }
    if (count === 1 || time >= timeOf(keys, high * KEY_WORDS)) readKey(keys, high * KEY_WORDS, got);
    else between(keys, low * KEY_WORDS, high * KEY_WORDS, time, got);
    for (let k = 0; k < 7; k++) out[k] = k < 3 ? home[k] + got[k] : got[k];
    return out;
  }

  // Keys alone, without their turns, because this runs over all of them while the page loads.
  function farthestFrom(id, [cx, cy, cz]) {
    const { home: [x, y, z], first, count, host = null } = bodies.get(id);
    let far = Math.hypot(x - cx, y - cy, z - cz);
    for (let k = first; k < first + count; k++) {
      const at = k * KEY_WORDS;
      // Gravity curves the line to the next key above both of its ends.
      const long = k + 1 < first + count ? (timeOf(keys, at + KEY_WORDS) - timeOf(keys, at)) / RATE : 0;
      const over = (BENDS[(keys[at] >>> 14) & 3] * HALF_G * long * long) / 4;
      const away = Math.hypot(x + ((keys[at] >>> 16) - MIDDLE) / GRID - cx, y + ((keys[at + 1] & 0xffff) - MIDDLE) / GRID - cy, z + ((keys[at + 1] >>> 16) - MIDDLE) / GRID - cz);
      far = Math.max(far, away + over);
    }
    if (host === null) return far;
    const [hx, hy, hz] = bodies.get(host).home;
    // What rides turns about its host, so it is never further off than its host and the way between them.
    return Math.max(far, farthestFrom(host, [cx, cy, cz]) + Math.hypot(x - hx, y - hy, z - hz));
  }

  return { houses, blocks, bodies, keys, poseAt, farthestFrom };
}
