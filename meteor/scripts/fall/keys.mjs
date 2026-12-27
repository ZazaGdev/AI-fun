// Turns the samples of a run into the file that src/damage/fall-file.js reads.
import { BLOCK_ID, BLOCK_WORDS, HEAD, KEY_WORDS, MAGIC, PART_WORDS, RATE, VERSION, between, packBlock, packKey, packPart, sumOf } from '../../src/damage/fall-file.js';
import { rotate } from './posed.mjs';

// How far in metres and degrees the file may leave what was simulated, from a slow body to a fast one in m/s: the eye
// cannot measure the place of a part that flies, and the whole town has to fit in a file of 10 MB. Solid parts fall
// shoulder to shoulder and visibly go into each other when given more than this.
const CLOSE = { far: [0.015, 0.035], turn: [1.5, 3.5], speed: [0.5, 4] };
// Thin metal would bend where it meets something, and the blocks of the insides are buried in the heaps.
const LOOSE = { far: [0.015, 0.06], turn: [1.5, 6], speed: [0.5, 4] };
const FORGIVING = new Set(['pipe', 'railing', 'cable', 'trim', 'fittings', 'block']);
// What has all but stopped still trembles on its pile, which costs keys and shows nothing: slower than `slow` m/s it is
// averaged over `over` steps either side, and once within `far` and `turn` of where it ends it glides there. From step
// `late` on the heaps lie, and what creeps on within the wider `lateFar` and `lateTurn` is as good as there.
const CALM = { slow: 0.5, over: 30, far: 0.03, turn: 3, glide: 60, late: 3 * RATE, lateFar: 0.08, lateTurn: 8 };
// A thing that stays this close to its place on the wall part it hangs on needs no keys of its own. Tight, because
// where it rests is then as far out as its host's keys put it.
const RIDES = { far: 0.004, turn: 0.5 };
// The part it comes off is followed this closely at that moment, or the thing would jump there.
const PARTING = { far: 0.005, turn: 0.5 };

const cosOf = (degrees) => Math.cos((degrees * Math.PI) / 360);
const dot = (a, i, b, j) => a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3];

const movingAt = (way, n) => {
  const a = Math.max(0, n - 1) * 8, b = Math.min(way.length / 8 - 1, n + 1) * 8;
  return (Math.hypot(way[b + 1] - way[a + 1], way[b + 2] - way[a + 2], way[b + 3] - way[a + 3]) * RATE) / Math.max(1, way[b] - way[a]);
};

// The sample at `from` blended toward the one at `to`, the turn the shorter way round.
function blend(way, from, to, u) {
  const side = dot(way, from + 4, way, to + 4) < 0 ? -1 : 1;
  const out = [1, 2, 3, 4, 5, 6, 7].map((k) => way[from + k] + ((k > 3 ? side : 1) * way[to + k] - way[from + k]) * u);
  const long = Math.hypot(out[3], out[4], out[5], out[6]);
  for (let k = 3; k < 7; k++) out[k] /= long;
  return out;
}

// The samples without their tremble, at the same times, with the first and the last as they were.
function calmed(way) {
  const { slow, over, far, turn, glide, late, lateFar, lateTurn } = CALM;
  const count = way.length / 8;
  const out = Array.from(way);
  const calm = Array.from({ length: count }, (_, n) => movingAt(way, n) < slow);
  const taken = (n, m) => m >= 0 && m < count && calm[m] && Math.abs(way[m * 8] - way[n * 8]) <= over;
  for (let n = 1; n < count - 1; n++) {
    if (!calm[n]) continue;
    // As far to one side as to the other, or the average of a steady motion would lag behind it.
    let reach = 0;
    while (taken(n, n - reach - 1) && taken(n, n + reach + 1)) reach++;
    const sum = [0, 0, 0, 0, 0, 0, 0];
    for (let m = n - reach; m <= n + reach; m++) {
      const side = dot(way, n * 8 + 4, way, m * 8 + 4) < 0 ? -1 : 1;
      for (let k = 0; k < 7; k++) sum[k] += way[m * 8 + 1 + k] * (k > 2 ? side : 1);
    }
    const long = Math.hypot(sum[3], sum[4], sum[5], sum[6]);
    const mean = sum.map((v, k) => v / (k < 3 ? 2 * reach + 1 : long));
    // Followed only so far, or a stop between two falls would take the motion round it along. Not dropped where it goes
    // further, which would leave steps that cost keys.
    const off = Math.hypot(mean[0] - way[n * 8 + 1], mean[1] - way[n * 8 + 2], mean[2] - way[n * 8 + 3]);
    const angle = 2 * Math.acos(Math.min(1, Math.abs(dot(mean, 3, way, n * 8 + 4))));
    const share = Math.min(1, far / off, (turn * Math.PI) / 180 / angle);
    for (let k = 0; k < 7; k++) out[n * 8 + 1 + k] = way[n * 8 + 1 + k] + (mean[k] - way[n * 8 + 1 + k]) * share;
    const unit = Math.hypot(out[n * 8 + 4], out[n * 8 + 5], out[n * 8 + 6], out[n * 8 + 7]);
    for (let k = 4; k < 8; k++) out[n * 8 + k] /= unit;
  }
  const end = (count - 1) * 8;
  let from = count - 1;
  while (from > 0) {
    const k = (from - 1) * 8;
    const lies = out[k] >= late;
    if (Math.hypot(out[k + 1] - out[end + 1], out[k + 2] - out[end + 2], out[k + 3] - out[end + 3]) > (lies ? lateFar : far)) break;
    if (Math.abs(dot(out, k + 4, out, end + 4)) < cosOf(lies ? lateTurn : turn)) break;
    from--;
  }
  if (count - from < 3) return out;
  const long = Math.min(glide, out[end] - out[from * 8]);
  for (let n = from + 1; n < count - 1; n++) {
    const u = Math.min(1, (out[n * 8] - out[from * 8]) / long);
    const pose = blend(out, from * 8, end, u * u * (3 - 2 * u));
    for (let k = 0; k < 7; k++) out[n * 8 + 1 + k] = pose[k];
  }
  return out;
}

