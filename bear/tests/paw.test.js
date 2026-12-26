import { describe, expect, it } from 'vitest';
import { buildPaw } from '../src/body/paw-mesh.js';
import { FORE_METRES, SIZE, UPPER_METRES, WRIST, padDistance } from '../src/body/paw-shape.js';
import { LONGEST, STRIDE, growRoots } from '../src/fur/roots.js';

const mesh = buildPaw();
const points = Array.from({ length: mesh.positions.length / 3 }, (_, i) => [...mesh.positions.subarray(i * 3, i * 3 + 3)]);

describe('the shape of the paw', () => {
  it('is a closed surface', () => {
    const edges = new Map();
    for (let f = 0; f < mesh.indices.length; f += 3) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [mesh.indices[f + k], mesh.indices[f + ((k + 1) % 3)]];
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    expect([...edges.values()].filter((n) => n !== 2)).toEqual([]);
  });

  it('has the sizes of a big bear', () => {
    const hand = points.filter((p) => p[2] < -0.02);
    const width = (Math.max(...hand.map((p) => p[0])) - Math.min(...hand.map((p) => p[0]))) * SIZE;
    const length = (WRIST[2] - Math.min(...points.map((p) => p[2]))) * SIZE;
    const arm = Math.max(...points.map((p) => Math.hypot(p[1] - WRIST[1], p[2] - WRIST[2]))) * SIZE;
    expect(width).toBeGreaterThan(0.28);
    expect(width).toBeLessThan(0.34);
    expect(length).toBeGreaterThan(0.25);
    expect(length).toBeLessThan(0.3);
    expect(width, 'a bear paw is wider than long: see pawDistance in paw-shape.js').toBeGreaterThan(length);
    expect(arm).toBeGreaterThan(FORE_METRES + UPPER_METRES);
    expect(arm).toBeLessThan(FORE_METRES + UPPER_METRES + 0.16);
  });

  it('has a leg nearly as wide as the paw, with no narrow wrist', () => {
    const width = (list) => Math.max(...list.map((p) => p[0])) - Math.min(...list.map((p) => p[0]));
    const paw = width(points.filter((p) => p[2] < -0.02));
    const wrist = width(points.filter((p) => Math.abs(p[2] - WRIST[2]) < 0.008));
    expect(wrist / paw, 'widen the wrist in limb() of paw-shape.js').toBeGreaterThan(0.72);
  });
});

describe('the roots of the fur', () => {
  const count = 20000;
  const data = growRoots(mesh, count, 3);
  const strands = Array.from({ length: count }, (_, i) => data.subarray(i * STRIDE, (i + 1) * STRIDE));

  it('leaves the pads bare', () => {
    expect(strands.filter((s) => s[1] < 0.02 && padDistance([s[0], s[1], s[2]]) < -0.001).length).toBe(0);
  });

  it('keeps every strand within the planned length', () => {
    expect(Math.max(...strands.map((s) => s[3]))).toBeLessThanOrEqual(LONGEST + 1e-6);
  });

  it('leaves about a third of the strands out of every clump', () => {
    const loose = strands.filter((s) => s[19] === 0).length / count;
    expect(loose).toBeGreaterThan(0.3);
    expect(Math.max(...strands.map((s) => s[19]))).toBeLessThanOrEqual(0.351);
  });

  it('gives the same coat from the same seed', () => {
    expect(growRoots(mesh, 2000, 5)).toEqual(growRoots(mesh, 2000, 5));
  });
});
