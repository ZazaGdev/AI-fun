import { describe, expect, it } from 'vitest';
import { headShape } from '../src/cloud/shape.js';

const DIMS = [32, 40, 32];

const field = (held) => {
  const [nx, ny, nz] = DIMS;
  const slice = new Float32Array(nx * ny * nz * 4);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) slice[(i + nx * (j + ny * k)) * 4] = held(j, Math.hypot(i - 16, k - 16)) ? 1 : 0;
    }
  }
  return { slice, cell: 2, origin: [0, 0, 0], ground: 0 };
};
const cap = (j, out) => j >= 24 && j <= 32 && out <= 8;

describe('the shape of the head', () => {
  it('gives a solid cap its width and calls it filled', () => {
    expect(headShape(field(cap))).toEqual({ top: (32 * 4 + 1.5) * 2, wide: 17 * 4 * 2, filled: 1 });
  });

  it('calls a hoop open', () => {
    const shape = headShape(field((j, out) => cap(j, out) && out > 6));
    expect(shape.wide).toBe(17 * 4 * 2);
    expect(shape.filled).toBeLessThan(0.2);
  });

  it('gives zeros for an empty field', () => {
    expect(headShape(field(() => false))).toEqual({ top: 0, wide: 0, filled: 0 });
  });
});
