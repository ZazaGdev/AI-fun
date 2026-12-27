// node scripts/clips.mjs [--file=<fall.bin>] [--why] [--old] [--processes=<1 to 3>]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parkedCars } from '../src/cars/cars.js';
import { fallsOf, placeOf } from '../src/damage/falling.js';
import { readFall } from '../src/damage/fall-file.js';
import { createRubble } from '../src/damage/rubble.js';
import { afterGround } from '../src/damage/rubble-mesh.js';
import { ROUNDED, hanging } from './fall/hang.mjs';
import { nearPairs } from './fall/overlap.mjs';
import { overGround, posed, standingPosed } from './fall/posed.mjs';
import { processesOf, serve, spread } from './fall/pool.mjs';
import { groupsOf, sceneOf } from './fall/scene.mjs';
import { buildTown, lumpsOfTown } from './fall/town.mjs';

const SELF = fileURLToPath(import.meta.url);
const MOMENTS = [0, 0.3, 0.6, 1, 2, Infinity];
const OVER = [0.02, 0.05, 0.15, 0.4];
const REST = 1000;
const ASKED = 1 / 60;
const MOVED = 0.3;
const LANDED = 0.15;
// Would bend where it meets something, so it is not held to the numbers of what breaks.
const THIN = new Set(['pipe', 'railing', 'cable', 'trim', 'fittings']);
const OPTIONS = { file: { type: 'string' }, why: { type: 'boolean' }, old: { type: 'boolean' }, processes: { type: 'string' }, child: { type: 'boolean' } };
const HANGING = 'hanging';

const pathOf = (values) => values.file ?? fileURLToPath(new URL('../public/fall.bin', import.meta.url));

function setUp(values) {
  const path = pathOf(values);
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
  const groups = groupsOf(town.chosen);
  const groupOf = new Map(groups.flatMap((group, n) => group.map((b) => [b.id, n])));
  const poses = { new: (body, since) => fall.poseAt(body.id, since) ?? [...body.at, 0, 0, 0, 1] };
  if (values.old) {
    const paths = fallsOf(town.pieces.list, town.buildings, createRubble(town.buildings, afterGround));
    poses.old = (body, since) => placeOf(paths, body.id, body.at, since);
  }
  return { town, scene, groups, groupOf, poses, standing: standingPosed(scene.standing) };
}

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

