// npm run bake -- [--house=<id>] [--near=<x,z,r>] [--out=<file>] [--processes=<1 to 3>]
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parkedCars } from '../src/cars/cars.js';
import { hanging } from './fall/hang.mjs';
import { keyedOf, packFile } from './fall/keys.mjs';
import { processesOf, serve, spread } from './fall/pool.mjs';
import { groupsOf, sceneFor, sceneOf } from './fall/scene.mjs';
import { simulate } from './fall/simulate.mjs';
import { buildTown, lumpsOfTown } from './fall/town.mjs';

const SELF = fileURLToPath(import.meta.url);
// A group knows nothing of another's rubble, and at the 10 m the jobs of clips.mjs have, the heaps of two groups lay in
// each other in the streets.
const REACH = 20;
// A group of fewer bodies than this is through before anyone would ask after it.
const LONG = 5000;
// Or one line would name every house of the town.
const NAMED = 8;

export function chooserOf({ house, near }) {
  if (house) {
    const ids = house.split(',').map(Number);
    return (ruins) => ruins.filter((b) => ids.includes(b.id));
  }
  if (!near) return null;
  const [x, z, r] = near.split(',').map(Number);
  if (![x, z, r].every(Number.isFinite)) throw new Error(`--near=${near} is not three numbers: give it as --near=x,z,r, such as --near=100,-140,30.`);
  return (ruins) => ruins.filter((b) => Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - z) < r);
}

function setUp(options) {
  const town = buildTown(chooserOf(options));
  const scene = sceneOf(town, lumpsOfTown(town.buildings, town.chosen));
  return { town, scene, groups: groupsOf(town.chosen, REACH) };
}

const housesOf = (group) => (group.length > NAMED
  ? `${group.length} houses from ${group[0].id} to ${group.at(-1).id}`
  : `houses ${group.map((b) => b.id).join(', ')}`);

// Keys go back and not the ways, or one process would hold every way of the town at once.
function bakerOf({ town, scene, groups }, say) {
  return (n) => {
    const started = performance.now();
    const one = sceneFor(town, scene, groups[n]);
    const tell = one.bodies.length > LONG ? (line) => say(`${housesOf(groups[n])}: ${line}`) : () => {};
    const { ways, stats } = simulate(one, { say: tell });
    const keyed = keyedOf(one.bodies, ways);
    tell(`made into keys, ${((performance.now() - started) / 1000).toFixed(0)} s since it began`);
    return {
      entries: one.bodies.map((body) => [body.id, keyed.get(body).keys, keyed.get(body).host?.id ?? null]),
      stats,
      held: hanging(one, ways).length,
      seconds: (performance.now() - started) / 1000,
      memory: process.resourceUsage().maxRSS / 1024 ** 2,
    };
  };
}

export async function bake(options = {}, { say = () => {} } = {}) {
  const processes = processesOf(options.processes);
  const set = setUp(options);
  const { town, scene, groups } = set;
  const byId = new Map(scene.bodies.map((body) => [body.id, body]));
  const count = new Map(town.chosen.map((b) => [b.id, 0]));
  for (const body of scene.bodies) count.set(body.house, count.get(body.house) + 1);
  const sizes = groups.map((group) => group.reduce((sum, b) => sum + count.get(b.id), 0));
  // The largest first, or it would be left to run alone at the end.
  const order = groups.map((_, n) => n).sort((a, b) => sizes[b] - sizes[a]);
  const names = (n) => `the group of ${housesOf(groups[n])}`;
  const keyed = new Map();
  const stats = { seconds: 0, ran: 0, dropped: 0, stopped: [] };
  const done = { groups: new Set(), bodies: 0, seconds: 0 };
  let held = 0;
  say(`${town.chosen.length} houses, ${scene.bodies.length} bodies in ${groups.length} group${groups.length > 1 ? 's' : ''}`);
  await spread(order, {
    processes,
    here: bakerOf(set, say),
    script: SELF,
    args: [...Object.entries({ house: options.house, near: options.near }).filter(([, v]) => v).map(([k, v]) => `--${k}=${v}`), '--child'],
    nameOf: names,
    onDone(n, one) {
      for (const [id, keys, host] of one.entries) keyed.set(byId.get(id), { keys, host: host === null ? null : byId.get(host) });
      stats.seconds += one.stats.seconds;
      stats.ran = Math.max(stats.ran, one.stats.ran);
      stats.dropped += one.stats.dropped;
      stats.stopped.push(...one.stats.stopped);
      held += one.held;
      done.groups.add(n);
      done.bodies += sizes[n];
      done.seconds += one.seconds;
      const left = ((scene.bodies.length - done.bodies) * done.seconds) / done.bodies / Math.min(processes, groups.length);
      // By the rate of the short groups a long one would look far shorter than it is: it says for itself how it gets on.
      const unknown = done.groups.size === groups.length || sizes.some((size, k) => size > LONG && !done.groups.has(k));
      const rest = unknown ? '' : `, about ${left < 90 ? `${left.toFixed(0)} s` : `${(left / 60).toFixed(0)} min`} left`;
      say(`group ${done.groups.size} of ${groups.length} (${housesOf(groups[n])}): ${one.entries.length} bodies, ${one.stats.ran.toFixed(1)} s in ${one.stats.seconds.toFixed(1)} s${rest} (its process has held up to ${one.memory.toFixed(1)} GB)`);
    },
  });
  const houses = town.chosen.map((b) => b.id);
  const bytes = packFile(scene, keyed, { houses, pieces: town.pieces.list, cars: parkedCars(town.buildings) });
  return { town, scene, stats, held, bytes };
}

if (process.argv[1] === SELF) {
  const { values } = parseArgs({ options: { house: { type: 'string' }, near: { type: 'string' }, out: { type: 'string' }, processes: { type: 'string' }, child: { type: 'boolean' } } });
  if (values.child) {
    // Straight to the parent's output: a message to it would wait behind the whole run.
    serve(() => bakerOf(setUp(values), console.log));
  } else {
    const out = resolve(values.out ?? fileURLToPath(new URL('../public/fall.bin', import.meta.url)));
    const started = performance.now();
    const { scene, stats, held, bytes } = await bake(values, { say: (line) => console.log(line) });
    mkdirSync(dirname(out), { recursive: true });
    // Under another name first, so that a bake that is stopped never leaves half a file.
    writeFileSync(`${out}.part`, bytes);
    renameSync(`${out}.part`, out);
    console.log(`${scene.houses.size} houses, ${scene.bodies.length} bodies, ${stats.ran.toFixed(1)} s simulated in ${stats.seconds.toFixed(1)} s, ${((performance.now() - started) / 1000).toFixed(1)} s in all`);
    console.log(`${stats.dropped} set down after the run, ${held} left hanging`);
    if (stats.stopped.length) console.log([`${stats.stopped.length} stopped at the edge of what the file holds:`, ...stats.stopped.slice(0, NAMED)].join('\n'));
    console.log(`${bytes.length} bytes, ${(bytes.length / scene.bodies.length).toFixed(0)} a body, written to ${out}`);
  }
}