// What each sample may be left by, those listed in `exact` by next to nothing.
function allowedAt(way, { far, turn, speed }, exact) {
  const count = way.length / 8;
  const farAt = new Float64Array(count), turnedAt = new Float64Array(count);
  for (let n = 0; n < count; n++) {
    const share = Math.min(1, Math.max(0, (movingAt(way, n) - speed[0]) / (speed[1] - speed[0])));
    farAt[n] = far[0] + (far[1] - far[0]) * share;
    turnedAt[n] = cosOf(turn[0] + (turn[1] - turn[0]) * share);
  }
  for (const n of exact) [farAt[n], turnedAt[n]] = [PARTING.far, cosOf(PARTING.turn)];
  return { farAt, turnedAt };
}

// Each key is tried as the card will read it, so what rounding costs is inside the tolerance.
function keysOf(way, home, close, exact = []) {
  const count = way.length / 8;
  const { farAt, turnedAt } = allowedAt(way, close, exact);
  const trial = new Uint32Array(2 * KEY_WORDS);
  const got = new Float64Array(7);
  const put = (at, n, bend) => {
    const k = n * 8;
    packKey(trial, at, way[k], bend, [way[k + 1] - home[0], way[k + 2] - home[1], way[k + 3] - home[2]], way.slice(k + 4, k + 8));
  };
  const follows = (from, to, bend) => {
    put(0, from, bend);
    put(KEY_WORDS, to, 0);
    for (let n = from + 1; n < to; n++) {
      const k = n * 8;
      between(trial, 0, KEY_WORDS, way[k], got);
      if (Math.hypot(got[0] + home[0] - way[k + 1], got[1] + home[1] - way[k + 2], got[2] + home[2] - way[k + 3]) > farAt[n]) return false;
      if (Math.abs(got[3] * way[k + 4] + got[4] * way[k + 5] + got[5] * way[k + 6] + got[6] * way[k + 7]) < turnedAt[n]) return false;
    }
    return true;
  };
  // Falling first: it is what a part that is not held does.
  const bendFor = (from, to) => [3, 0, 2, 1].find((bend) => follows(from, to, bend));
  const keys = [];
  for (let from = 0; from < count - 1;) {
    let good = from + 1, bend = bendFor(from, good) ?? 0, bad = count;
    for (let reach = 2; good + 1 < bad; reach *= 2) {
      const to = bad < count ? (good + bad) >> 1 : Math.min(count - 1, from + reach);
      const found = bendFor(from, to);
      if (found === undefined) bad = to;
      else [good, bend] = [to, found];
    }
    put(0, from, bend);
    keys.push([...trial.subarray(0, KEY_WORDS)]);
    from = good;
  }
  if (count) {
    put(0, count - 1, 0);
    keys.push([...trial.subarray(0, KEY_WORDS)]);
  }
  // Lying still at the end needs no second key for it.
  while (keys.length > 1 && keys.at(-1)[1] === keys.at(-2)[1] && keys.at(-1)[2] === keys.at(-2)[2] && keys.at(-1)[0] >>> 16 === keys.at(-2)[0] >>> 16) keys.pop();
  return keys;
}

