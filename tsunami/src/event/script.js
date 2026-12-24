export const GRAVITY = 9.81;
export const STEP = 1 / 60;
export const LEAD_IN = 100;
export const EVENT_END = 210;
export const SEA_KEYS = [
  [-100, 0], [-64, 0], [-42, -2.6], [0, -3.6], [18.5, -3.6], [22.8, 8.8], [25.8, 8.9], [28.4, 4.2], [30.5, 2.8], [33, 3], [35.5, 3.8], [38.5, 3.2],
  [42, 0], [45.5, -3], [50, -3.8], [150, -3.6], [400, -3.4],
];

export const PHASES = [
  [0, 'Calm sea'], [12, 'The sea draws back'], [33, 'The wave is coming'], [48, 'The flood'], [90, 'The water flows back'], [160, 'Afterwards'],
];

export const phaseAt = (time) => PHASES.findLast(([from]) => time >= from)?.[1] ?? PHASES[0][1];

export function incoming(time, keys = SEA_KEYS) {
  if (time <= keys[0][0]) return keys[0][1];
  const next = keys.findIndex(([at]) => at > time);
  if (next < 0) return keys.at(-1)[1];
  const slope = (i) => {
    if (i <= 0 || i >= keys.length - 1) return 0;
    const before = (keys[i][1] - keys[i - 1][1]) / (keys[i][0] - keys[i - 1][0]);
    const after = (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  const [t0, a] = keys[next - 1];
  const [t1, b] = keys[next];
  const span = t1 - t0;
  const u = (time - t0) / span;
  return a * (1 + 2 * u) * (1 - u) ** 2 + slope(next - 1) * span * u * (1 - u) ** 2
    + b * u * u * (3 - 2 * u) + slope(next) * span * u * u * (u - 1);
}

export const SWELL = [[0.17, 7.3, 900, 0.4], [0.11, 5.6, -520, 2.1], [0.06, 4.3, 310, 4.4]];

export const swellAt = (time, z) => SWELL.reduce((sum, [a, period, along, start]) => sum
  + a * Math.sin((2 * Math.PI * time) / period + (2 * Math.PI * z) / along + start), 0);
