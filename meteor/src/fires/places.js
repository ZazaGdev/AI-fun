// Free of the graphics card, so that the light, the flames, the smoke, the embers and the tests all take the same fires.
import { styleOf } from '../city/buildings.js';
import { deckOf } from '../city/roofs.js';
import { HIT, SQUARE, groundHeight } from '../ground/height.js';
import { clamp, randomFrom, smooth } from '../ground/noise.js';

export const NEAREST = 50;
const FARTHEST = 160;
const APART = 28;
const degrees = Math.PI / 180;

// Asked for one after another: the way from the hit (0 is towards the hill, 90 to the south) and how far out.
const HOUSES = [[10, 62], [215, 75], [100, 95], [300, 120], [160, 135], [55, 130], [255, 66], [340, 90], [130, 65]];
const ROOFS = [[345, 140], [150, 160]];
const CARS = [[290, 62], [110, 112], [35, 140], [215, 55]];

const offHit = (x, z) => Math.hypot(x - HIT.x, z - HIT.z);
const wayOf = (x, z) => Math.atan2(z - HIT.z, x - HIT.x) / degrees;
const middle = (b) => [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];

function pick(list, [way, far], taken, random) {
  let best = null;
  let least = Infinity;
  for (const one of list) {
    const [x, z] = one.at;
    if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < APART)) continue;
    const off = Math.abs(((wayOf(x, z) - way + 540) % 360) - 180);
    const cost = off * 1.1 + Math.abs(offHit(x, z) - far) + 12 * random();
    if (cost < least) [best, least] = [one, cost];
  }
  if (!best) throw new Error(`No place is left for a fire ${way} degrees round and ${far} m out: lower APART or change the wishes in src/fires/places.js.`);
  return best;
}

// Where the rubble lies highest, a little off from it by chance: a fire in a hollow is not seen.
function seatOf(b, rubble, random) {
  const [mx, mz] = middle(b);
  const [wx, wz] = [Math.max(0, (b.x1 - b.x0) / 2 - 3), Math.max(0, (b.z1 - b.z0) / 2 - 3)];
  let seat = [mx, mz];
  let most = -1;
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const [x, z] = [mx + (wx * i) / 3, mz + (wz * j) / 3];
      const score = rubble.heightAt(x, z) * (0.7 + 0.6 * random());
      if (score > most) [seat, most] = [[x, z], score];
    }
  }
  return seat;
}

const clearOfRubble = (rubble, x, z) => [-2.5, -1.25, 0, 1.25, 2.5].every((dx) => [-2.5, -1.25, 0, 1.25, 2.5].every((dz) => rubble.heightAt(x + dx, z + dz) < 0.15));

/** `buildings` must have their fate, and `cars` are those of parkedCars. */
export function createPlaces(buildings, rubble, cars) {
  const random = randomFrom(5474);
  const out = [];
  const set = (kind, x, y, z, more) => out.push({
    kind, x, y, z, ...more, grow: 55 + 50 * random(), phase: 2 * Math.PI * random(), seed: random(),
  });
  const within = (x, z) => offHit(x, z) >= NEAREST && offHit(x, z) <= FARTHEST;
  const candidates = (rings) => buildings.filter((b) => b.detailed && rings.includes(b.fate.ring) && within(...middle(b))).map((b) => ({ b, at: middle(b) }));

  const houses = candidates(['heap', 'torn']).filter(({ b }) => b.family !== 'kiosk');
  for (const [i, wish] of HOUSES.entries()) {
    const { b } = pick(houses, wish, out, random);
    const [x, z] = seatOf(b, rubble, random);
    const radius = clamp(Math.min(b.x1 - b.x0, b.z1 - b.z0) * 0.34, 2.6, 4.8) * (0.85 + 0.3 * random());
    // Some at once, so that there is fire to see in the first half minute, the others later.
    const start = i % 3 === 0 ? 4 + 4 * random() : 8 + 32 * random();
    // To the centimetre, because the rubble keeps what it has worked out once in single precision.
    const foot = Math.round((rubble.top(x, z) - 0.3) * 100) / 100;
    set('house', x, foot, z, { building: b.id, radius, tall: radius * (1.4 + 0.5 * random()), smoke: Math.min(70, 34 + 7 * radius * (0.7 + 0.6 * random())), start });
  }

  const roofs = candidates(['stripped']);
  for (const wish of ROOFS) {
    const { b, at: [x, z] } = pick(roofs, wish, out, random);
    const floor = b.ground + (deckOf(b, styleOf(b)) ?? b.height - 0.3);
    set('roof', x, floor, z, { building: b.id, radius: 3.4 + random(), tall: 6.5 + 2 * random(), smoke: 42 + 14 * random(), start: 14 + 24 * random() });
  }

  const free = cars.filter((c) => within(c.x, c.z)
    && !(c.x > SQUARE.x0 && c.x < SQUARE.x1 && c.z > SQUARE.z0 && c.z < SQUARE.z1) && clearOfRubble(rubble, c.x, c.z)).map((c) => ({ c, at: [c.x, c.z] }));
  for (const [i, wish] of CARS.entries()) {
    const { c } = pick(free, wish, out, random);
    set('car', c.x, groundHeight(c.x, c.z) + 0.55, c.z, { car: c.plate, radius: 1.25 + 0.3 * random(), tall: 2.5 + 0.8 * random(), smoke: 24 + 10 * random(), start: i ? 6 + 26 * random() : 4.5 });
  }
  return out;
}

/** 0 to 1, `since` in seconds after the hit. */
export function burnAt(fire, since) {
  const t = since - fire.start;
  if (t <= 0) return 0;
  const grown = 0.14 * smooth(0, 4, t) + 0.86 * smooth(2, fire.grow, t);
  const swell = 1 - 0.14 * smooth(10, 40, t) * (0.5 + 0.5 * Math.sin(t * 0.23 + fire.phase) * Math.sin(t * 0.097 + fire.phase * 2.3));
  return grown * swell;
}

export const flickerAt = (fire, since) => 1 + 0.1 * Math.sin(since * 7.3 + fire.phase) + 0.07 * Math.sin(since * 12.9 + fire.phase * 2) + 0.05 * Math.sin(since * 21.7 + fire.phase * 3);
