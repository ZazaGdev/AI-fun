import { fateOf } from '../damage/fate.js';
import { HIT } from '../ground/height.js';
import { clamp, randomFrom } from '../ground/noise.js';
import { HIT_POINT } from '../event/script.js';
import { CRATER, craterFinal, surfaceAt } from './crater.js';
import { GRAVITY, jetAt, jetBundles } from './jets.js';

export const THROWN = { starts: 0.6, lands: [2.2, 14], fastest: 95 };
// Pieces of a house are still coming down for a while after the wave has reached it.
const COLLAPSE = 1.5;
const ROOF = 1.8;
const FAR_PITCH = 0.21;

// Linear and not by the square of the speed, because only that has a closed form: a stone of 1 m hardly slows, a clod of 0.2 m clearly does.
export const dragOf = (size) => clamp(0.045 / size, 0.015, 0.3);

export const wallsOf = (buildings, far = []) => [
  ...buildings.map((b) => {
    const fate = b.fate ?? fateOf(b, buildings);
    const roof = b.flat || b.family === 'block' ? 0 : ROOF;
    return { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, falls: fate.arrival + COLLAPSE, full: b.ground + b.height + roof, after: (x, z) => b.ground + fate.standsTo(x, z) };
  }),
  ...far.map((h) => ({
    x0: h.x - h.w / 2, x1: h.x + h.w / 2, z0: h.z - h.d / 2, z1: h.z + h.d / 2, falls: Infinity, full: h.y + h.floors * 3 + (h.flat ? 0 : h.w * FAR_PITCH),
  })),
];

const wayOf = (drag, tau) => (1 - Math.exp(-drag * tau)) / drag;

export const flightAt = (flight, since) => jetAt(flight, clamp(since - flight.start, 0, flight.lands - flight.start));

export function turnAt(flight, since) {
  if (flight.mode === 'fly') {
    const left = Math.max(0, flight.lands - since);
    return flight.spin.map((v) => -v * left);
  }
  if (flight.mode === 'rim') {
    const k = clamp(since / CRATER.grown, 0, 1);
    return flight.spin.map((v) => v * (1 - k) ** 3);
  }
  return [0, 0, 0];
}

export function rotate([x, y, z], [rx, ry, rz]) {
  const angle = Math.hypot(rx, ry, rz);
  if (angle < 1e-9) return [x, y, z];
  const [ax, ay, az] = [rx / angle, ry / angle, rz / angle];
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const along = (ax * x + ay * y + az * z) * (1 - c);
  return [x * c + (ay * z - az * y) * s + ax * along, y * c + (az * x - ax * z) * s + ay * along, z * c + (ax * y - ay * x) * s + az * along];
}

export function grownAt(since, high) {
  const k = clamp(since / CRATER.grown, 0, 1);
  const grown = 1 - (1 - k) ** 3;
  return high > 0 ? grown * (1 + 0.3 * Math.sin(Math.PI * k)) : grown;
}

// A copy of the vertex stage (materials/flying.js), because the tests cannot run a shader: change both together.
export function cornerAt(flight, corner, since) {
  if (since < 0) return null;
  if (flight.mode === 'rim') {
    const out = rotate(corner.map((v, k) => v - flight.centre[k]), turnAt(flight, since)).map((v, k) => v + flight.centre[k]);
    out[1] += flight.high * (grownAt(since, flight.high) - 1);
    return out;
  }
  if (since >= flight.lands) return [...corner];
  if (flight.mode === 'skirt' || since < flight.start) return null;
  const { at } = flightAt(flight, since);
  return rotate(corner.map((v, k) => v - flight.centre[k]), turnAt(flight, since)).map((v, k) => v + at[k]);
}

export function speedFor(from, to, drag, tau) {
  const way = wayOf(drag, tau);
  const fall = GRAVITY / drag;
  return [(to[0] - from[0]) / way, (to[1] - from[1] + fall * tau) / way - fall, (to[2] - from[2]) / way];
}

