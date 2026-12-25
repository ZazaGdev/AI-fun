import { HIT_AT, HIT_POINT } from '../event/script.js';

export const CELLS = [128, 160, 128];
export const FLOOR = HIT_POINT[1] - 0.5;
export const WIND = [1.2, 0, 0.4];
export const WIND_TOP = 320;
// Turned along the shore as well, or the lean points at the viewer on the hill and cannot be seen from there.
export const ALOFT = [3.4, 0, 2.6];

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

const travel = (since) => {
  const s = Math.max(0, since - 4);
  return s - 10 * (1 - Math.exp(-s / 10));
};

// How far the head has been carried from over the crater. Late on the veil slows, or it would leave the box.
export function headDrift(since) {
  const gone = travel(Math.min(since, 150)) + Math.max(0, since - 150) * 0.4;
  return ALOFT.map((v) => v * gone);
}

// The box follows half of the head's way, so that head and stem both stay inside; all of it once the stem is gone.
export function boxAt(since) {
  const cell = cellAt(since);
  const [x, , z] = headDrift(since);
  const share = 0.55 + 0.45 * smooth((since - 90) / 45);
  return {
    cell,
    origin: [HIT_POINT[0] + x * share - (CELLS[0] / 2) * cell, FLOOR, HIT_POINT[2] + z * share - (CELLS[2] / 2) * cell],
  };
}

export const HEAD = [[1.5, 35], [3, 75], [10, 165], [30, 325], [60, 470], [120, 575], [240, 640]];

export function headRing(since) {
  const next = Math.min(HEAD.length - 2, Math.max(0, HEAD.findLastIndex(([s]) => s <= since)));
  const [[s0, h0], [s1, h1]] = [HEAD[next], HEAD[next + 1]];
  const part = Math.min(1, Math.max(0, (since - s0) / (s1 - s0)));
  return { height: h0 + (h1 - h0) * part, rise: (h1 - h0) / (s1 - s0), radius: 20 + 75 * (1 - Math.exp(-since / 32)) };
}

export const TARGETS = [[0.05, 12, 45], [0.2, 30, 75], [1, 70, 120], [3, 120, 160], [10, 210, 220], [30, 380, 280], [60, 520, 330]];

// In radians a second. The carried noise must follow this too (flow.js), or the roll combs it out.
export const turnAt = (since) => (0.14 - 0.105 * smooth((since - 30) / 40)) * smooth((since - 2) / 6);

const BODY = [[3, 100, 40, 30], [7, 180, 68, 45], [10, 220, 84, 58], [20, 300, 100, 70], [30, 370, 132, 74], [45, 437, 145, 69], [60, 505, 154, 64], [100, 560, 168, 60]];

export function bodyAt(since) {
  const next = Math.min(BODY.length - 2, Math.max(0, BODY.findLastIndex(([s]) => s <= since)));
  const [a, b] = [BODY[next], BODY[next + 1]];
  const part = Math.min(1, Math.max(0, (since - a[0]) / (b[0] - a[0])));
  const [top, half, deep] = [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * part);
  const begun = smooth((since - 4) / 4);
  return { top, half, deep, hold: begun * (1 - smooth((since - 60) / 18)), trim: begun * (1 - smooth((since - 66) / 22)) };
}

const SKIRT = [[10, 92], [30, 115], [60, 135]];
export const stemAt = (since) => 30 + 14 * smooth(since / 60);

export function skirtAt(since) {
  const next = Math.min(SKIRT.length - 2, Math.max(0, SKIRT.findLastIndex(([s]) => s <= since)));
  const [[s0, r0], [s1, r1]] = [SKIRT[next], SKIRT[next + 1]];
  return r0 + (r1 - r0) * Math.min(1, Math.max(0, (since - s0) / (s1 - s0)));
}
