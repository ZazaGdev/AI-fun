import { describe, expect, it } from 'vitest';
import { createLayout, inside } from '../src/city/layout.js';
import { HIT, SHORE_ROAD, SQUARE, WALL_X, isRoad } from '../src/ground/height.js';

const buildings = createLayout();
const name = (b) => `building ${b.id} (${b.family}, x ${b.x0} to ${b.x1}, z ${b.z0} to ${b.z1})`;
const spread = (from, to) => {
  const count = Math.ceil((to - from) / 0.5);
  return Array.from({ length: count + 1 }, (_, i) => from + 0.05 + ((to - from - 0.1) * i) / count);
};

describe('the layout of the town', () => {
  it('has 90 to 140 buildings', () => {
    expect(buildings.length).toBeGreaterThanOrEqual(90);
    expect(buildings.length).toBeLessThanOrEqual(140);
  });

  it('has no footprints that overlap', () => {
    const clashes = [];
    for (const [i, a] of buildings.entries()) for (const b of buildings.slice(i + 1)) {
      if (a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1) clashes.push(`${name(a)} and ${name(b)}`);
    }
    expect(clashes).toEqual([]);
  });

  it('keeps streets, the shore road and the square free', () => {
    const on = buildings.filter((b) => spread(b.x0, b.x1).some((x) => spread(b.z0, b.z1).some((z) => isRoad(x, z) || inside(SQUARE, x, z))));
    expect(on.map(name)).toEqual([]);
  });

  it('puts nothing but the kiosks on the promenade, and nothing seaward of it', () => {
    for (const b of buildings) {
      if (b.family === 'kiosk') {
        expect(b.x0, name(b)).toBeGreaterThanOrEqual(WALL_X);
        expect(b.x1, name(b)).toBeLessThanOrEqual(SHORE_ROAD.from);
      } else expect(b.x0, name(b)).toBeGreaterThanOrEqual(SHORE_ROAD.to);
    }
  });

  it('leaves 25 m round the place the stone hits', () => {
    const near = buildings.filter((b) => Math.hypot(HIT.x - Math.min(b.x1, Math.max(b.x0, HIT.x)), HIT.z - Math.min(b.z1, Math.max(b.z0, HIT.z))) < 25);
    expect(near.map(name)).toEqual([]);
  });

  it('is the same town for the same seed and another for another', () => {
    expect(createLayout()).toEqual(buildings);
    expect(createLayout(12)).not.toEqual(buildings);
  });
});
