import { beforeAll, describe, expect, it } from 'vitest';
import { writeBuildings } from '../src/city/city.js';
import { createLayout } from '../src/city/layout.js';
import { createPieces } from '../src/city/pieces.js';

const signs = { names: ['shop'], posters: Array(8).fill(0), corners: () => Array(4).fill([0, 0, 0, 0]) };

function measure() {
  const pieces = createPieces();
  const { made, work } = writeBuildings(pieces, createLayout(), signs);
  for (const one of work) one();
  const found = { triangles: 0, flat: 0, inward: [], broken: [], mixed: [] };
  for (const { kit } of made) for (const part of ['core', 'trim', 'glass', 'clear', 'printed']) {
    if (!kit[part].corners) continue;
    const geometry = kit[part].geometry();
    const [position, normal, piece] = ['position', 'normal', 'piece'].map((n) => geometry.getAttribute(n));
    const index = geometry.index.array;
    const facing = Array.from({ length: position.count }, (_, i) => [normal.getX(i), normal.getY(i), normal.getZ(i)]);
    const place = Array.from({ length: position.count }, (_, i) => [position.getX(i), position.getY(i), position.getZ(i)].map((v, k) => v + pieces.list[piece.getX(i)].at[k]));
    for (let i = 0; i < position.count; i++) {
      // A normal that was not a number is stored as zero in bytes, so its length tells.
      if (!place[i].every(Number.isFinite) || Math.hypot(...facing[i]) < 0.9) found.broken.push(`${part} corner ${i} of a ${pieces.list[piece.getX(i)].kind}`);
    }
    for (let t = 0; t < index.length; t += 3) {
      const corners = [index[t], index[t + 1], index[t + 2]];
      const [a, b, c] = corners.map((i) => place[i]);
      const [p, q] = [b, c].map((v) => v.map((w, k) => w - a[k]));
      const cross = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      found.triangles++;
      const size = Math.hypot(...cross);
      if (!(size > 1e-6)) {
        found.flat++;
        continue;
      }
      if (new Set(corners.map((i) => piece.getX(i))).size > 1) found.mixed.push(`${part} triangle ${t / 3}`);
      const out = corners.reduce((sum, i) => sum + facing[i].reduce((s, v, k) => s + v * cross[k], 0), 0) / size;
      if (out <= 0) found.inward.push(`${part} triangle ${t / 3} of a ${pieces.list[piece.getX(corners[0])].kind} near ${a.map((v) => v.toFixed(1))}`);
    }
  }
  return found;
}

describe('the written buildings', () => {
  let found;
  beforeAll(() => { found = measure(); }, 60000);

  it('holds no value that is not a number', () => {
    expect(found.triangles).toBeGreaterThan(100000);
    expect(found.broken.slice(0, 8)).toEqual([]);
  });

  it('turns every triangle outward', () => {
    expect(found.inward.length, found.inward.slice(0, 8).join('\n')).toBe(0);
  });

  it('keeps each triangle on one piece, and few without area', () => {
    expect(found.mixed.slice(0, 8)).toEqual([]);
    // The poles of dishes and tanks and their sharp edges are made of triangles without area.
    expect(found.flat / found.triangles).toBeLessThan(0.01);
  });
});
