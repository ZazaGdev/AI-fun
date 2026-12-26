import { BRAKING, HIT_AT, HIT_POINT, UP, along, distanceLeft, ease } from '../event/script.js';
import { groundHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';

export const SCRIPT_WAY = { left: distanceLeft, braking: BRAKING };
export const COUNT = 180;
const FLARE = [2.8, 3.15];
const LATE = 0.25;
const GRAVITY = 9.81;
const WHITE = [1, 0.95, 0.88];
const ORANGE = [1, 0.46, 0.09];
const RED = [0.75, 0.07, 0.012];

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => v.map((x) => x / Math.hypot(...v));
const SIDE = unit(cross(UP, [0, 1, 0]));
const LIFT = cross(SIDE, UP);

export function flightOf({ letGo, drag, aside, turn }, way = SCRIPT_WAY) {
  const v0 = (way.left(letGo + 1e-4) - way.left(letGo - 1e-4)) / 2e-4;
  const dir = unit(UP.map((u, k) => -u + aside * (Math.cos(turn) * SIDE[k] + Math.sin(turn) * LIFT[k])));
  // Under the braking of the head for every drag from 2.5 up, so that no piece passes it in the time it glows.
  return { from: along(way.left(letGo)), dir, v0, k: drag / (way.braking * v0) };
}

export function placeAt({ from, dir, v0, k }, t) {
  const gone = Math.log1p(v0 * k * t) / k;
  return [from[0] + dir[0] * gone, from[1] + dir[1] * gone - (GRAVITY / 2) * t * t, from[2] + dir[2] * gone];
}

export function glowAt({ life, bright, beat, rate }, t) {
  if (t <= 0 || t >= life) return { power: 0, color: RED };
  const u = t / life;
  const hot = ease(0.08, 0.42, u);
  const cold = ease(0.42, 0.78, u);
  const color = WHITE.map((w, k) => w + (ORANGE[k] - w) * hot + (RED[k] - ORANGE[k]) * cold);
  const flicker = 0.78 + 0.22 * Math.sin(t * rate + beat) * Math.sin(t * rate * 0.43 + beat * 2.7);
  return { power: bright * ease(0, 0.03, t) * (1 - 0.55 * hot - 0.3 * cold) * (1 - ease(0.7, 1, u)) * flicker, color };
}

export function sparkAt(spark, time) {
  const t = time - (HIT_AT - spark.letGo);
  const glow = glowAt(spark, t);
  if (!glow.power) return { at: spark.from, tail: spark.from, power: 0, color: glow.color };
  const at = placeAt(spark, t);
  // Past the hit it flies on into the slope behind, which the map of the ground does not catch in the first metres.
  const under = aheadOfHit(at) <= 0 || (at[1] < 90 && at[1] <= groundHeight(at[0], at[2]));
  return { at, tail: placeAt(spark, Math.max(0, t - spark.streak)), power: under ? 0 : glow.power, color: glow.color };
}

export const aheadOfHit = (at) => at.reduce((sum, v, k) => sum + (v - HIT_POINT[k]) * UP[k], 0);

function dragFor(letGo, gone, after, way) {
  let [low, high] = [1, 400];
  for (let i = 0; i < 40; i++) {
    const middle = Math.sqrt(low * high);
    const { v0, k } = flightOf({ letGo, drag: middle, aside: 0, turn: 0 }, way);
    if (Math.log1p(v0 * k * after) / k > gone) low = middle;
    else high = middle;
  }
  return low;
}

export function createSparks(way = SCRIPT_WAY) {
  const random = randomFrom(5474);
  return Array.from({ length: COUNT }, (_, i) => {
    // Flat bits, which the air stops hard and which glow long: without them nothing is left in the sky after the hit.
    const flake = i % 12 === 5;
    const flare = i < COUNT / 3 && !flake;
    const size = random() ** 2.4;
    const spread = () => 0.7 + 0.6 * random();
    const letGo = flake ? 0.35 + 0.55 * random() : flare ? FLARE[0] + (FLARE[1] - FLARE[0]) * random() : LATE + (FLARE[0] - LATE) * random() ** 1.6;
    const one = {
      letGo,
      size,
      // A flake is stopped just so hard that it hangs, at a second after the hit, this far up the way of the stone.
      drag: flake ? dragFor(letGo, way.left(letGo) - 130 - 330 * random(), letGo + 1, way) : Math.min(14, Math.max(2.5, (14 - 11.5 * Math.sqrt(size)) * spread())),
      life: flake ? letGo + 1.45 + 0.34 * random() : Math.min(1.6, Math.max(0.3, (0.3 + 1.3 * size ** 0.65) * spread())),
      // Far wider than a real stone throws them: it comes so near to straight at the eye, and so far off, that less stays inside its glare.
      aside: 0.012 + 0.26 * random() ** 2,
      // Mostly into two loose bunches under the way, as things that fall: thrown round it, the flare reads as a firework.
      turn: ((a, b) => (a < 0.5 ? 3.7 : a < 0.85 ? 5.6 : 1.5) + (b - 0.5) * (a < 0.85 ? 1.1 : 2.4))(random(), random()),
      streak: 0.06 + 0.06 * random() ** 1.5,
      bright: (0.12 + 0.88 * size ** 0.8) * (0.4 + 1.2 * random() ** 2),
      beat: 2 * Math.PI * random(),
      rate: 18 + 30 * random(),
    };
    if (flake) one.bright += 0.6;
    // Seen from the side near the ground, pieces all thrown the same little way aside stand like the teeth of a comb.
    // A flake hangs close over the square, where the same throw would reach half across the sky.
    one.aside *= flake ? 0.7 : one.letGo < 1.2 ? 1.2 : 1;
    return { ...one, ...flightOf(one, way) };
  });
}
