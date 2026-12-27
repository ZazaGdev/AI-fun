// Turns the samples of a run into the file that src/damage/fall-file.js reads.
import { BENDS, BLOCK_ID, BLOCK_WORDS, HEAD, KEY_WORDS, MAGIC, PART_WORDS, VERSION, between, packKey, sumOf } from '../../src/damage/fall-file.js';

// How far in metres and degrees the file may leave what was simulated.
export const CLOSE = { far: 0.015, turn: 1.5 };

// Each key is tried as the card will read it, so what rounding costs is inside the tolerance.
export function keysOf(way, home, { far, turn } = CLOSE) {
  const count = way.length / 8;
  const turned = Math.cos((turn * Math.PI) / 360);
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
      if (Math.hypot(got[0] + home[0] - way[k + 1], got[1] + home[1] - way[k + 2], got[2] + home[2] - way[k + 3]) > far) return false;
      if (Math.abs(got[3] * way[k + 4] + got[4] * way[k + 5] + got[5] * way[k + 6] + got[6] * way[k + 7]) < turned) return false;
    }
    return true;
  };
  // Falling first: it is what a part that is not held does.
  const bendFor = (from, to) => [3, 0, 2, 1].find((bend) => bend < BENDS.length && follows(from, to, bend));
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

export function fileOf(scene, ways, { houses, pieces, cars }) {
  const sorted = [...scene.bodies].sort((a, b) => a.id - b.id);
  const parts = sorted.filter((body) => body.id < BLOCK_ID);
  const blocks = sorted.filter((body) => body.id >= BLOCK_ID);
  const keys = [];
  const rows = new Map(sorted.map((body) => {
    const first = keys.length;
    for (const key of keysOf(ways.get(body) ?? [], body.at)) keys.push(key);
    return [body, [first, keys.length - first]];
  }));
  const words = new Uint32Array(HEAD + houses.length + parts.length * PART_WORDS + blocks.length * BLOCK_WORDS + keys.length * KEY_WORDS);
  const floats = new Float32Array(words.buffer);
  words.set([MAGIC, VERSION, sumOf(pieces, houses, { ground: scene.ground, cars }), houses.length, parts.length, blocks.length, keys.length, 0]);
  words.set(houses, HEAD);
  let at = HEAD + houses.length;
  for (const body of parts) {
    words.set([body.id, ...rows.get(body)], at);
    at += PART_WORDS;
  }
  for (const body of blocks) {
    const { lump } = body;
    words.set(rows.get(body), at);
    floats[at + 2] = body.front;
    words.set([lump.row, lump.slab ? 1 : 0, lump.index], at + 3);
    floats.set([lump.look, ...body.at, ...body.home, ...lump.size, ...lump.color, ...lump.paint], at + 6);
    at += BLOCK_WORDS;
  }
  for (const key of keys) {
    words.set(key, at);
    at += KEY_WORDS;
  }
  return new Uint8Array(words.buffer);
}
