import { COLS, ROWS, restOf } from './cloth.js';

// Because the points worked out are so far apart that the cloth would show as flat facets.
export const FINE_COLS = COLS * 2 - 1;
export const FINE_ROWS = ROWS * 2 - 1;
export const FINE_POINTS = FINE_COLS * FINE_ROWS;

const rows = new Float32Array(FINE_COLS * ROWS * 3);

function between(from, a, b, c, d, to, at) {
  for (let k = 0; k < 3; k++) {
    const p = from[b + k];
    const q = from[c + k];
    const before = a < 0 ? 2 * p - q : from[a + k];
    const after = d < 0 ? 2 * q - p : from[d + k];
    to[at + k] = (9 * (p + q) - before - after) / 16;
  }
}

export function refine(coarse, into) {
  for (let j = 0; j < ROWS; j++) {
    const id = (i) => (j * COLS + i) * 3;
    for (let i = 0; i < COLS; i++) {
      const to = (j * FINE_COLS + i * 2) * 3;
      for (let k = 0; k < 3; k++) rows[to + k] = coarse[id(i) + k];
      if (i < COLS - 1) between(coarse, i > 0 ? id(i - 1) : -1, id(i), id(i + 1), i < COLS - 2 ? id(i + 2) : -1, rows, to + 3);
    }
  }
  for (let i = 0; i < FINE_COLS; i++) {
    const id = (j) => (j * FINE_COLS + i) * 3;
    for (let j = 0; j < ROWS; j++) {
      const to = (j * 2 * FINE_COLS + i) * 3;
      for (let k = 0; k < 3; k++) into[to + k] = rows[id(j) + k];
      if (j < ROWS - 1) between(rows, j > 0 ? id(j - 1) : -1, id(j), id(j + 1), j < ROWS - 2 ? id(j + 2) : -1, into, to + FINE_COLS * 3);
    }
  }
  return into;
}

export function framesOf(fine, normals, tangents) {
  for (let j = 0; j < FINE_ROWS; j++) {
    for (let i = 0; i < FINE_COLS; i++) {
      const id = (j * FINE_COLS + i) * 3;
      const left = id - (i > 0 ? 3 : 0);
      const right = id + (i < FINE_COLS - 1 ? 3 : 0);
      const down = id - (j > 0 ? FINE_COLS * 3 : 0);
      const up = id + (j < FINE_ROWS - 1 ? FINE_COLS * 3 : 0);
      let ux = fine[right] - fine[left];
      let uy = fine[right + 1] - fine[left + 1];
      let uz = fine[right + 2] - fine[left + 2];
      const vx = fine[up] - fine[down];
      const vy = fine[up + 1] - fine[down + 1];
      const vz = fine[up + 2] - fine[down + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const n = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      normals[id] = nx / n;
      normals[id + 1] = ny / n;
      normals[id + 2] = nz / n;
      const u = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
      ux /= u;
      uy /= u;
      uz /= u;
      tangents[id] = ux;
      tangents[id + 1] = uy;
      tangents[id + 2] = uz;
    }
  }
}

export function clothIndex(flags) {
  const index = [];
  for (let flag = 0; flag < flags; flag++) {
    const first = flag * FINE_POINTS;
    for (let j = 0; j < FINE_ROWS - 1; j++) {
      for (let i = 0; i < FINE_COLS - 1; i++) {
        const a = first + j * FINE_COLS + i;
        index.push(a, a + 1, a + FINE_COLS + 1, a, a + FINE_COLS + 1, a + FINE_COLS);
      }
    }
  }
  return index;
}

export const clothCoords = () => Array.from({ length: FINE_POINTS }, (_, k) => restOf((k % FINE_COLS) / 2, Math.floor(k / FINE_COLS) / 2));
