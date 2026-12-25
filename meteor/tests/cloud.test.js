import { describe, expect, it } from 'vitest';
import { createJets, createLumps, jetAt, piecesBetween } from '../src/blast/jets.js';
import { CELLS, TARGETS, boxAt, cellAt, dtOf, sinceAt } from '../src/cloud/grid.js';
import { HIT_POINT } from '../src/event/script.js';

describe('the box of the cloud', () => {
  it('always holds what the cloud has to reach', () => {
    for (const [since, top, width] of TARGETS) {
      const { cell } = boxAt(since);
      expect((CELLS[1] - 6) * cell, `top at ${since} s`).toBeGreaterThan(top);
      expect((CELLS[0] - 12) * cell, `width at ${since} s`).toBeGreaterThan(width);
    }
  });

  it('grows without jumps', () => {
    for (let since = 0; since < 240; since += 0.05) {
      const grown = cellAt(since + 0.05) - cellAt(since);
      expect(grown, `at ${since.toFixed(2)} s`).toBeGreaterThanOrEqual(0);
      expect(grown).toBeLessThan(0.02);
    }
  });

  it('counts its steps without a gap, short at first and long late', () => {
    for (let step = 0; step < 3000; step++) expect(dtOf(step)).toBeGreaterThan(0);
    expect(sinceAt(180)).toBeCloseTo(3, 9);
    expect(dtOf(0)).toBeCloseTo(1 / 60, 9);
    expect(dtOf(2999)).toBeCloseTo(1 / 8, 9);
  });
});

describe('the clods that draw the jets', () => {
  const all = () => [...createJets(), ...createLumps()];

  it('are the same every time', () => {
    expect(all()).toEqual(all());
  });

  it('start inside the crater ring, land, and are always numbers', () => {
    for (const jet of all()) {
      expect(Math.hypot(jet.from[0] - HIT_POINT[0], jet.from[2] - HIT_POINT[2])).toBeLessThanOrEqual(20);
      for (let since = 0; since <= 40; since += 0.5) {
        const { at, speed } = jetAt(jet, since);
        expect([...at, ...speed].every(Number.isFinite)).toBe(true);
      }
      expect(jetAt(jet, 40).at[1]).toBeLessThan(HIT_POINT[1]);
    }
  });

  it('feed for three seconds at most', () => {
    expect(piecesBetween(all(), 0, 1 / 60).length).toBe(all().length);
    expect(piecesBetween(all(), 3, 3 + 1 / 30)).toEqual([]);
  });
});
