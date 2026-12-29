import { eye, framed, SNUG, TALL_CLOSED } from '../camera/views.js';
import { partOf } from '../build/parts.js';
import { TALL } from './paths.js';
import { clamp, isTall, offsetOf, smooth } from './apart.js';

export const RUN_SECONDS = 20;
export const FPS = 60;

// A soft start and end with an even middle, because a plain smooth step would rush the middle.
const RAMP = 0.2;
function eased(share) {
  const t = clamp(share);
  const speed = 1 / (1 - RAMP);
  if (t < RAMP) return (speed * t * t) / (2 * RAMP);
  if (t > 1 - RAMP) return 1 - (speed * (1 - t) * (1 - t)) / (2 * RAMP);
  return speed * (t - RAMP / 2);
}

export function shareAt(t) {
  if (t < 12) return eased((t - 3) / 7.5);
  return eased((19 - t) / 4.5);
}

const KEYS = [
  [0, [0, -0.16, 0], 42, 11, 15.2, SNUG],
  [3, [0, -0.16, 0], 45, 11.5, 14.4, SNUG],
  [6.5, [-0.5, 0.85, 1.4], 52, 14, 27, 1.25],
  [10, [-0.6, 0.6, 1.9], 60, 15, 30.5, 1.25],
  [11.8, [-0.8, -1.2, 5.6], 68, 14, 13.5, 1],
  [12.4, [-0.6, -1.2, 5.6], 59, 13, 13, 1],
  [13.5, [-1.15, 3.0, 3.8], 36, 10, 11.5, 1],
  [14.4, [-1.15, 3.0, 3.6], 26, 9, 11.5, 1],
  [16.6, [-0.6, 0.4, 1.9], 50, 15, 29, 1.25],
  [19, [0, -0.16, 0], 42, 11, 15.2, SNUG],
  [RUN_SECONDS, [0, -0.16, 0], 42, 11, 15.2, SNUG],
];
const beside = ([x, y, z], id) => [x, y, z].map((v, k) => v + TALL.by[id][k] / 100);
// Card and pump hang further from each other here, so the way between them gets more time, or it is a whip.
const LATER = { 11.8: 11.6, 12.4: 12, 13.5: 14, 14.4: 14.7 };
const TALL_KEYS = KEYS.map(([t, at, ...rest]) => {
  if (t === 3) return [t, at, 47, 8, 14.4, SNUG];
  if (t < 3 || t >= 19) return [t, at, ...TALL_CLOSED, 15.2, SNUG];
  if (t === 6.5) return [t, [0.2, 0.4, 1.2], 58, 12, 22, 1.05];
  if (t === 10) return [t, [0, -0.35, 1.5], 70, 10, 23, 1.05];
  if (t === 16.6) return [t, [0.1, 0, 1.4], 58, 12, 22.5, 1.05];
  if (t > 11 && t < 13) return [LATER[t], beside(at, 'graphics-card'), ...rest];
  if (t > 13 && t < 15) return [LATER[t], beside(at, 'cooler'), ...rest];
  return [t, at, ...rest];
});
function curveOf(keys) {
  const rows = keys.map(([t, at, ...rest]) => ({ t, v: [...at, ...rest] }));
  for (let k = 0; k < rows.length; k++) {
    const [a, b, c] = [rows[k - 1], rows[k], rows[k + 1]];
    // Level wherever a value turns round or stands still, so that the curve cannot overshoot into a part.
    rows[k].speed = b.v.map((v, i) => (!a || !c || (v - a.v[i]) * (c.v[i] - v) <= 0 ? 0 : (c.v[i] - a.v[i]) / (c.t - a.t)));
  }
  return rows;
}
const WIDE_ROWS = curveOf(KEYS);
const TALL_ROWS = curveOf(TALL_KEYS);

export function eyeAt(seconds, aspect) {
  const t = clamp(seconds, 0, RUN_SECONDS);
  const rows = isTall(aspect) ? TALL_ROWS : WIDE_ROWS;
  let k = 1;
  while (k < rows.length - 1 && t > rows[k].t) k++;
  const [a, b] = [rows[k - 1], rows[k]];
  const long = b.t - a.t;
  const s = (t - a.t) / long;
  const [s2, s3] = [s * s, s * s * s];
  const w = [2 * s3 - 3 * s2 + 1, (s3 - 2 * s2 + s) * long, -2 * s3 + 3 * s2, (s3 - s2) * long];
  const [x, y, z, turn, rise, away, wide] = a.v.map((v, i) => w[0] * v + w[1] * a.speed[i] + w[2] * b.v[i] + w[3] * b.speed[i]);
  return framed(eye([x, y, z], turn, rise, away, 27), aspect, wide);
}

export const fanSpeed = (part, share) => 1 - smooth(0, 70, Math.hypot(...offsetOf(part, share)));

const turned = new Map();
function turnsOf(id) {
  if (!turned.has(id)) {
    const part = partOf(id);
    const sums = [0];
    for (let n = 1; n <= RUN_SECONDS * FPS; n++) sums.push(sums[n - 1] + fanSpeed(part, shareAt((n - 0.5) / FPS)));
    turned.set(id, sums);
  }
  return turned.get(id);
}

// The last picture has to equal the first, so the turning is stretched by a hair to end on a whole number of blades.
export function fanAngle(id, seconds, perFrame, blades) {
  const sums = turnsOf(id);
  const n = clamp(seconds, 0, RUN_SECONDS) * FPS;
  const low = Math.min(sums.length - 2, Math.floor(n));
  const at = sums[low] + (sums[low + 1] - sums[low]) * (n - low);
  const pitch = (Math.PI * 2) / blades;
  const whole = sums.at(-1) * perFrame;
  return at * perFrame * (whole ? (Math.round(whole / pitch) * pitch) / whole : 1);
}
