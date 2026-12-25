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

// How far the grass is trodden down, 1 where nobody walks: before the board, so that no blade hides a number.
export function trodden(x, z) {
  const before = Math.min(1, Math.max(0, (1.35 - Math.abs(x)) / 0.25));
  const near = Math.min(1, Math.max(0, (z - BOARD.z + 0.1) / 0.2));
  return 1 - 0.62 * before * near * Math.min(1, Math.max(0, (-2.72 - z + 0.25) / 0.25));
}

export const BELL_HUNG = { v: 0.505, w: 0.2 };
// The bell hangs from its pivot straight down, whatever the board's lean.
export const BELL = { pivot: onBoard(0, BELL_HUNG.v, BELL_HUNG.w), high: 0.2, mouth: 0.095 };

export const BELL_BOX = {
  low: [BELL.pivot[0] - 0.11, BELL.pivot[1] - 0.25, BELL.pivot[2] - 0.11],
  high: [BELL.pivot[0] + 0.11, BELL.pivot[1] + 0.02, BELL.pivot[2] + 0.11],
};
