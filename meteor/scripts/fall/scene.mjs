import { GONE_REACH } from '../../src/blast/strike.js';
import { BODIES } from '../../src/cars/body.js';
import { parkedCars } from '../../src/cars/cars.js';
import { sidesOf } from '../../src/city/facade.js';
import { propPlaces } from '../../src/city/street.js';
import { afterGround } from '../../src/damage/rubble-mesh.js';
import { fallsAt } from '../../src/damage/walls.js';
import { HIT, groundHeight } from '../../src/ground/height.js';
import { randomFrom } from '../../src/ground/noise.js';
import { boundsOf, gableOf, hullsOf, levelOf, shrunk, thickOf, volumeOfBounds } from './hulls.mjs';
import { shapePoints } from './town.mjs';

export const BLOCK_ID = 65536;
// Light things fixed to a wall have no body while their wall part holds them.
const RIDERS = new Set(['glass', 'shutter', 'door frame', 'door', 'railing', 'pipe', 'cable', 'sign', 'cooler', 'awning', 'fittings', 'trim', 'shopfront']);
const HOST_REACH = 1.4;
// Heavier or lighter than this for its size is a number meant for something else than a rigid body.
const DENSITY = [25, 2600];
const LEAST_MASS = 3;
const BLOCK_DENSITY = [1800, 1800, 600, 900];
const AROUND = 30;
// Just under the farthest a part is thrown, and short enough that the town does not join into one group.
const REACH = 10;

const boxPoints = (x0, y0, z0, x1, y1, z1) => Float32Array.from([x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].flatMap((z) => [x, y, z]))));

const gapOf = (a, b) => Math.hypot(...[0, 1, 2].map((k) => Math.max(0, a.low[k] - b.high[k], b.low[k] - a.high[k])));

export function worldBounds(at, hulls) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const points of hulls) {
    const own = boundsOf(points);
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k], own.low[k] + at[k]);
      high[k] = Math.max(high[k], own.high[k] + at[k]);
    }
  }
  return { low, high };
}

export const rangeAt = (x, z) => Math.hypot(x - HIT.x, z - HIT.z);

function partBody(part, town) {
  const b = town.buildings[part.building];
  const gable = gableOf(part, town.geometry.get(part.id).at, b);
  const real = gable ? [gable.points] : hullsOf(part, town.geometry.get(part.id).at, b);
  if (!real.length) return null;
  const hulls = real.map((points) => shrunk(points));
  const volume = volumeOfBounds(real);
  // A gable comes with a share of the whole roof's mass, several times what so much wall weighs.
  const mass = Math.max(LEAST_MASS, gable ? gable.mass : Math.min(DENSITY[1] * volume, Math.max(DENSITY[0] * volume, part.mass)));
  const own = worldBounds(part.at, real);
  const middle = own.low.map((v, k) => (v + own.high[k]) / 2);
  const level = part.kind === 'lid' ? levelOf(part, town.geometry.get(part.id).at) : null;
  return { id: part.id, kind: part.kind, house: part.building, on: part.on ?? null, at: [...part.at], home: [0, 0, 0, 1], real, hulls, mass, truly: part.mass, front: Math.min(part.falls, fallsAt(middle)), middle, level: level === null ? null : part.at[1] + level, ...own, host: null };
}

function mount(bodies) {
  const shards = new Map();
  for (const body of bodies) {
    if (body.kind !== 'shard') continue;
    const key = `${body.house} ${body.on?.[0]}`;
    if (!shards.has(key)) shards.set(key, []);
    shards.get(key).push(body);
  }
  for (const body of bodies) {
    if (!RIDERS.has(body.kind) || !body.on) continue;
    let near = HOST_REACH;
    for (const shard of shards.get(`${body.house} ${body.on[0]}`) ?? []) {
      // The nearest by its middle among all that touch, because a box of a long rail touches many.
      const off = gapOf(shard, body) + 0.05 * Math.hypot(...[0, 1, 2].map((k) => shard.middle[k] - body.middle[k]));
      if (off < near) [body.host, near] = [shard, off];
    }
    // A thing goes no later than the wall part it hangs on.
    if (body.host) body.front = Math.min(body.front, body.host.front);
  }
}

const within = (box, x, z) => x >= box.low[0] && x <= box.high[0] && z >= box.low[2] && z <= box.high[2];