// The last sample at or before `step`.
function sampleAt(way, step) {
  let low = 0, high = way.length / 8 - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (way[mid * 8] > step) high = mid - 1;
    else low = mid;
  }
  return low;
}

function poseIn(way, step) {
  const k = sampleAt(way, step) * 8;
  if (k + 8 >= way.length || step <= way[k]) return Array.from(way.slice(k + 1, k + 8));
  return blend(way, k, k + 8, (step - way[k]) / (way[k + 8] - way[k]));
}

// The pose of what is fixed to a thing in `pose`, `off` from its middle at home.
function onHost(pose, off) {
  const turned = rotate(pose.slice(3), off);
  return [pose[0] + turned[0], pose[1] + turned[1], pose[2] + turned[2], ...pose.slice(3)];
}

// How many of a rider's samples, from the first on, are those of a thing fixed to its host.
function ridden(way, host, off) {
  const count = way.length / 8;
  const apart = (pose, k) => Math.hypot(pose[0] - way[k + 1], pose[1] - way[k + 2], pose[2] - way[k + 3]) > RIDES.far
    || Math.abs(dot(pose, 3, way, k + 4)) < cosOf(RIDES.turn);
  for (let n = 0; n < count; n++) {
    if (apart(onHost(poseIn(host, way[n * 8]), off), n * 8)) return n;
  }
  return apart(onHost(Array.from(host.slice(-7)), off), (count - 1) * 8) ? count - 1 : count;
}

/** For each body its keys, and the body it rides until the first of them, if any. */
export function keyedOf(bodies, ways) {
  // Kept only for what others ride on: a second copy of every way is gigabytes for a whole town.
  const hosts = new Map();
  const stilled = (body) => calmed(ways.get(body) ?? []);
  const closeOf = (body) => (FORGIVING.has(body.kind) ? LOOSE : CLOSE);
  const out = new Map();
  const exact = new Map();
  for (const body of bodies) {
    const way = ways.get(body);
    if (!body.host || !way?.length) continue;
    if (!hosts.has(body.host)) hosts.set(body.host, stilled(body.host));
    const host = hosts.get(body.host);
    const off = body.at.map((v, k) => v - body.host.at[k]);
    const count = host.length ? ridden(way, ways.get(body.host), off) : 0;
    if (!count) continue;
    if (count === way.length / 8) {
      out.set(body, { keys: [], host: body.host });
      continue;
    }
    const step = way[(count - 1) * 8];
    if (!exact.has(body.host)) exact.set(body.host, []);
    exact.get(body.host).push(sampleAt(host, step));
    const own = stilled(body).slice((count - 1) * 8);
    onHost(poseIn(host, step), off).forEach((v, k) => (own[k + 1] = v));
    out.set(body, { keys: keysOf(own, body.at, closeOf(body)), host: body.host });
  }
  for (const body of bodies) {
    if (!out.has(body)) out.set(body, { keys: keysOf(hosts.get(body) ?? stilled(body), body.at, closeOf(body), exact.get(body)), host: null });
    hosts.delete(body);
  }
  return out;
}

export function packFile(scene, keyed, { houses, pieces, cars }) {
  const sorted = [...scene.bodies].sort((a, b) => a.id - b.id);
  const parts = sorted.filter((body) => body.id < BLOCK_ID);
  const blocks = sorted.filter((body) => body.id >= BLOCK_ID);
  const keys = [];
  const rows = new Map(sorted.map((body) => {
    const first = keys.length;
    for (const key of keyed.get(body).keys) keys.push(key);
    return [body, [first, keys.length - first]];
  }));
  const words = new Uint32Array(HEAD + houses.length + parts.length * PART_WORDS + blocks.length * BLOCK_WORDS + keys.length * KEY_WORDS);
  words.set([MAGIC, VERSION, sumOf(pieces, houses, { ground: scene.ground, cars }), houses.length, parts.length, blocks.length, keys.length, 0]);
  words.set(houses, HEAD);
  let at = HEAD + houses.length;
  for (const body of parts) {
    packPart(words, at, body.id, keyed.get(body).host?.id ?? null, ...rows.get(body));
    at += PART_WORDS;
  }
  for (const body of blocks) {
    packBlock(words, at, body, ...rows.get(body));
    at += BLOCK_WORDS;
  }
  for (const key of keys) {
    words.set(key, at);
    at += KEY_WORDS;
  }
  return new Uint8Array(words.buffer);
}

export const fileOf = (scene, ways, meta) => packFile(scene, keyedOf(scene.bodies, ways), meta);
