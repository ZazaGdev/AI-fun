import { WIND } from '../cloud/grid.js';
import { HIT } from '../ground/height.js';
import { clamp, randomFrom } from '../ground/noise.js';
import { surfaceAt } from './crater.js';
import { GRAVITY, jetAt } from './jets.js';
import { speedFor } from './thrown.js';

export const TRAILS = {
  most: 150, points: 24, back: 5, thin: [5, 9], sink: [0.2, 0.8], wide: [3, 6], stone: 0.6,
  kickOver: 0.8, kicks: [5, 8], kickPoints: 8, kickBack: 2.5, kickThin: [1.1, 1.5],
};
const SETTLED = 60;
const KICK_DRAG = 1.5;
const KICK_OVER_GROUND = 0.25;

const ground = (x, z) => surfaceAt(x, z, SETTLED);
const between = (random, [from, to]) => from + (to - from) * random();

export const paired = (...sets) => sets.flatMap(({ pieces, flights }) => pieces.map((piece, i) => ({ piece, flight: flights[i] })));

function apexOf({ from, speed, drag, start, lands }) {
  const up = Math.log1p(Math.max(0, speed[1]) * drag / GRAVITY) / drag;
  return jetAt({ from, speed, drag }, Math.min(up, lands - start)).at[1] - from[1];
}

const larger = ({ kind, size }) => kind === 'ray' || kind === 'block' || kind === 'heavy' || (kind === 'stone' && size > TRAILS.stone);

function ribbon(of) {
  const end = jetAt(of, of.lands - of.start).at;
  return { ...of, way: Math.max(0.1, Math.hypot(end[0] - of.from[0], end[2] - of.from[2])) };
}

function trailOf(random, { piece, flight }) {
  const { from, speed, drag, start, lands } = flight;
  return ribbon({
    kind: 'trail', piece, from, speed, drag, start, lands,
    back: TRAILS.back, thin: between(random, TRAILS.thin), sink: between(random, TRAILS.sink),
    // Far apart in strength, or all of them together look like the jets of a fountain.
    narrow: clamp(piece.size * 0.7, 0.3, 1), wide: between(random, TRAILS.wide), strength: 0.35 + random() ** 2 * 0.65,
    floor: [ground(from[0], from[2]), ground(piece.centre[0], piece.centre[2])], points: TRAILS.points,
  });
}

function kickOf(random, { piece, flight }) {
  const [x, , z] = piece.centre;
  const from = [x, ground(x, z) + KICK_OVER_GROUND, z];
  const onward = Math.atan2(flight.speed[2], flight.speed[0]);
  const many = TRAILS.kicks[0] + Math.floor(random() * (TRAILS.kicks[1] - TRAILS.kicks[0] + 1));
  return Array.from({ length: many }, () => {
    // Most of them onward with the stone, and uneven all round, or the kick would be a ring.
    const angle = onward + (random() - 0.5) * (random() < 0.7 ? 2.4 : 6.2);
    const out = 1.5 + random() ** 1.5 * 2.5;
    const up = 0.4 + random() * 0.8;
    const tau = Math.sqrt((8 * up) / GRAVITY);
    const [tx, tz] = [x + Math.cos(angle) * out, z + Math.sin(angle) * out];
    const to = [tx, ground(tx, tz) + KICK_OVER_GROUND, tz];
    return ribbon({
      kind: 'kick', piece, from, speed: speedFor(from, to, KICK_DRAG, tau), drag: KICK_DRAG, start: flight.lands, lands: flight.lands + tau,
      back: TRAILS.kickBack, thin: between(random, TRAILS.kickThin), sink: 0.15,
      narrow: 0.3 + piece.size * 0.15, wide: 1 + random() * 0.8 + Math.min(1.5, piece.size) * 0.4, strength: 0.7 + random() * 0.3,
      floor: [from[1], to[1]], points: TRAILS.kickPoints,
    });
  });
}

export function drawnTrails(thrown, seed = 5474) {
  const random = randomFrom(seed);
  const flying = thrown.filter(({ flight }) => flight.mode === 'fly');
  const reach = ({ piece, flight }) => Math.hypot(piece.centre[0] - HIT.x, piece.centre[2] - HIT.z) + apexOf(flight);
  const trails = flying.filter(({ piece }) => larger(piece))
    .map((one) => ({ one, far: reach(one) })).sort((a, b) => b.far - a.far)
    .slice(0, TRAILS.most).map(({ one }) => trailOf(random, one));
  const kicks = flying.filter(({ piece }) => piece.size > TRAILS.kickOver).flatMap((one) => kickOf(random, one));
  return [...trails, ...kicks];
}

export function spanOf({ start, lands, back, thin }, since) {
  if (since < start || since - lands >= thin) return null;
  const head = Math.min(since, lands);
  return { head, tail: Math.max(start, head - back) };
}

// A copy of the vertex stage (city/trails.js) without its wander, because the tests cannot run a shader: change both together.
export function parcelAt(one, born, since) {
  const age = since - born;
  // Grown in over its first second, because the dust leaves the stone with none of the wind's speed.
  const drifted = age < 1 ? (age * age) / 2 : age - 0.5;
  const [x, y, z] = jetAt(one, born - one.start).at;
  const share = clamp(Math.hypot(x - one.from[0], z - one.from[2]) / one.way, 0, 1);
  const floor = one.floor[0] + (one.floor[1] - one.floor[0]) * share;
  return { age, at: [x + WIND[0] * drifted, Math.max(y - one.sink * drifted, Math.min(y, floor)), z + WIND[2] * drifted] };
}

export function pointAt(one, u, since) {
  const span = spanOf(one, since);
  // Closer together at the head, where the ribbon is young and narrow.
  return span && parcelAt(one, span.head - (span.head - span.tail) * u * (0.5 + 0.5 * u), since);
}
