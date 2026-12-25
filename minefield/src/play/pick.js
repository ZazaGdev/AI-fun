import { CELL, SOIL, SQUARES, centreOf } from '../field/layout.js';

const HALF_CELL = CELL / 2;
export const PLATE = { wide: 0.25, high: 0.25, deep: 0.08, up: 0.14 };
export const FLAG = { high: 0.42, wide: 0.17 };

function enters(origin, direction, low, high) {
  let near = 0;
  let far = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = (low[i] - origin[i]) / direction[i];
    const b = (high[i] - origin[i]) / direction[i];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}

// Whole cells and not the sods' own width, so that there is no dead line between two squares.
export function pick(origin, direction, board) {
  let best = -1;
  let nearest = Infinity;
  const tryBox = (square, low, high) => {
    const t = enters(origin, direction, low, high);
    if (t < nearest) {
      nearest = t;
      best = square;
    }
  };
  for (let square = 0; square < SQUARES; square++) {
    const [x, z] = centreOf(square);
    if (board.isOpen(square)) {
      tryBox(square, [x - HALF_CELL, SOIL - 0.1, z - HALF_CELL], [x + HALF_CELL, SOIL + 0.015, z + HALF_CELL]);
      if (board.numberAt(square) > 0) {
        tryBox(square, [x - PLATE.wide / 2, SOIL, z - PLATE.deep / 2], [x + PLATE.wide / 2, SOIL + PLATE.up + PLATE.high / 2, z + PLATE.deep / 2]);
      }
    } else {
      tryBox(square, [x - HALF_CELL, SOIL, z - HALF_CELL], [x + HALF_CELL, 0.02, z + HALF_CELL]);
      if (board.isFlagged(square)) tryBox(square, [x - 0.015, 0, z - 0.015], [x + FLAG.wide, FLAG.high, z + 0.015]);
    }
  }
  return best;
}
