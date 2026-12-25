import { describe, expect, it } from 'vitest';
import { AIR_PRESSURE, SOUND, arrivalAt, frontAt, overAt, pressureAt, speedAt, windAt } from '../src/blast/blast.js';

describe('the blast', () => {
  it('has the known overpressures within 25 %', () => {
    for (const [r, kPa] of [[88, 83], [176, 24], [235, 16], [392, 8.3]]) {
      expect(pressureAt(r) / kPa, `${pressureAt(r).toFixed(1)} kPa at ${r} m, ${kPa} wanted: check the formula in pressureAt`).toBeGreaterThan(0.75);
      expect(pressureAt(r) / kPa).toBeLessThan(1.25);
    }
  });

  it('has a front that runs faster than sound, slows down and arrives ever later', () => {
    expect(speedAt(AIR_PRESSURE)).toBeGreaterThan(speedAt(10));
    expect(speedAt(0)).toBe(SOUND);
    let last = -1;
    for (let r = 0; r < 2000; r += 7) {
      expect(arrivalAt(r)).toBeGreaterThan(last);
      last = arrivalAt(r);
    }
    expect((arrivalAt(1500) - arrivalAt(1400)) / 100).toBeCloseTo(1 / SOUND, 4);
  });

  it('gives the radius back from the time it arrives', () => {
    for (const r of [3, 34, 90, 176, 330, 900]) expect(frontAt(arrivalAt(r))).toBeCloseTo(r, 1);
    expect(frontAt(-1)).toBe(0);
    expect(frontAt(0)).toBe(0);
  });

  it('pushes first, then pulls back longer and weaker, and is over', () => {
    const at = 100;
    const start = arrivalAt(at);
    expect(overAt(at, start - 0.01)).toBe(0);
    expect(windAt(at, start - 0.01)).toBe(0);
    const samples = Array.from({ length: 800 }, (_, k) => overAt(at, start + k * 0.001));
    const push = samples.filter((p) => p > 0);
    const pull = samples.filter((p) => p < 0);
    expect(samples[0]).toBeCloseTo(pressureAt(at), 3);
    expect(pull.length).toBeGreaterThan(push.length * 2);
    expect(-Math.min(...pull)).toBeLessThan(samples[0] * 0.3);
    expect(overAt(at, start + 3)).toBe(0);
    expect(windAt(at, start + 0.001)).toBeGreaterThan(40);
  });
});
