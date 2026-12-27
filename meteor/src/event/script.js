import { HIT, groundHeight } from '../ground/height.js';

export const STEP = 1 / 60;
export const HIT_AT = 8;
export const FIRST_SEEN = 0.3;
export const EVENT_END = HIT_AT + 239;

export const PHASES = [[0, 'Evening'], [FIRST_SEEN + 0.8, 'A second light'], [HIT_AT, 'The strike'], [HIT_AT + 24, 'Dust and fire'], [HIT_AT + 129, 'The evening after']];

export const phaseAt = (time) => PHASES.findLast(([from]) => time >= from)?.[1] ?? PHASES[0][1];

export const HIT_POINT = [HIT.x, groundHeight(HIT.x, HIT.z), HIT.z];
const raw = [0.883 * -0.86, 0.469, 0.883 * -0.51];
export const UP = raw.map((v) => v / Math.hypot(...raw));

export const FINAL_SPEED = 3000;
export const TOP_SPEED = 14000;
export const BRAKING = 4.5;
export const REACH = FINAL_SPEED * BRAKING;
export const FAST_FOR = BRAKING * Math.log(TOP_SPEED / FINAL_SPEED);
export const FAST_FROM = REACH * (TOP_SPEED / FINAL_SPEED - 1);

export function distanceLeft(seconds) {
  if (seconds <= 0) return 0;
  return seconds <= FAST_FOR ? REACH * Math.expm1(seconds / BRAKING) : FAST_FROM + TOP_SPEED * (seconds - FAST_FOR);
}

export const along = (distance) => HIT_POINT.map((v, k) => v + UP[k] * distance);
export const headAt = (time) => along(distanceLeft(HIT_AT - time));

export function passedAt(distance) {
  const far = Math.max(0, distance);
  return HIT_AT - (far <= FAST_FROM ? BRAKING * Math.log1p(far / REACH) : FAST_FOR + (far - FAST_FROM) / TOP_SPEED);
}

export const ease = (from, to, value) => {
  const k = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return k * k * k * (k * (k * 6 - 15) + 10);
};

export const SLOWED = 1 / 4;
export const CROSSING = 1 / 8;

// How fast the clock runs at a time, on top of the pace the viewer chose: the last second of the way is slowed, or nobody
// sees a stone at this speed. From the hit it is slower still, until the front has passed the last ruin 0.35 s later, or
// the eye cannot see the houses go one after another.
export const paceAt = (time) => (SLOWED ** ease(HIT_AT - 1.25, HIT_AT - 0.9, time) * (CROSSING / SLOWED) ** ease(HIT_AT, HIT_AT + 0.2, time))
  ** (1 - ease(HIT_AT + 0.35, HIT_AT + 1.2, time));

// Seconds to go against the light on the town, with the low sun as 11.
export const LIGHT_TABLE = [[0, 90], [0.2, 70], [0.7, 40], [1.5, 24], [2.6, 22], [3, 60], [3.6, 8], [5, 3.2], [7, 0.6], [9, 0.01]];

const logs = LIGHT_TABLE.map(([, light]) => Math.log(light));
const rises = LIGHT_TABLE.slice(1).map(([s], k) => (logs[k + 1] - logs[k]) / (s - LIGHT_TABLE[k][0]));
// Slopes after Fritsch and Carlson, so that the curve never swings past a value of the table.
const slopes = logs.map((_, k) => {
  const [a, b] = [rises[k - 1], rises[k]];
  if (a === undefined) return b;
  if (b === undefined) return a;
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
});

export function lightAt(time) {
  const left = HIT_AT - time;
  if (left < 0) return 90 * Math.exp(left / 0.25) * (1 - ease(1.2, 2, -left));
  const first = LIGHT_TABLE.at(-1)[0];
  if (left >= first) return LIGHT_TABLE.at(-1)[1] * (1 - ease(first, first + 0.6, left));
  const k = LIGHT_TABLE.findLastIndex(([s]) => s <= left);
  const wide = LIGHT_TABLE[k + 1][0] - LIGHT_TABLE[k][0];
  const u = (left - LIGHT_TABLE[k][0]) / wide;
  const [u2, u3] = [u * u, u * u * u];
  return Math.exp((2 * u3 - 3 * u2 + 1) * logs[k] + (u3 - 2 * u2 + u) * wide * slopes[k] + (3 * u2 - 2 * u3) * logs[k + 1] + (u3 - u2) * wide * slopes[k + 1]);
}

const FIRE_FOR = 3.5;

export function fireAt(time) {
  const since = time - HIT_AT;
  if (since < 0 || since >= FIRE_FOR) return 0;
  // A dome that blinds, then down to a fire: in the ratios of the table above, where the low sun is 11.
  const first = since < 0.3 ? 120 - 40 * ease(0, 0.3, since) : since < 0.8 ? 80 * (12 / 80) ** ease(0.3, 0.8, since) : 12 * (1 - ease(0.8, FIRE_FOR, since));
  const flicker = 1 + ease(0.3, 1, since) * (0.13 * Math.sin(since * 23) + 0.09 * Math.sin(since * 37 + 1.3));
  return first * flicker;
}

export function fireColorAt(time) {
  const cooled = ease(0.15, 1.5, time - HIT_AT);
  return [1, 0.86 - 0.36 * cooled, 0.62 - 0.43 * cooled];
}

// How much the dome of the hit blinds: all of it until about a third of a second, gone after one.
export const blastAt = (time) => (time < HIT_AT ? 0 : (1 - ease(0.22, 0.75, time - HIT_AT)));

const ORANGE = [1, 0.68, 0.4];
const BLUE = [0.74, 0.85, 1];
const WARM = [1, 0.9, 0.77];

export function lightColorAt(time) {
  const left = HIT_AT - time;
  const flare = ease(3.9, 3.2, left);
  const late = ease(2.7, 1.5, left);
  return ORANGE.map((v, k) => {
    const flared = v + (BLUE[k] - v) * flare;
    return flared + (WARM[k] - flared) * late;
  });
}