function placeBlocks(lumps, town, bodies, ids) {
  const out = [];
  for (const b of town.chosen) {
    const random = randomFrom(b.id * 7919 + 3);
    const mine = bodies.filter((body) => body.house === b.id);
    const floors = [{ top: b.ground, under: null }, ...mine.filter((body) => body.kind === 'lid' && body.level !== null).map((body) => ({ top: body.level + 0.02, under: body }))];
    const roofs = mine.filter((body) => body.kind === 'roof');
    // A room has a floor or a roof over it, or the heap's insides would lie in the open on a flat roof.
    const covered = (floor, x, z) => floors.some((other) => other.top > floor.top + 1.5 && other.under && within(other.under, x, z))
      || roofs.some((roof) => roof.high[1] > floor.top + 1.5 && within(roof, x, z));
    const taken = mine.filter((body) => body.kind !== 'lid' && body.kind !== 'shard' && !body.host).map(({ low, high }) => ({ low, high }));
    const wall = thickOf(b) + 0.04;
    const [x0, x1, z0, z1] = [b.x0 + wall, b.x1 - wall, b.z0 + wall, b.z1 - wall];
    for (const lump of lumps) {
      if (lump.house !== b.id) continue;
      const points = shapePoints(lump);
      for (let tries = 0; tries < 24; tries++) {
        const floor = floors[Math.floor(random() * floors.length)];
        const yaw = random() * Math.PI * 2;
        const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
        const turned = Float32Array.from(points.flatMap(([x, y, z]) => [x * c + z * s, y, z * c - x * s]));
        const own = boundsOf(turned);
        const [wide, deep] = [own.high[0] - own.low[0], own.high[2] - own.low[2]];
        if (wide > x1 - x0 || deep > z1 - z0) continue;
        const x = x0 - own.low[0] + random() * (x1 - x0 - wide), z = z0 - own.low[2] + random() * (z1 - z0 - deep);
        // Uphill the floor of a house lies under the ground, where a block would never be seen or move.
        const terrain = Math.max(...[own.low[0], 0, own.high[0]].flatMap((u) => [own.low[2], 0, own.high[2]].map((w) => afterGround(x + u, z + w))));
        const at = [x, Math.max(floor.top, terrain) - own.low[1] + 0.004, z];
        const box = worldBounds(at, [turned]);
        if (floor.under && !within(floor.under, x, z)) continue;
        if (!covered(floor, x, z)) continue;
        // Under the next floor, or it would start inside it.
        if (floors.some((other) => other.top > floor.top + 0.5 && box.high[1] > other.top - 0.2 && box.low[0] < other.under.high[0] && box.high[0] > other.under.low[0] && box.low[2] < other.under.high[2] && box.high[2] > other.under.low[2])) continue;
        if (taken.some((t) => gapOf(t, box) < 0.02)) continue;
        taken.push(box);
        const volume = volumeOfBounds([turned]) * 0.75;
        out.push({
          id: BLOCK_ID + ids.next++, kind: 'block', house: b.id, on: null, at, home: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
          real: [turned], hulls: [shrunk(turned, 0.008)], mass: Math.max(LEAST_MASS, volume * BLOCK_DENSITY[lump.look % 4]),
          front: fallsAt(at), middle: box.low.map((v, k) => (v + box.high[k]) / 2), ...box, host: null, lump,
        });
        break;
      }
    }
  }
  return out;
}

function stumpsOf(b) {
  const out = [];
  const thick = thickOf(b);
  for (const [which, side] of sidesOf(b).entries()) {
    const [tx, tz] = side.t, [nx, nz] = side.n;
    const [from, to] = which < 2 ? [0, side.long] : [thick, side.long - thick];
    const step = 0.5;
    const count = Math.max(1, Math.round((to - from) / step));
    let run = null;
    const flush = () => {
      if (!run || run.high < 0.15) return;
      const corner = (u, w) => [side.from[0] + tx * u + nx * w, side.from[1] + tz * u + nz * w];
      const [p, q] = [corner(run.from, -0.01), corner(run.to, -thick + 0.01)];
      out.push(boxPoints(Math.min(p[0], q[0]), b.ground - 0.6, Math.min(p[1], q[1]), Math.max(p[0], q[0]), b.ground + run.high - 0.03, Math.max(p[1], q[1])));
    };
    for (let k = 0; k < count; k++) {
      const [u0, u1] = [from + ((to - from) * k) / count, from + ((to - from) * (k + 1)) / count];
      const u = (u0 + u1) / 2;
      const high = b.fate.standsTo(side.from[0] + tx * u - nx * thick / 2, side.from[1] + tz * u - nz * thick / 2);
      if (run && Math.abs(high - run.high) < 0.2) {
        run.to = u1;
        run.high = Math.min(run.high, high);
      } else {
        flush();
        run = { from: u0, to: u1, high };
      }
    }
    flush();
  }
  return out;
}

