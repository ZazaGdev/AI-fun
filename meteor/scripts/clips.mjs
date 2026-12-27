import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parkedCars } from '../src/cars/cars.js';
import { fallsOf, placeOf } from '../src/damage/falling.js';
import { readFall } from '../src/damage/fall-file.js';
import { createRubble } from '../src/damage/rubble.js';
import { afterGround } from '../src/damage/rubble-mesh.js';
import { hanging } from './fall/hang.mjs';
import { nearPairs } from './fall/overlap.mjs';
import { overGround, posed, standingPosed } from './fall/posed.mjs';
import { sceneOf } from './fall/scene.mjs';
import { buildTown, lumpsOfTown } from './fall/town.mjs';

const MOMENTS = [0, 0.3, 0.6, 1, 2, Infinity];
const OVER = [0.02, 0.05, 0.15, 0.4];
const REST = 1000;
const ASKED = 1 / 60;
const MOVED = 0.3;
const LANDED = 0.15;
// Would bend where it meets something, so it is not held to the numbers of what breaks.
const THIN = new Set(['pipe', 'railing', 'cable', 'trim', 'fittings']);

const { values } = parseArgs({ options: { file: { type: 'string' }, why: { type: 'boolean' } } });
const path = values.file ?? fileURLToPath(new URL('../public/fall.bin', import.meta.url));
let file;
try {
  file = readFileSync(path);
} catch {
  throw new Error(`There is no baked fall at ${path}: make one with npm run bake, or name one with --file=<fall.bin>.`);
}
const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
const listed = new Set(new Uint32Array(buffer, 32, new Uint32Array(buffer, 12, 1)[0]));
const town = buildTown((ruins) => ruins.filter((b) => listed.has(b.id)));
const scene = sceneOf(town, lumpsOfTown(town.buildings, town.chosen));
const fall = readFall(buffer, { pieces: town.pieces.list, ground: afterGround, cars: parkedCars(town.buildings) });
const paths = fallsOf(town.pieces.list, town.buildings, createRubble(town.buildings, afterGround));

const { bodies } = scene;
const parts = bodies.filter((body) => body.kind !== 'block');
const standing = standingPosed(scene.standing);
const oldAt = (body, since) => placeOf(paths, body.id, body.at, since);
const newAt = (body, since) => fall.poseAt(body.id, since) ?? [...body.at, 0, 0, 0, 1];

function depthOf(a, b) {
  let depth = 0;
  for (const one of a.shapes) {
    for (const two of b.shapes) {
      const contact = one.contactShape(a.pos, a.rot, two, b.pos, b.rot, 0);
      if (contact) depth = Math.max(depth, -contact.distance);
    }
  }
  return depth;
}

function inside(list, poseOf, since) {
  const items = list.map((body) => {
    const pose = since === 0 ? [...body.at, 0, 0, 0, 1] : poseOf(body, Math.min(since, REST));
    return posed(body.real, pose.slice(0, 3), pose.slice(3));
  });
  const out = [];
  items.forEach((item, i) => {
    const sunk = -overGround(item, afterGround);
    if (sunk > OVER[0]) out.push([i, -1, sunk]);
  });
  const all = items.concat(standing);
  nearPairs(all, (i, j) => {
    const [a, b] = i < j ? [i, j] : [j, i];
    if (a >= list.length || list[a].host === list[b] || list[b]?.host === list[a]) return;
    const depth = depthOf(all[a], all[b]);
    if (depth > OVER[0]) out.push([a, b, depth]);
  });
  return out;
}

const shares = (worst) => OVER.map((over) => `${((100 * worst.filter((d) => d > over).length) / worst.length).toFixed(1)}`.padStart(5)).join(' ');
const worstOf = (count, pairs, list) => {
  const worst = new Float32Array(count);
  for (const [a, b, depth] of pairs) {
    worst[a] = Math.max(worst[a], depth);
    if (b >= 0 && b < list) worst[b] = Math.max(worst[b], depth);
  }
  return worst;
};
const whatIs = (list, n) => (n < 0 ? 'ground' : n < list.length ? list[n].kind : 'standing');

