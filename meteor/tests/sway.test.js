import { describe, expect, it } from 'vitest';
import { CALM, createSwing, shareAt } from '../src/blast/sway.js';
import { inPlantAxes } from '../src/city/swaying.js';

const PALM = { hz: 0.45, damping: 0.25, stem: 0.55, crown: 0.75 };
const STREET = { hz: 0.9, damping: 0.25, stem: 0.3, crown: 0.45 };
const BUSH = { hz: 1.8, damping: 0.25, stem: 0.5, crown: 0.35 };
const PLANTS = [PALM, STREET, BUSH];
const run = (swing) => Array.from({ length: 1400 }, (_, k) => k / 100).map((since) => ({ since, angles: swing.at(since) }));

describe('the swing of a plant', () => {
  it('starts in order of distance and not before the front', () => {
    const starts = [90, 150, 230, 400, 650].map((r) => run(createSwing(r, PALM)).find((one) => one.angles && one.angles[0] !== 0).since);
    for (let k = 1; k < starts.length; k++) expect(starts[k]).toBeGreaterThan(starts[k - 1]);
    const swing = createSwing(230, PALM);
    expect(swing.at(swing.arrival - 1e-6)).toBeNull();
    expect(swing.at(-1)).toBeNull();
  });

  it('is thrown away from the hit, passes upright and swings back', () => {
    for (const plant of PLANTS) {
      const seen = run(createSwing(150, plant)).filter((one) => one.angles).map((one) => one.angles[0]);
      expect(seen.find((v) => v !== 0)).toBeGreaterThan(0);
      expect(Math.min(...seen)).toBeLessThan(-0.05 * plant.stem);
    }
  });

  it('is calm after about 4 s and at exact rest from 12 s after the hit', () => {
    for (const plant of PLANTS) {
      const swing = createSwing(150, plant);
      for (const { since, angles } of run(swing)) {
        if (since > swing.arrival + 5) expect(Math.abs(angles?.[0] ?? 0)).toBeLessThan(0.06 * plant.stem);
        if (since >= CALM[1]) expect(angles).toBeNull();
      }
    }
  });

  it('never turns beyond what wood gives', () => {
    for (const plant of PLANTS) for (const r of [20, 60, 90, 120, 200, 400, 650]) {
      for (const { angles } of run(createSwing(r, plant))) {
        if (!angles) continue;
        expect(Math.abs(angles[0])).toBeLessThanOrEqual(plant.stem + 1e-9);
        expect(Math.abs(angles[1])).toBeLessThanOrEqual(plant.crown + 1e-9);
      }
    }
  });

  it('is strong near, clear at 230 m, a shiver at 400 m and nothing past 700 m', () => {
    expect(shareAt(120)).toBe(1);
    expect(shareAt(230)).toBeGreaterThan(0.35);
    expect(shareAt(230)).toBeLessThan(0.65);
    expect(shareAt(400)).toBeGreaterThan(0.05);
    expect(shareAt(400)).toBeLessThan(0.25);
    expect(createSwing(720, PALM)).toBeNull();
  });

  it('lags the crown behind the stem', () => {
    const seen = run(createSwing(150, PALM)).filter((one) => one.angles);
    const peakAt = (k) => seen.reduce((best, one) => (one.angles[k] > best.angles[k] ? one : best)).since;
    expect(peakAt(1)).toBeGreaterThan(peakAt(0));
  });

  it('points the same way in the town however the plant stands turned', () => {
    const yaw = 2.1;
    const [x, z] = inPlantAxes([0.6, -0.8], yaw);
    expect(x * Math.cos(yaw) + z * Math.sin(yaw)).toBeCloseTo(0.6, 9);
    expect(z * Math.cos(yaw) - x * Math.sin(yaw)).toBeCloseTo(-0.8, 9);
  });
});
