// All numbers of the wave are those of blast/blast.js, so that the fall and the page agree; here are only those of walls.
import { SOUND, AIR_PRESSURE, arrivalAt, durationAt, pressureAt, windAt } from '../../src/blast/blast.js';
import { sidesOf } from '../../src/city/facade.js';
import { HIT } from '../../src/ground/height.js';
import { noise2, randomFrom, smooth } from '../../src/ground/noise.js';
import { materialOf } from '../../src/damage/walls.js';
import { thickOf } from './hulls.mjs';
import { rangeAt } from './scene.mjs';

const DENSITY = { brick: 1800, concrete: 2300, timber: 600 };
// Strength of a wall in kPa, the least and what patches add to it.
const HOLDS = [5, 10];
// A wall pushed with the whole impulse far out reads as a spray and not as a house coming down, so the numbers are bent
// by eye, within the factor of two the plan allows: whole where a house is thrown, halved where it should be pushed over.
export const bentAt = (r) => 1 - 0.5 * Math.min(1, Math.max(0, (r - 50) / 110));
// Timber boards pushed with their own light mass go up like playing cards.
const HEFT = DENSITY.brick * 0.22;
export const BOARDS = new Set(['shard', 'column', 'roof']);
const FASTEST = 25;
export const LET_GO = 1.5;
const INSIDE = new Set(['furniture', 'block']);
const LOOSE = new Set(['cloth', 'dish', 'awning', 'cable', 'pipe', 'sign', 'cooler', 'shutter', 'trim', 'fittings', 'railing', 'door', 'door frame', 'glass', 'shopfront']);
const CARRIED = new Set(['lid', 'tank']);
const SLAB = 0.16;
const ROOF_RUNS = 45;

// Rankine-Hugoniot: what a wall that faces the wave gets.
export const reflected = (p) => (2 * p * (7 * AIR_PRESSURE + 4 * p)) / (7 * AIR_PRESSURE + p);

const unit = (x, y, z) => {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
};

const isTop = (body, b) => body.kind === 'lid' && body.level !== null && body.level > b.ground + b.height - 1.5;

function pressedDown(body, b, { r, dx, dz, front, still, random }) {
  const [x, , z] = body.middle;
  const patch = 0.5 + 0.5 * noise2(x / 2.6, z / 2.6, b.id * 7 + 1);
  const push = pressureAt(r);
  const strength = HOLDS[0] + HOLDS[1] * patch;
  if (push <= strength) return still;
  const mass = body.truly / Math.max(1, (body.high[0] - body.low[0]) * (body.high[2] - body.low[2]));
  const after = Math.min(0.3, Math.sqrt((2 * SLAB * mass) / ((push - strength) * 1000)));
  const speed = Math.min(FASTEST, (bentAt(r) * 0.32 * (push - strength) * 1000 * durationAt(r)) / mass);
  const deep = Math.abs(dx) * (b.x1 - b.x0) + Math.abs(dz) * (b.z1 - b.z0);
  const inward = (x - (b.x0 + b.x1) / 2) * dx + (z - (b.z0 + b.z1) / 2) * dz + deep / 2;
  // The wave itself crosses a roof in a twentieth of a second, too short to be seen running: bent by eye.
  const late = Math.max(0, inward + 3 * (patch - 0.5)) / ROOF_RUNS;
  // Waits its turn though the walls under it are gone, or every patch would drop in the same moment.
  return {
    holds: true,
    releaseAt: front + late + after,
    speed: [dx * speed * 0.15, -speed, dz * speed * 0.15],
    spin: [-dz * 0.5 + (random() - 0.5) * 0.4, (random() - 0.5) * 0.4, dx * 0.5 + (random() - 0.5) * 0.4],
  };
}

