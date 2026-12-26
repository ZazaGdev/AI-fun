import { beforeAll, describe, expect, it } from 'vitest';
import { createPieces } from '../src/city/pieces.js';
import { createWriter } from '../src/city/writer.js';
import { cutParts } from '../src/damage/panels.js';

const RUIN = [{ id: 0, detailed: true, fate: { ring: 'torn' } }];

function cut(kind, draw, at = [30, 4, -120], size = [13, 0.2, 9]) {
  const pieces = createPieces();
  const writer = createWriter();
  const id = pieces.add({ kind, at, size, mass: 6000, building: 0 });
  pieces.list[id].falls = 0.1;
  writer.set({ piece: id, middle: at, color: [0.4, 0.4, 0.4] });
  draw(writer, at);
  const before = surface(pieces, writer);
  cutParts([writer], pieces, 0, RUIN);
  return { pieces, before, after: surface(pieces, writer) };
}

function surface(pieces, writer) {
  const geometry = writer.geometry();
  const [position, normal, piece] = ['position', 'normal', 'piece'].map((n) => geometry.getAttribute(n));
  const index = geometry.index.array;
  let area = 0;
  const moment = [0, 0, 0];
  const strangers = [];
  const bent = [];
  const longest = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const ids = [0, 1, 2].map((c) => piece.getX(index[t + c]));
    if (new Set(ids).size > 1) strangers.push(t / 3);
    const corners = [0, 1, 2].map((c) => [position.getX(index[t + c]), position.getY(index[t + c]), position.getZ(index[t + c])].map((v, k) => v + pieces.list[ids[c]].at[k]));
    const [a, b, c] = corners;
    const [p, q] = [b, c].map((v) => v.map((w, k) => w - a[k]));
    const size = Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]) / 2;
    area += size;
    for (let k = 0; k < 3; k++) moment[k] += size * (a[k] + b[k] + c[k]) / 3;
    for (let n = 0; n < 3; n++) {
      const i = index[t + n];
      if (Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) < 0.9) bent.push(i);
      const box = longest.get(ids[n]) ?? [[...corners[n]], [...corners[n]]];
      for (let k = 0; k < 3; k++) {
        box[0][k] = Math.min(box[0][k], corners[n][k]);
        box[1][k] = Math.max(box[1][k], corners[n][k]);
      }
      longest.set(ids[n], box);
    }
  }
  return { area, moment: moment.map((v) => v / area), strangers, bent, longest: Math.max(...[...longest.values()].map(([low, high]) => Math.hypot(...high.map((v, k) => v - low[k])))), count: longest.size };
}

const floor = (writer, [x, y, z]) => writer.box([x - 6.5, y - 0.1, z - 4.5], [x + 6.5, y + 0.1, z + 4.5]);
// In short stretches as the town draws it, so that most triangles lie whole in one length and are only moved over.
const cable = (writer, [x, y, z]) => writer.tube(Array.from({ length: 51 }, (_, k) => [x - 20 + k * 0.8, y, z]), 0.03, 4);

describe('the cut of floors, roofs and long things', () => {
  let slab;
  let rod;
  beforeAll(() => {
    slab = cut('lid', floor);
    rod = cut('cable', cable, [30, 4, -120], [40, 0.06, 0.06]);
  });

  it('leaves no floor or cable to fall as one stiff thing', () => {
    expect(slab.before.longest).toBeGreaterThan(15);
    expect(slab.after.count).toBeGreaterThan(8);
    expect(slab.after.longest).toBeLessThan(7);
    expect(rod.after.count).toBeGreaterThan(10);
    expect(rod.after.longest).toBeLessThan(4.5);
  });

  it('changes nothing that is seen before the parts move', () => {
    for (const { before, after } of [slab, rod]) {
      expect(after.area).toBeCloseTo(before.area, 2);
      for (let k = 0; k < 3; k++) expect(after.moment[k]).toBeCloseTo(before.moment[k], 2);
      expect(after.strangers).toEqual([]);
      expect(after.bent).toEqual([]);
    }
  });
});
