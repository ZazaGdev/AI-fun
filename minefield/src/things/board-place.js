import { hash } from '../field/noise.js';

// Lengths in metres. A point of the board is u to the right of its middle, v up its face from the lower edge and w out of
// the face.
export const BOARD = { z: -3.22, low: 0.3, lean: Math.PI / 6, wide: 2.3, high: 0.55, thick: 0.035 };
export const CASE = { u: 0.7, v: 0.275, wide: 0.655, high: 0.4, deep: 0.14 };
export const WINDOW = { wide: 0.184, high: 0.31, apart: 0.2 };
export const DRUM = { radius: 0.16, front: 0.136,wide: 0.176, face: 0.24, step: 0.275, turn: (80 * Math.PI) / 180 };

const COS = Math.cos(BOARD.lean);
const SIN = Math.sin(BOARD.lean);
export const UP = [0, COS, -SIN];
export const OUT = [0, SIN, COS];

export const onBoard = (u, v, w = 0) => [u, BOARD.low + v * COS + w * SIN, BOARD.z - v * SIN + w * COS];

export const windowAt = (counter, window) => (counter ? CASE.u : -CASE.u) + (window - 1) * WINDOW.apart;

export function onDrum(counter, window, x, y) {
  const turn = y / DRUM.radius;
  return onBoard(windowAt(counter, window) + x, CASE.v + DRUM.radius * Math.sin(turn), DRUM.front - DRUM.radius * (1 - Math.cos(turn)));
}

export const POST = { u: 1.075, w: -BOARD.thick - 0.046 };
export const postLean = (side) => (hash(side + 2, 4, 23) - 0.5) * 0.05;

export const FEET = [-1, 1].map((side) => {
  const v = (-BOARD.low - POST.w * SIN) / COS;
  return [side * POST.u + postLean(side) * (v - 0.085), BOARD.z - v * SIN + POST.w * COS];
});

const share = (v) => Math.min(1, Math.max(0, v));

// How far the grass is trodden down, 1 where nobody walks: before the board, so that no blade hides a number.
// Round the foot of a post it stands longer than elsewhere, because neither boot nor mower reaches there.
export function trodden(x, z) {
  const before = share((1.35 - Math.abs(x)) / 0.25);
  const near = share((z - BOARD.z + 0.1) / 0.2);
  const walked = 1 - 0.62 * before * near * share((-2.72 - z + 0.25) / 0.25);
  const foot = Math.min(...FEET.map(([fx, fz]) => Math.hypot(x - fx, z - fz)));
  const tuft = share((0.2 - foot) / 0.07) * share((foot - 0.02) / 0.05);
  return walked + (1.45 - walked) * tuft;
}

export const BELL_HUNG = { v: 0.505, w: 0.2 };
// The bell hangs from its pivot straight down, whatever the board's lean.
export const BELL = { pivot: onBoard(0, BELL_HUNG.v, BELL_HUNG.w), high: 0.2, mouth: 0.095 };

export const BELL_BOX = {
  low: [BELL.pivot[0] - 0.11, BELL.pivot[1] - 0.25, BELL.pivot[2] - 0.11],
  high: [BELL.pivot[0] + 0.11, BELL.pivot[1] + 0.02, BELL.pivot[2] + 0.11],
};
