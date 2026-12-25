import { describe, expect, it } from 'vitest';
import { arrivalAt, frontAt } from '../src/blast/blast.js';
import { BEND, JOLT_FOR, bendAt, joltAt, thickAt } from '../src/blast/wave.js';

describe('the front in the air', () => {
  it('bends the picture most near the strike, weaker as it goes, and not at all past 900 m', () => {
    expect(bendAt(0)).toBe(0);
    expect(bendAt(frontAt(0.05))).toBe(BEND.most);
    let last = BEND.most;
    for (let r = 100; r <= BEND.gone; r += 25) {
      expect(bendAt(r), `the bend grows again at ${r} m: bendAt must only fall with the distance`).toBeLessThanOrEqual(last);
      last = bendAt(r);
    }
    expect(bendAt(235)).toBeGreaterThan(5);
    expect(bendAt(BEND.gone)).toBe(0);
  });

  it('has a shell that grows thicker with the distance, within its bounds', () => {
    expect(thickAt(50)).toBe(3);
    expect(thickAt(250)).toBeGreaterThan(thickAt(150));
    expect(thickAt(2000)).toBe(9);
  });

  it('shakes the camera once, for as long as the front takes to pass', () => {
    for (const away of [100, 168, 252, 294]) {
      const at = arrivalAt(away);
      expect(joltAt(at - 0.001, away)).toBe(0);
      expect(joltAt(at + JOLT_FOR / 2, away), `no jolt at ${away} m when the front is there`).toBeGreaterThan(0.5);
      expect(joltAt(at + JOLT_FOR + 0.001, away)).toBe(0);
      expect(joltAt(at + 1, away)).toBe(0);
    }
    expect(joltAt(arrivalAt(BEND.gone) + JOLT_FOR / 2, BEND.gone)).toBe(0);
  });
});