function standingOf(town, area) {
  const chosen = new Set(town.chosen.map((b) => b.id));
  const hulls = [];
  const near = (x, z, room = 0) => x > area.x0 - room && x < area.x1 + room && z > area.z0 - room && z < area.z1 + room;
  for (const b of town.buildings) {
    if (!near((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 15)) continue;
    if (!chosen.has(b.id)) {
      // A ruin left out of this run is taken as what will stand of it.
      const high = town.ruins.includes(b) ? 1.2 : b.height;
      hulls.push(boxPoints(b.x0, b.foot - 0.3, b.z0, b.x1, b.ground + high, b.z1));
      continue;
    }
    hulls.push(...stumpsOf(b));
    // A plinth takes up the slope behind the front, and the floor of the house lies on it.
    if (b.ground > afterGround((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) - 0.3) hulls.push(boxPoints(b.x0 + 0.02, b.foot - 0.6, b.z0 + 0.02, b.x1 - 0.02, b.ground - 0.005, b.z1 - 0.02));
  }
  for (const car of parkedCars(town.buildings)) {
    if (!near(car.x, car.z) || rangeAt(car.x, car.z) < GONE_REACH) continue;
    const { long, wide } = BODIES[car.body];
    const [s, c] = [Math.sin(car.yaw), Math.cos(car.yaw)];
    const y = groundHeight(car.x, car.z);
    hulls.push(Float32Array.from([-wide / 2, wide / 2].flatMap((x) => [0, 1.45].flatMap((h) => [-long / 2, long / 2].flatMap((z) => [car.x + x * c + z * s, y + h, car.z + z * c - x * s])))));
  }
  for (const p of propPlaces(town.buildings)) {
    if ((p.kind !== 'tree' && p.kind !== 'plane') || !near(p.x, p.z)) continue;
    const y = groundHeight(p.x, p.z);
    hulls.push(boxPoints(p.x - 0.14, y, p.z - 0.14, p.x + 0.14, y + 4, p.z + 0.14));
  }
  return hulls;
}

const areaOf = (chosen) => ({
  x0: Math.min(...chosen.map((b) => b.x0)) - AROUND, x1: Math.max(...chosen.map((b) => b.x1)) + AROUND,
  z0: Math.min(...chosen.map((b) => b.z0)) - AROUND, z1: Math.max(...chosen.map((b) => b.z1)) + AROUND,
});

const apartBy = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));

// Houses whose rubble can meet are simulated together, and the rest after one another, or one run would hold the town.
export function groupsOf(houses, reach = REACH) {
  const left = new Set(houses);
  const out = [];
  for (const first of houses) {
    if (!left.delete(first)) continue;
    const group = [first];
    for (let k = 0; k < group.length; k++) {
      for (const other of left) {
        if (apartBy(group[k], other) >= reach) continue;
        left.delete(other);
        group.push(other);
      }
    }
    out.push(group.sort((a, b) => a.id - b.id));
  }
  return out;
}

export function sceneFor(town, scene, chosen) {
  const wanted = new Set(chosen.map((b) => b.id));
  const area = areaOf(chosen);
  return { ...scene, bodies: scene.bodies.filter((body) => wanted.has(body.house)), standing: standingOf({ ...town, chosen }, area), area, houses: new Map(chosen.map((b) => [b.id, b])) };
}

export function sceneOf(town, lumps) {
  const bodies = town.parts.map((part) => partBody(part, town)).filter(Boolean);
  mount(bodies);
  const blocks = placeBlocks(lumps, town, bodies, { next: 0 });
  const all = bodies.concat(blocks);
  const area = areaOf(town.chosen);
  return { bodies: all, standing: standingOf(town, area), area, ground: afterGround, houses: new Map(town.chosen.map((b) => [b.id, b])), left: lumps.length - blocks.length };
}
