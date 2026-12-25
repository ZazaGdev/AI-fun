import { describe, expect, it } from 'vitest';
import { distanceTo, lookAt } from '../src/day/aim.js';
import { HAZARDS, KINDS, LENGTHS, PLACE, THROWS, WINDOW } from '../src/day/numbers.js';
import { covers, paceOf, placeAt, planThrows } from '../src/day/throws.js';

const DEG = 180 / Math.PI;
const days = [1, 2, 3, 4, 5, 6, 8, 12];
const plans = [];
for (let seed = 1; seed <= 200; seed++) for (const day of days) plans.push({ day, throws: planThrows(seed, day) });
const all = plans.flatMap((p) => p.throws);
const hazard = (t) => HAZARDS.kinds.includes(t.kind);

describe('throws', () => {
  it('starts every thing in the pool ahead and takes it through the window near the top of its arc', () => {
    for (const thrown of all) {
      expect(thrown.start[1]).toBe(PLACE.pool);
      expect(-thrown.start[2]).toBeGreaterThanOrEqual(THROWS.startAhead[0]);
      expect(-thrown.start[2]).toBeLessThanOrEqual(THROWS.startAhead[1]);
      const [x, y, z] = placeAt(thrown, thrown.passes);
      expect(Math.abs(x)).toBeLessThanOrEqual(WINDOW.aside + 1e-9);
      expect(y).toBeGreaterThanOrEqual(WINDOW.height[0] - 1e-9);
      expect(y).toBeLessThanOrEqual(WINDOW.height[1] + 1e-9);
      expect(-z).toBeGreaterThanOrEqual(WINDOW.ahead[0] - 1e-9);
      expect(-z).toBeLessThanOrEqual(WINDOW.ahead[1] + 1e-9);
      expect(distanceTo([x, y, z])).toBeLessThanOrEqual(WINDOW.distanceMost + 1e-9);
      expect(Math.abs(thrown.velocity[1] - thrown.gravity * thrown.passes)).toBeLessThan(1);
    }
  });

  it('passes where the head can turn to', () => {
    for (const thrown of all) {
      const { yaw, pitch } = lookAt(placeAt(thrown, thrown.passes));
      expect(Math.abs(yaw * DEG)).toBeLessThanOrEqual(50);
      expect(pitch * DEG).toBeGreaterThanOrEqual(-35);
      expect(pitch * DEG).toBeLessThanOrEqual(25);
    }
  });

  it('never throws two hazards in a row, throws every kind of them each day and never covers a fish with one', () => {
    for (const { throws } of plans) {
      throws.forEach((thrown, i) => expect(hazard(thrown) && i > 0 && hazard(throws[i - 1])).toBe(false));
      for (const kind of HAZARDS.kinds) expect(throws.some((t) => t.kind === kind && t.at <= HAZARDS.seenBy)).toBe(true);
      const covered = throws.filter((a) => hazard(a) && throws.some((b) => covers(a, b)));
      expect(covered).toEqual([]);
    }
  });

  it('opens day 1 with salmon through the middle', () => {
    for (const { day, throws } of plans) {
      if (day !== 1) continue;
      for (const thrown of throws.filter((t) => t.at < THROWS.introLength)) {
        expect(thrown.kind).toBe('salmon');
        expect(Math.abs(thrown.target[0])).toBeLessThanOrEqual(THROWS.introSpread[0]);
        expect(Math.abs(thrown.target[1])).toBeLessThanOrEqual(THROWS.introSpread[1]);
      }
    }
  });

  it('gets faster up to the last day, with more hazards and two at once from day 3', () => {
    expect(paceOf(1)).toMatchObject({ every: 1.5, gravity: 7.4, doubles: 0, hazards: 0.12 });
    expect(paceOf(2).every).toBeCloseTo(1.5 / 1.06);
    expect(paceOf(2).doubles).toBe(0);
    expect(paceOf(3).doubles).toBeGreaterThan(0);
    expect(paceOf(8).gravity).toBe(9.8);
    expect(paceOf(8).hazards).toBeCloseTo(0.3);
    expect(paceOf(8).every / (1 + paceOf(8).doubles)).toBeCloseTo(0.75, 2);
    expect(paceOf(12)).toEqual(paceOf(8));
    const count = (day) => plans.filter((p) => p.day === day).reduce((sum, p) => sum + p.throws.length, 0);
    expect(count(6)).toBeGreaterThan(count(1) * 1.3);
    for (const { day, throws } of plans) {
      const together = throws.some((t, i) => i > 0 && t.at === throws[i - 1].at);
      if (day < THROWS.doubleFrom) expect(together).toBe(false);
      expect(throws.at(-1).at).toBeLessThanOrEqual(LENGTHS.fishing - THROWS.lastBefore);
    }
  });

  it('makes about one fish in nine golden, and a golden one faster on the same kind of path', () => {
    const fish = all.filter((t) => !hazard(t));
    const golden = fish.filter((t) => t.kind === 'golden');
    expect(golden.length / fish.length).toBeGreaterThan(0.08);
    expect(golden.length / fish.length).toBeLessThan(0.14);
    for (const thrown of golden) expect(thrown.gravity).toBeGreaterThanOrEqual(THROWS.gravity * KINDS.golden.pace ** 2);
  });

  it('gives the same throws for the same seed and day, and others for another', () => {
    expect(planThrows(7, 3)).toEqual(planThrows(7, 3));
    expect(planThrows(7, 3)).not.toEqual(planThrows(8, 3));
    expect(planThrows(7, 3)).not.toEqual(planThrows(7, 4));
  });
});