function jobberOf(set) {
  const { town, scene, groups, groupOf, poses, standing } = set;
  const { bodies } = scene;
  const count = bodies.length;
  const cache = new Map();

  function posedAt(name, since) {
    const key = since === 0 ? 'home' : `${name} ${since}`;
    if (!cache.has(key)) cache.set(key, []);
    const items = cache.get(key);
    return (i) => {
      if (i >= count) return standing[i - count];
      if (items[i]) return items[i];
      const body = bodies[i];
      const pose = since === 0 ? [...body.at, 0, 0, 0, 1] : poses[name](body, Math.min(since, REST));
      return (items[i] = posed(body.real, pose.slice(0, 3), pose.slice(3)));
    };
  }

  // A pair across two groups is counted with the lower of them, so that none is missed or counted twice.
  function pairsAt(own, higher, at) {
    const out = [];
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (const i of own) {
      const item = at(i);
      const sunk = -overGround(item, afterGround);
      if (sunk > OVER[0]) out.push([i, -1, sunk]);
      for (let k = 0; k < 3; k++) {
        // Not Math.min: the old formulas give no number for some part, and that would empty the box round the whole group.
        if (item.low[k] < low[k]) low[k] = item.low[k];
        if (item.high[k] > high[k]) high[k] = item.high[k];
      }
    }
    const meets = (i) => {
      const item = at(i);
      return [0, 1, 2].every((k) => item.low[k] <= high[k] && low[k] <= item.high[k]);
    };
    const ids = own.concat(higher.filter(meets), standing.map((_, n) => count + n).filter(meets));
    nearPairs(ids.map(at), (p, q) => {
      if (p >= own.length && q >= own.length) return;
      const [a, b] = ids[p] < ids[q] ? [ids[p], ids[q]] : [ids[q], ids[p]];
      if (a >= count || bodies[a].host === bodies[b] || bodies[b]?.host === bodies[a]) return;
      const depth = depthOf(at(a), at(b));
      if (depth > OVER[0]) out.push([a, b, depth]);
    });
    return out;
  }

  const half = (times) => (times.length ? [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)].toFixed(2) : '-');

  function timesOf(house) {
    const mine = bodies.filter((body) => body.house === house && body.kind !== 'block');
    return Object.keys(poses).sort((a) => (a === 'old' ? -1 : 1)).map((name) => {
      const poseOf = poses[name];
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
  }

  function hung() {
    const ways = new Map(bodies.map((body) => [body, [0, ...poses.new(body, REST)]]));
    return hanging(scene, ways, { slack: ROUNDED }).map(({ body }) => ({ id: body.id, kind: body.kind, house: body.house }));
  }

  return (job) => {
    if (job === HANGING) return hung();
    const own = [], higher = [];
    bodies.forEach((body, i) => {
      const n = groupOf.get(body.house);
      if (n === job) own.push(i);
      else if (n > job) higher.push(i);
    });
    const found = {};
    for (const name of Object.keys(poses)) found[name] = MOMENTS.slice(1).map((since) => pairsAt(own, higher, posedAt(name, since)));
    const home = pairsAt(own, higher, posedAt('new', 0));
    // Or a process would hold the places of every group it has done.
    cache.clear();
    const rows = groups[job].map((b) => [b.id, timesOf(b.id)]);
    return { home, found, rows };
  };
}

export async function countClips(values = {}) {
  const processes = processesOf(values.processes);
  const set = setUp(values);
  const { scene, groups, groupOf, poses } = set;
  const sizes = groups.map(() => 0);
  for (const body of scene.bodies) sizes[groupOf.get(body.house)]++;
  const results = new Map();
  await spread([HANGING, ...groups.map((_, n) => n).sort((a, b) => sizes[b] - sizes[a])], {
    processes,
    here: jobberOf(set),
    script: SELF,
    args: [`--file=${pathOf(values)}`, ...(values.old ? ['--old'] : []), '--child'],
    nameOf: (job) => (job === HANGING ? 'the check for what hangs' : `the group of houses ${groups[job].map((b) => b.id).join(', ')}`),
    onDone: (job, result) => results.set(job, result),
  });
  // In the order of the groups and not of who finished first, or the print would change with the number of processes.
  const done = groups.map((_, n) => results.get(n));
  const found = {};
  for (const name of Object.keys(poses)) found[name] = MOMENTS.slice(1).map((_, k) => done.flatMap((one) => one.found[name][k]));
  return { ...set, home: done.flatMap((one) => one.home), found, rows: new Map(done.flatMap((one) => one.rows)), hung: results.get(HANGING) };
}

function print({ town, scene, groupOf, home, found, rows, hung }, values) {
  const { bodies } = scene;
  const all = bodies.length;
  const parts = bodies.filter((body) => body.kind !== 'block').length;
  const isThin = (n) => n >= 0 && n < all && THIN.has(bodies[n].kind);
  const worstOf = (size, pairs) => {
    const worst = new Float32Array(size);
    for (const [a, b, depth] of pairs) {
      worst[a] = Math.max(worst[a], depth);
      if (b >= 0 && b < size) worst[b] = Math.max(worst[b], depth);
    }
    return worst;
  };
  const among = (metal, size, pairs) => worstOf(size, pairs).filter((_, i) => isThin(i) === metal);
  const countsOf = (worst) => OVER.map((over) => worst.filter((d) => d > over).length);
  const shares = (worst, digits = 1) => countsOf(worst).map((n) => ((100 * n) / worst.length).toFixed(digits).padStart(5)).join(' ');
  const counts = (worst) => `${countsOf(worst).map((n) => String(n).padStart(5)).join(' ')} of ${worst.length}`;
  const atHome = new Set(home.map(([a, b]) => `${a} ${b}`));
  const newAt = (name) => [home, ...found[name].map((pairs) => pairs.filter(([a, b]) => !atHome.has(`${a} ${b}`)))];
  const labelOf = (since) => (since === 0 ? 'at home already' : since === Infinity ? 'at rest, new' : `${since} s, new`).padEnd(16);
  const whatIs = (n) => (n < 0 ? 'ground' : n < all ? bodies[n].kind : 'standing');

  console.log(`${town.chosen.length} houses, ${parts} parts and ${all - parts} blocks of the insides`);
  console.log('Thin metal (pipes, rails, cables, trim, fittings) and what is in it are on a line of their own.');
  console.log(`Share of them more than ${OVER.map((v) => v * 100).join(' / ')} cm inside something, in percent; after ">5 cm in" its share by what it is in.`);
  const tables = [...(found.old ? [['old paths, parts', parts, 'old']] : []), ['baked, parts', parts, 'new'], ['baked, parts and blocks', all, 'new']];
  for (const [title, size, name] of tables) {
    console.log(`\n${title}`);
    newAt(name).forEach((moment, k) => {
      const since = MOMENTS[k];
      const mine = size === all ? moment : moment.filter(([a, b]) => a < size && (b < 0 || b >= all || b < size));
      const pairs = mine.filter(([a, b]) => !isThin(a) && !isThin(b));
      const by = (what) => {
        const of = pairs.filter(([, b]) => (what === 'parts' ? b >= 0 && b < all : what === 'ground' ? b < 0 : b >= all));
        const solid = among(false, size, of);
        return `${what} ${((100 * solid.filter((d) => d > OVER[1]).length) / solid.length).toFixed(1)}`;
      };
      const solid = among(false, size, pairs), thin = among(true, size, mine);
      console.log(`  ${labelOf(since)} ${shares(solid)}   >5 cm in: ${['parts', 'ground', 'standing'].map(by).join(', ')}   | thin metal ${shares(thin)}`);
      console.log(`    count          ${counts(solid)}   | thin metal ${counts(thin)}`);
      if (values.why && since === Infinity) {
        const kinds = {};
        for (const [a, b, depth] of mine) {
          if (depth <= OVER[1]) continue;
          const key = [bodies[a].kind, whatIs(b)].sort().join('+');
          const row = (kinds[key] ??= [0, 0]);
          row[0]++;
          row[1] = Math.max(row[1], depth);
        }
        console.log(`  pairs over 5 cm at rest: ${Object.entries(kinds).sort((a, b) => b[1][0] - a[1][0]).slice(0, 10).map(([k, [n, d]]) => `${k} ${n} (to ${(d * 100).toFixed(0)} cm)`).join(', ')}`);
      }
    });
  }

  console.log('\nbaked, parts and blocks of different groups in each other (share of all of them, in percent)');
  newAt('new').forEach((moment, k) => {
    const across = moment.filter(([a, b]) => b >= 0 && b < all && groupOf.get(bodies[a].house) !== groupOf.get(bodies[b].house));
    const solid = among(false, all, across.filter(([a, b]) => !isThin(a) && !isThin(b))), thin = among(true, all, across);
    console.log(`  ${labelOf(MOMENTS[k])} ${shares(solid, 2)}   | thin metal ${shares(thin, 2)}`);
    console.log(`    count          ${counts(solid)}   | thin metal ${counts(thin)}`);
  });

  console.log('\nby house: when the front comes, half of the parts have moved 0.3 m, half have landed (seconds after the hit)');
  console.log(`  house ring  front  | ${found.old ? 'old: moved landed | ' : ''}baked: moved landed`);
  for (const b of [...town.chosen].sort((p, q) => p.fate.arrival - q.fate.arrival)) {
    const [first, ...rest] = rows.get(b.id);
    console.log(`  ${String(b.id).padStart(5)} ${b.fate.ring.padEnd(5)} ${b.fate.arrival.toFixed(2)}   |     ${[first, ...rest].join('  |       ')}`);
  }

  console.log(`\nbodies at rest in the file with nothing under them: ${hung.length}`);
  if (values.why && hung.length) console.log(`  ${hung.map((one) => `${one.kind} ${one.id} of house ${one.house}`).join(', ')}`);
}

if (process.argv[1] === SELF) {
  const { values } = parseArgs({ options: OPTIONS });
  if (values.child) {
    serve(() => jobberOf(setUp(values)));
  } else {
    const started = performance.now();
    print(await countClips(values), values);
    console.error(`counted in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  }
}