export function pushOf(body, b) {
  const random = randomFrom(body.id * 2654435761 + 11);
  const [x, y, z] = body.middle;
  const r = rangeAt(x, z);
  const [dx, , dz] = unit(x - HIT.x, 0, z - HIT.z);
  const front = body.front;
  const still = { releaseAt: front + LET_GO, speed: [0, 0, 0], spin: [(random() - 0.5) * 0.6, (random() - 0.5) * 0.6, (random() - 0.5) * 0.6] };
  if (isTop(body, b)) return pressedDown(body, b, { r, dx, dz, front, still, random });
  if (CARRIED.has(body.kind)) return still;
  if (INSIDE.has(body.kind)) {
    const gust = Math.min(3, 0.12 * windAt(r, arrivalAt(r) + 0.001)) * random();
    return { releaseAt: front + 0.1 + 0.2 * random(), speed: [dx * gust, 0, dz * gust], spin: [0, 0, 0] };
  }
  const side = body.on ? sidesOf(b)[body.on[0]] : null;
  const patch = 0.5 + 0.5 * noise2((x + z) / 2.6, y / 2.2, b.id * 7 + 1);
  if (LOOSE.has(body.kind)) {
    const gust = Math.min(18, bentAt(r) * windAt(r, arrivalAt(r) + 0.001)) * (0.5 + 0.8 * random());
    return { releaseAt: front + 0.01 + 0.08 * patch, speed: [dx * gust, (random() - 0.3) * gust * 0.4, dz * gust], spin: [(random() - 0.5) * 6, (random() - 0.5) * 6, (random() - 0.5) * 6] };
  }
  const facing = side ? side.n[0] * dx + side.n[1] * dz : 0;
  const p = pressureAt(r);
  const near = facing < -0.35, far = facing > 0.35;
  const push = near ? reflected(p) : far ? 0.6 * p : p;
  const depth = Math.abs(dx) * (b.x1 - b.x0) + Math.abs(dz) * (b.z1 - b.z0);
  // The wave has to go round and through the house before it meets the far wall.
  const late = far ? depth / SOUND + 0.02 : near ? 0 : depth / (2 * SOUND);
  const strength = HOLDS[0] + HOLDS[1] * patch;
  if (push <= strength) return still;
  const roof = body.kind === 'roof';
  const thick = roof ? 0.15 : thickOf(b);
  const mass = roof ? Math.max(14, body.truly / Math.max(1, (body.high[0] - body.low[0]) * (body.high[2] - body.low[2]))) : DENSITY[materialOf(b)] * thick;
  const after = Math.min(0.3, Math.sqrt((2 * thick * mass) / ((push - strength) * 1000)));
  let speed = Math.min(FASTEST, (bentAt(r) * 0.32 * (push - strength) * 1000 * durationAt(r)) / Math.max(mass, HEFT));
  speed *= 0.75 + 0.5 * (0.5 + 0.5 * noise2(x / 3.4, (z + y) / 3.4, b.id * 7 + 3));
  const torn = b.fate.ring === 'torn';
  const foot = torn ? b.fate.standsTo(Math.min(b.x1 - 0.1, Math.max(b.x0 + 0.1, x)), Math.min(b.z1 - 0.1, Math.max(b.z0 + 0.1, z))) : 0;
  const high = Math.max(0, y - b.ground - foot);
  // A wall goes over like a gate on its hinge, about its foot or the stump that stays.
  speed *= 0.3 + 0.7 * smooth(0, torn ? 3.5 : 5, high);
  let [vx, vy, vz] = [dx, (random() - 0.5) * 0.2, dz];
  if (side) {
    const [nx, nz] = side.n;
    // In through the walls the wave meets or passes, out through the one behind.
    const inward = near ? 0.25 : far ? -0.15 : 0.6;
    [vx, vz] = [dx * (1 - Math.abs(inward)) - nx * inward, dz * (1 - Math.abs(inward)) - nz * inward];
  }
  // The slope toward the hit is pressed down and the one behind sucked off.
  if (roof) vy = (body.middle[0] - (b.x0 + b.x1) / 2) * dx + (body.middle[2] - (b.z0 + b.z1) / 2) * dz > 0 ? 0.45 : -0.3;
  [vx, vy, vz] = unit(vx, vy, vz);
  const turn = Math.min(4, speed / Math.max(2, high + 1));
  return {
    releaseAt: front + late + after,
    speed: [vx * speed, vy * speed, vz * speed],
    spin: [vz * turn + (random() - 0.5) * 1.2, (random() - 0.5) * 1.2, -vx * turn + (random() - 0.5) * 1.2],
  };
}
