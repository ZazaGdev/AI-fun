import { hash2, mix, randomFrom } from '../place/noise.js';
import { angleBetween, distanceTo } from './aim.js';
import { DAYS, HAZARDS, KINDS, LENGTHS, PLACE, THROWS, WINDOW } from './numbers.js';

const isHazard = (kind) => HAZARDS.kinds.includes(kind);
// Further off than this, a hazard in front of a fish is no trouble.
const COVERS = 1.9;

export function paceOf(day) {
  const later = Math.min(day, DAYS.last) - 1;
  const speed = DAYS.faster ** later;
  const span = DAYS.last - THROWS.doubleFrom;
  return {
    every: THROWS.every / speed,
    gravity: Math.min(THROWS.gravityMost, THROWS.gravity * speed),
    doubles: day < THROWS.doubleFrom ? 0 : mix(THROWS.doubleFirst, THROWS.doubleShare, (later + 1 - THROWS.doubleFrom) / span),
    hazards: mix(HAZARDS.share, HAZARDS.shareMost, later / (DAYS.last - 1)),
  };
}

export function placeAt(thrown, age) {
  const { start, velocity, gravity } = thrown;
  return [start[0] + velocity[0] * age, start[1] + velocity[1] * age - 0.5 * gravity * age * age, start[2] + velocity[2] * age];
}

// The stream is its own, so that nothing the player does can change what is thrown.
export function planThrows(seed, day, hazards = true) {
  const random = randomFrom(Math.floor(hash2(seed, day, 5484) * 4294967296));
  const between = ([a, b]) => mix(a, b, random());
  const pace = paceOf(day);

  const times = [];
  for (let at = THROWS.first; at <= LENGTHS.fishing - THROWS.lastBefore; at += pace.every) {
    times.push(at);
    if (random() < pace.doubles) times.push(at);
  }
  // A salmon in the place of each, until the boot, the wood and the crab are made to be seen.
  const kinds = chooseKinds(times, day, pace, random).map((kind) => (hazards || !isHazard(kind) ? kind : 'salmon'));

  const throws = [];
  times.forEach((at, index) => {
    const kind = kinds[index];
    const intro = day === 1 && at < THROWS.introLength;
    let thrown;
    for (let attempt = 0; attempt < 60; attempt++) {
      thrown = aimThrow(kind, at, intro, pace, between, random);
      if (!throws.some((other) => covers(thrown, other))) break;
    }
    thrown.id = index + 1;
    throws.push(thrown);
  });
  return throws;
}

function chooseKinds(times, day, pace, random) {
  const kinds = times.map(() => 'salmon');
  const from = day === 1 ? THROWS.introLength : THROWS.first + pace.every;
  const free = (i) => times[i] >= from && !isHazard(kinds[i]) && !isHazard(kinds[i - 1]) && !isHazard(kinds[i + 1]);
  const place = (kind, until) => {
    const open = times.map((_, i) => i).filter((i) => times[i] <= until && free(i));
    if (open.length) kinds[open[Math.floor(random() * open.length)]] = kind;
  };
  const eligible = times.filter((at) => at >= from).length;
  const count = Math.max(HAZARDS.kinds.length, Math.round(pace.hazards * eligible));
  const first = [...HAZARDS.kinds];
  for (let i = first.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [first[i], first[j]] = [first[j], first[i]];
  }
  first.forEach((kind) => place(kind, HAZARDS.seenBy));
  for (let n = first.length; n < count; n++) place(HAZARDS.kinds[Math.floor(random() * HAZARDS.kinds.length)], Infinity);
  return kinds.map((kind, i) => {
    const golden = random() < KINDS.golden.share;
    return kind === 'salmon' && golden && times[i] >= from ? 'golden' : kind;
  });
}

function aimThrow(kind, at, intro, pace, between, random) {
  const rule = KINDS[kind];
  const quick = rule.pace ?? 1;
  const gravity = pace.gravity * quick * quick;

  let target;
  do {
    const ahead = between(WINDOW.ahead);
    const aside = Math.min(WINDOW.aside, ahead * Math.tan((WINDOW.yawMost * Math.PI) / 180));
    target = intro
      ? [between([-1, 1]) * THROWS.introSpread[0], between([-1, 1]) * THROWS.introSpread[1], -ahead]
      : [between([-aside, aside]), between(WINDOW.height), -ahead];
  } while (distanceTo(target) > WINDOW.distanceMost);

  const start = [target[0] + between([-THROWS.startAside, THROWS.startAside]), PLACE.pool, -between(THROWS.startAhead)];
  const after = between(THROWS.passAfterTop) / quick;
  const up = Math.sqrt((2 * (target[1] - PLACE.pool)) / gravity + after * after);
  const passes = up + after;
  const velocity = [(target[0] - start[0]) / passes, gravity * up, (target[2] - start[2]) / passes];
  const spin = rule.spin * (random() < 0.5 ? -1 : 1) * between([0.7, 1.3]);
  return { at, kind, start, velocity, gravity, target, passes, spin, length: between(rule.length) };
}

export function covers(a, b) {
  if (isHazard(a.kind) === isHazard(b.kind)) return false;
  const until = Math.min(a.at + 2 * a.passes, b.at + 2 * b.passes);
  for (let t = Math.max(a.at, b.at); t < until; t += 0.05) {
    const p = placeAt(a, t - a.at);
    const q = placeAt(b, t - b.at);
    if (distanceTo(p) > COVERS || distanceTo(q) > COVERS) continue;
    if (angleBetween(p, q) < HAZARDS.apart) return true;
  }
  return false;
}
