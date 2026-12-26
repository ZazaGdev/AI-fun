import { WIND } from '../cloud/grid.js';
import { HIT } from '../ground/height.js';
import { clamp, randomFrom } from '../ground/noise.js';
import { surfaceAt } from './crater.js';
import { GRAVITY, jetAt } from './jets.js';
import { speedFor } from './thrown.js';

export const TRAILS = {
  most: 100, points: 24, back: 5, thin: [5, 9], sink: [0.2, 0.8], stone: 0.6,
  // A stone has shed its loose earth on the way up, so only a few crumbling clods leave dust on the way down.
  gives: [4, 7], fade: 1.5,
  crumbling: 30, falls: 8.5, clear: 70, apart: 18, stretches: 3, stretch: [0.35, 1.2], gap: [0.7, 2], crumbWide: [2.5, 4], crumbThin: [3.5, 6], crumbPoints: 12,
  kickOver: 0.8, kicks: [4, 6], kickPoints: 8, kickBack: 2.5, kickThin: [1.1, 1.5],
  ribbons: 450,
  // Far bends on a ribbon of few points make sharp zigzags. A small kick with much sun on it reads as a flame.
  torn: { bend: 8, grain: 1, sun: 0.11, spread: 4, holes: 0.34 },
  // Its stretches are its gaps already: with holes in them as well, one near the eye falls apart into round puffs.
  clumped: { bend: 1.5, grain: 0.75, sun: 0.07, spread: 4, holes: 0.16 },
  kicked: { bend: 0.4, grain: 0.3, sun: 0.025, spread: 0.9, holes: 0.34 },
};
const SETTLED = 60;
const KICK_DRAG = 1.5;
// Half under the ground the ribbon is cut away there.
const KICK_OVER_GROUND = 0.5;
// Far apart in width and strength: many alike side by side look like combed hair.
const WEIGHTS = [
  { share: 0.2, wide: [6, 9], strength: [0.85, 1] },
  { share: 0.6, wide: [3, 5.5], strength: [0.4, 0.7] },
  { share: 1, wide: [1.8, 3.5], strength: [0.12, 0.28] },
];

const ground = (x, z) => surfaceAt(x, z, SETTLED);
const between = (random, [from, to]) => from + (to - from) * random();

export const paired = (...sets) => sets.flatMap(({ pieces, flights }) => pieces.map((piece, i) => ({ piece, flight: flights[i] })));

const climbOf = ({ speed, drag, start, lands }) => Math.min(Math.log1p(Math.max(0, speed[1]) * drag / GRAVITY) / drag, lands - start);

const apexOf = (flight) => jetAt(flight, climbOf(flight)).at[1] - flight.from[1];

const fromHit = ({ centre }) => Math.hypot(centre[0] - HIT.x, centre[2] - HIT.z);

const larger = ({ kind, size }) => kind === 'ray' || kind === 'block' || kind === 'heavy' || (kind === 'stone' && size > TRAILS.stone);

const throwsKick = ({ kind, size }) => kind !== 'slab' && size > TRAILS.kickOver;

function ribbon(of) {
  const end = jetAt(of, of.lands - of.start).at;
  return { ...of, way: Math.max(0.1, Math.hypot(end[0] - of.from[0], end[2] - of.from[2])) };
}

const common = (piece, { from, speed, drag, start, lands }) => ({
  piece, from, speed, drag, start, lands, floor: [ground(from[0], from[2]), ground(piece.centre[0], piece.centre[2])],
});

function trailOf(random, { piece, flight }) {
  const pick = random();
  const { wide, strength } = WEIGHTS.find(({ share }) => pick < share);
  return ribbon({
    ...common(piece, flight), kind: 'trail', begin: flight.start, stop: flight.start + between(random, TRAILS.gives), ramp: [0, TRAILS.fade],
    back: TRAILS.back, thin: between(random, TRAILS.thin), sink: between(random, TRAILS.sink),
    narrow: clamp(piece.size * 0.7, 0.3, 1), wide: between(random, wide), strength: between(random, strength), points: TRAILS.points, ...TRAILS.torn,
  });
}

