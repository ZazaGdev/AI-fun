export const COLUMNS = 9;
export const ROWS = 9;
export const SQUARES = COLUMNS * ROWS;
export const CELL = 0.6;
export const SOD = 0.55;
export const THICK = 0.1;
export const SOIL = -THICK;
export const HALF = (CELL * COLUMNS) / 2;
export const PIT = HALF + 0.02;

export const columnOf = (square) => square % COLUMNS;
export const rowOf = (square) => Math.floor(square / COLUMNS);
export const centreOf = (square) => [(columnOf(square) - (COLUMNS - 1) / 2) * CELL, (rowOf(square) - (ROWS - 1) / 2) * CELL];

export function squareAt(x, z) {
  const column = Math.floor((x + HALF) / CELL);
  const row = Math.floor((z + HALF) / CELL);
  return column >= 0 && column < COLUMNS && row >= 0 && row < ROWS ? row * COLUMNS + column : -1;
}
