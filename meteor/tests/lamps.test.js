import { describe, expect, it } from 'vitest';
import { bakeLamps, lampList } from '../src/city/lamps.js';
import { createLayout } from '../src/city/layout.js';
import { propPlaces } from '../src/city/street.js';
import { LAMP_MAP } from '../src/materials/lamplight.js';

const lamp = { x: 100, z: 0, y: 12, power: 100 };
const house = { x0: 104, x1: 108, z0: -6, z1: 6, ground: 3, height: 6 };
const read = ({ data, width }, x, z) => {
  const k = (Math.floor((z - LAMP_MAP.z0) / LAMP_MAP.texel) * width + Math.floor((x - LAMP_MAP.x0) / LAMP_MAP.texel)) * 4;
  return { strength: data[k], dx: data[k + 1], dz: data[k + 2], y: data[k + 3] };
};

describe('the baked lamp light', () => {
  const made = bakeLamps([lamp], [house]);

  it('falls off with the distance and ends at 24 m', () => {
    const along = [1, 4, 8, 14, 20].map((r) => read(made, 100 - r, 0).strength);
    along.slice(1).forEach((v, i) => expect(v).toBeLessThan(along[i]));
    expect(read(made, 74, 0).strength).toBe(0);
  });

  it('does not pass through a house, but reaches beside it', () => {
    expect(read(made, 111, 0).strength).toBe(0);
    expect(read(made, 106, 0).strength).toBe(0);
    expect(read(made, 100, 11).strength).toBeGreaterThan(0.1);
  });

  it('points from each texel to the lamp and keeps its height', () => {
    const at = read(made, 93, 5);
    expect(at.dx).toBeCloseTo(100 - 93, 0);
    expect(at.dz).toBeCloseTo(-5, 0);
    expect(at.y).toBeCloseTo(12, 3);
  });

  it('dims a pool that the low sun reaches and keeps one in the shade', () => {
    const sunned = bakeLamps([lamp], [house], { sun: { azimuth: Math.PI - 0.3, elevation: 0.1 } });
    expect(read(sunned, 96, 0).strength).toBeLessThan(read(made, 96, 0).strength * 0.3);
    const wall = { x0: 80, x1: 84, z0: -30, z1: 30, ground: 3, height: 12 };
    const shaded = bakeLamps([lamp], [wall], { sun: { azimuth: Math.PI - 0.3, elevation: 0.1 } });
    expect(read(shaded, 96, 0).strength).toBeCloseTo(read(bakeLamps([lamp], [wall]), 96, 0).strength, 5);
  });

  it('bakes the whole town in time, with every value a number', () => {
    const buildings = createLayout();
    buildings[0].shops = [{ x: buildings[0].x0, y: 8, z: buildings[0].z0, nx: -1, nz: 0, wide: 3, lit: true }];
    const lamps = lampList(propPlaces(buildings), buildings);
    expect(lamps.length).toBeGreaterThan(60);
    const before = performance.now();
    const town = bakeLamps(lamps, buildings, { sun: { azimuth: Math.PI - 0.3, elevation: 0.1 } });
    expect(performance.now() - before).toBeLessThan(1500);
    expect(town.data.every(Number.isFinite)).toBe(true);
  });
});