// Short stretches with long gaps between them, because one long line on the way down reads as rain.
function stretchesOf(random, { piece, flight }) {
  const wide = between(random, TRAILS.crumbWide);
  const strength = 0.7 + random() * 0.3;
  const stretches = [];
  let begin = flight.start + climbOf(flight) - 1 + random() * 2;
  while (stretches.length < TRAILS.stretches && begin < flight.lands - TRAILS.stretch[0]) {
    const long = between(random, TRAILS.stretch);
    stretches.push(ribbon({
      ...common(piece, flight), kind: 'crumb', begin, stop: Math.min(flight.lands, begin + long), ramp: [long * 0.25, long * 0.45],
      back: TRAILS.back, thin: between(random, TRAILS.crumbThin), sink: between(random, TRAILS.sink),
      narrow: wide * between(random, [0.6, 0.8]), wide: wide * between(random, [0.9, 1.2]), strength: strength * between(random, [0.6, 1]),
      points: TRAILS.crumbPoints, ...TRAILS.clumped,
    }));
    begin += long + between(random, TRAILS.gap);
  }
  return stretches;
}

function crumblingOf(random, flying) {
  const chosen = [];
  const late = flying.filter(({ piece, flight }) => larger(piece) && flight.lands > TRAILS.falls && fromHit(piece) > TRAILS.clear)
    .map((one) => ({ one, key: random() })).sort((a, b) => a.key - b.key);
  for (const { one } of late) {
    if (chosen.length >= TRAILS.crumbling) break;
    const [x, , z] = one.piece.centre;
    if (chosen.every(({ piece }) => Math.hypot(piece.centre[0] - x, piece.centre[2] - z) >= TRAILS.apart)) chosen.push(one);
  }
  return chosen.flatMap((one) => stretchesOf(random, one));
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
      begin: flight.lands, stop: flight.lands + tau + 1, ramp: [0, 0],
      back: TRAILS.kickBack, thin: between(random, TRAILS.kickThin), sink: 0.15,
      narrow: 0.3 + piece.size * 0.15, wide: 1.2 + random() * 1.8 + Math.min(1.5, piece.size) * 0.5, strength: 0.4 + random() * 0.6,
      floor: [from[1], to[1]], points: TRAILS.kickPoints, ...TRAILS.kicked,
    });
  });
}

export function drawnTrails(thrown, seed = 5474) {
  const random = randomFrom(seed);
  const flying = thrown.filter(({ flight }) => flight.mode === 'fly');
  const reach = ({ piece, flight }) => fromHit(piece) + apexOf(flight);
  const trails = flying.filter(({ piece }) => larger(piece))
    .map((one) => ({ one, far: reach(one) })).sort((a, b) => b.far - a.far)
    .slice(0, TRAILS.most).map(({ one }) => trailOf(random, one));
  const ribbons = [...trails, ...crumblingOf(random, flying)];
  // The big ones outside the cloud first, because a kick inside it is not seen.
  const landing = flying.filter(({ piece }) => throwsKick(piece))
    .map((one) => ({ one, seen: one.piece.size * clamp((fromHit(one.piece) - 30) / 50, 0.05, 1) })).sort((a, b) => b.seen - a.seen);
  for (const { one } of landing) {
    const kick = kickOf(random, one);
    if (ribbons.length + kick.length > TRAILS.ribbons) break;
    ribbons.push(...kick);
  }
  return ribbons;
}

export function spanOf({ begin, stop, lands, back, thin }, since) {
  const last = Math.min(lands, stop);
  if (since < begin || since - last >= thin) return null;
  const head = Math.min(since, last);
  return { head, tail: Math.max(begin, head - back) };
}

const eased = (from, to, at) => {
  const k = clamp((at - from) / Math.max(1e-3, to - from), 0, 1);
  return k * k * (3 - 2 * k);
};

// A copy is in the vertex stage (city/trails.js), because the tests cannot run a shader: change both together.
export const givenAt = ({ begin, stop, ramp }, born) => eased(begin - 0.01, begin + ramp[0], born) * (1 - eased(stop - ramp[1], stop, born));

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
