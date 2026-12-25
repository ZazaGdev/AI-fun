import { HIT_AT, HIT_POINT } from '../event/script.js';

export const CELLS = [128, 160, 128];
export const FLOOR = HIT_POINT[1] - 0.5;
export const WIND = [1.2, 0, 0.4];
export const WIND_TOP = 300;

// Seconds of the event a step lasts, from that many seconds after the hit on. The late steps are long: the flow is
// slow and the cells are wide then, and every step taken smears the matter a little.
const PACE = [[0, 60], [3, 30], [20, 15], [50, 8]];

const STARTS = PACE.reduce((all, [since], k) => {
  if (!k) return [0];
  const [before, rate] = PACE[k - 1];
  return [...all, all[k - 1] + Math.round((since - before) * rate)];
}, []);

export function sinceAt(steps) {
  const k = STARTS.findLastIndex((first) => first <= steps);
  return PACE[k][0] + (steps - STARTS[k]) / PACE[k][1];
}

export const dtOf = (step) => sinceAt(step + 1) - sinceAt(step);

export const timeAt = (steps) => HIT_AT + sinceAt(steps);

const smooth = (value) => {
  const k = Math.min(1, Math.max(0, value));
  return k * k * (3 - 2 * k);
};

export const cellAt = (since) => 1.4 + 3.6 * smooth(since / 25) + 2 * smooth((since - 25) / 95);

// Half the wind halfway up, so that the head stays inside while the stem stays at the crater.
export function boxAt(since) {
  const cell = cellAt(since);
  const drift = Math.max(0, since);
  return {
    cell,
    origin: [HIT_POINT[0] + WIND[0] * drift - (CELLS[0] / 2) * cell, FLOOR, HIT_POINT[2] + WIND[2] * drift - (CELLS[2] / 2) * cell],
  };
}

export const HEAD = [[1.5, 35], [3, 75], [10, 165], [30, 325], [60, 455], [120, 570], [240, 640]];

export function headRing(since) {
  const next = Math.min(HEAD.length - 2, Math.max(0, HEAD.findLastIndex(([s]) => s <= since)));
  const [[s0, h0], [s1, h1]] = [HEAD[next], HEAD[next + 1]];
  const part = Math.min(1, Math.max(0, (since - s0) / (s1 - s0)));
  return { height: h0 + (h1 - h0) * part, rise: (h1 - h0) / (s1 - s0), radius: 20 + 75 * (1 - Math.exp(-since / 32)) };
}

export const TARGETS = [[0.05, 12, 45], [0.2, 30, 75], [1, 70, 120], [3, 120, 160], [10, 210, 190], [30, 380, 260], [60, 520, 330]];