console.log(`${town.chosen.length} houses, ${parts.length} parts and ${bodies.length - parts.length} blocks of the insides`);
console.log('Thin metal (pipes, rails, cables, trim, fittings) and what is in it are on a line of their own.');
console.log(`Share of them more than ${OVER.map((v) => v * 100).join(' / ')} cm inside something, in percent; after ">5 cm in" its share by what it is in.`);
for (const [name, list, poseOf] of [['old paths, parts', parts, oldAt], ['baked, parts', parts, newAt], ['baked, parts and blocks', bodies, newAt]]) {
  console.log(`\n${name}`);
  const home = inside(list, poseOf, 0);
  const atHome = new Set(home.map(([a, b]) => `${a} ${b}`));
  for (const since of MOMENTS) {
    const found = since === 0 ? home : inside(list, poseOf, since).filter(([a, b]) => !atHome.has(`${a} ${b}`));
    const thin = (n) => n >= 0 && n < list.length && THIN.has(list[n].kind);
    const pairs = found.filter(([a, b]) => !thin(a) && !thin(b));
    const among = (metal, of) => {
      const worst = worstOf(list.length, of, list.length);
      return worst.filter((d, i) => THIN.has(list[i].kind) === metal);
    };
    const by = (what) => {
      const of = pairs.filter(([, b]) => (what === 'parts' ? b >= 0 && b < list.length : what === 'ground' ? b < 0 : b >= list.length));
      const solid = among(false, of);
      return `${what} ${((100 * solid.filter((d) => d > OVER[1]).length) / solid.length).toFixed(1)}`;
    };
    const label = since === 0 ? 'at home already' : since === Infinity ? 'at rest, new' : `${since} s, new`;
    console.log(`  ${label.padEnd(16)} ${shares(among(false, pairs))}   >5 cm in: ${['parts', 'ground', 'standing'].map(by).join(', ')}   | thin metal ${shares(among(true, found))}`);
    if (values.why && since === Infinity) {
      const kinds = {};
      for (const [a, b, depth] of found) {
        if (depth <= OVER[1]) continue;
        const key = [list[a].kind, whatIs(list, b)].sort().join('+');
        const row = (kinds[key] ??= [0, 0]);
        row[0]++;
        row[1] = Math.max(row[1], depth);
      }
      console.log(`  pairs over 5 cm at rest: ${Object.entries(kinds).sort((a, b) => b[1][0] - a[1][0]).slice(0, 10).map(([k, [n, d]]) => `${k} ${n} (to ${(d * 100).toFixed(0)} cm)`).join(', ')}`);
    }
  }
}

const half = (times) => (times.length ? [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)].toFixed(2) : '-');
console.log('\nby house: when the front comes, half of the parts have moved 0.3 m, half have landed (seconds after the hit)');
console.log('  house ring  front  | old: moved landed | baked: moved landed');
for (const b of [...town.chosen].sort((p, q) => p.fate.arrival - q.fate.arrival)) {
  const mine = parts.filter((body) => body.house === b.id);
  const cells = [oldAt, newAt].map((poseOf) => {
    const moved = [], landed = [];
    for (const body of mine) {
      const rest = poseOf(body, REST)[1];
      let gone = null, down = 0;
      for (let since = 0; since < 10; since += ASKED) {
        const [x, y, z] = poseOf(body, since);
        if (gone === null && Math.hypot(x - body.at[0], y - body.at[1], z - body.at[2]) > MOVED) gone = since;
        if (Math.abs(y - rest) >= LANDED) down = since + ASKED;
      }
      if (gone !== null) moved.push(gone);
      if (body.at[1] - rest > MOVED) landed.push(down);
    }
    return `${half(moved).padStart(5)} ${half(landed).padStart(6)}`;
  });
  console.log(`  ${String(b.id).padStart(5)} ${b.fate.ring.padEnd(5)} ${b.fate.arrival.toFixed(2)}   |     ${cells[0]}  |       ${cells[1]}`);
}

const ways = new Map(bodies.map((body) => [body, [0, ...newAt(body, REST)]]));
console.log(`\nbodies at rest in the file with nothing under them: ${hanging(scene, ways).length}`);
