// npm run bake -- [--house=<id>] [--near=<x,z,r>] [--out=<file>]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parkedCars } from '../src/cars/cars.js';
import { hanging } from './fall/hang.mjs';
import { fileOf } from './fall/keys.mjs';
import { groupsOf, sceneFor, sceneOf } from './fall/scene.mjs';
import { simulate } from './fall/simulate.mjs';
import { buildTown, lumpsOfTown } from './fall/town.mjs';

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

export function bake(options = {}, { say = () => {} } = {}) {
  const town = buildTown(chooserOf(options));
  const scene = sceneOf(town, lumpsOfTown(town.buildings, town.chosen));
  const ways = new Map();
  const stats = { seconds: 0, ran: 0, dropped: 0 };
  const groups = groupsOf(town.chosen);
  groups.forEach((group, n) => {
    const one = simulate(sceneFor(town, scene, group));
    for (const [body, way] of one.ways) ways.set(body, way);
    stats.seconds += one.stats.seconds;
    stats.ran = Math.max(stats.ran, one.stats.ran);
    stats.dropped += one.stats.dropped;
    say(`group ${n + 1} of ${groups.length} (houses ${group.map((b) => b.id).join(', ')}): ${one.ways.size} bodies, ${one.stats.ran.toFixed(1)} s in ${one.stats.seconds.toFixed(1)} s`);
  });
  const houses = town.chosen.map((b) => b.id);
  const bytes = fileOf(scene, ways, { houses, pieces: town.pieces.list, cars: parkedCars(town.buildings) });
  return { town, scene, ways, stats, bytes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { house: { type: 'string' }, near: { type: 'string' }, out: { type: 'string' } } });
  const out = resolve(values.out ?? fileURLToPath(new URL('../public/fall.bin', import.meta.url)));
  const started = performance.now();
  const { scene, ways, stats, bytes } = bake(values, { say: (line) => console.log(line) });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, bytes);
  const held = hanging(scene, ways).length;
  console.log(`${scene.houses.size} houses, ${scene.bodies.length} bodies, ${stats.ran.toFixed(1)} s simulated in ${stats.seconds.toFixed(1)} s, ${((performance.now() - started) / 1000).toFixed(1)} s in all`);
  console.log(`${stats.dropped} set down after the run, ${held} left hanging`);
  console.log(`${bytes.length} bytes, ${(bytes.length / scene.bodies.length).toFixed(0)} a body, written to ${out}`);
}