// The path in plan is a straight line and the height only ever bends downward, so a wall can only be met where the path
// enters its footprint or leaves it.
function hitsWall(walls, { from, speed, drag, start, lands }, to, room) {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  const wayAll = wayOf(drag, lands - start);
  for (const wall of walls) {
    let [u0, u1] = [0, 1];
    for (const [a, d, low, high] of [[from[0], dx, wall.x0 - room, wall.x1 + room], [from[2], dz, wall.z0 - room, wall.z1 + room]]) {
      if (Math.abs(d) < 1e-9) {
        if (a <= low || a >= high) u1 = -1;
        continue;
      }
      const [p, q] = [(low - a) / d, (high - a) / d];
      u0 = Math.max(u0, Math.min(p, q));
      u1 = Math.min(u1, Math.max(p, q));
    }
    if (u1 <= u0) continue;
    const taus = [u0, u1].map((u) => -Math.log(Math.max(1e-9, 1 - drag * u * wayAll)) / drag);
    const fallen = start + taus[0] >= wall.falls;
    for (const tau of [...taus, (taus[0] + taus[1]) / 2]) {
      const { at } = jetAt({ from, speed, drag }, tau);
      const top = fallen ? wall.after(clamp(at[0], wall.x0, wall.x1), clamp(at[2], wall.z0, wall.z1)) : wall.full;
      if (at[1] - room < top) return true;
    }
  }
  return false;
}

function hitsGround(flight) {
  const long = flight.lands - flight.start;
  for (let k = 1; k < 24; k++) {
    const tau = (long * k) / 24;
    const { at } = jetAt(flight, tau);
    if (at[1] < surfaceAt(at[0], at[2], flight.start + tau)) return true;
  }
  return false;
}

const turnTo = (angle, goal) => Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle));

function fly(random, bundles, walls, { centre, size }) {
  const out = Math.atan2(centre[2] - HIT.z, centre[0] - HIT.x);
  const reach = Math.hypot(centre[0] - HIT.x, centre[2] - HIT.z);
  const off = bundles.map((b) => turnTo(out, b)).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
  const bundled = Math.exp(-((off / 0.2) ** 2));
  const drag = dragOf(size);
  const [first, last] = THROWN.lands;
  const rate = ((1.5 + random() * 5) / Math.sqrt(Math.max(size, 0.25))) * (random() < 0.5 ? -1 : 1);
  const axis = [random() - 0.5, random() - 0.5, random() - 0.5];
  const long = Math.hypot(...axis) || 1;
  const spin = axis.map((v) => (v / long) * rate);
  const start = random() * random() * THROWN.starts;
  const chance = random() ** 1.3;
  let best = null;
  for (let tries = 0; tries < 8; tries++) {
    const angle = out + off * bundled * 0.7 + (random() - 0.5) * 0.3;
    const ring = Math.min(reach * 0.7, 2 + random() * 13);
    const from = [HIT.x + Math.cos(angle) * ring, HIT_POINT[1] + 0.8 + random() * 2, HIT.z + Math.sin(angle) * ring];
    const away = Math.hypot(centre[0] - from[0], centre[2] - from[2]);
    // The farther and higher ones later, and those in a bundle of the jets go higher than those in its gaps.
    let lands = clamp(first + away * 0.047 + chance * 7 + bundled * 2.5, first, last);
    let flight = null;
    for (; lands <= last + 1e-9; lands += 0.6) {
      const speed = speedFor(from, centre, drag, lands - start);
      if (Math.hypot(...speed) > THROWN.fastest) break;
      flight = { mode: 'fly', from, speed, drag, start, lands, spin, centre };
      if (!hitsWall(walls, flight, centre, size / 2) && !hitsGround(flight)) return flight;
      best ??= flight;
    }
    while (!flight && lands > first) {
      lands -= 0.5;
      const speed = speedFor(from, centre, drag, lands - start);
      if (Math.hypot(...speed) <= THROWN.fastest) best ??= { mode: 'fly', from, speed, drag, start, lands, spin, centre };
    }
  }
  return { ...best, blocked: true };
}

export function throwPieces(pieces, walls, seed = 93) {
  const random = randomFrom(seed);
  const bundles = jetBundles();
  return pieces.map((piece) => {
    if (piece.stuck) {
      const away = Math.atan2(piece.z - HIT.z, piece.x - HIT.x);
      const tangent = [-Math.sin(away), 0, Math.cos(away)];
      return { mode: 'rim', centre: piece.centre, high: craterFinal(piece.centre[0], piece.centre[2]), spin: tangent.map((v) => v * piece.lift) };
    }
    return fly(random, bundles, walls, piece);
  });
}
