import { describe, expect, it } from 'vitest';
import { arrivalAt, frontAt } from '../src/blast/blast.js';
import { BEND, JOLT_FOR, MIST, SKIRT, SKIRT_UNTIL, bendAt, joltAt, mistAt, skirtRing, skirtStrength, skirtTable, thickAt } from '../src/blast/wave.js';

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

  it('leaves a skin of mist behind it, between 60 and 260 m, that is gone from the inside out', () => {
    expect(mistAt(-1).amount).toBe(0);
    expect(mistAt(MIST.from).amount).toBe(0);
    let last = 0;
    for (let since = MIST.from + 0.05; since < MIST.gone; since += 0.05) {
      const { radius, inner, amount } = mistAt(since);
      expect(radius, `the mist runs ahead of the front ${since.toFixed(2)} s after the hit`).toBeLessThan(frontAt(since));
      expect(radius).toBeGreaterThan(last);
      expect(radius + MIST.past).toBeLessThanOrEqual(MIST.far);
      expect(inner).toBeGreaterThanOrEqual(MIST.near);
      expect(amount).toBeGreaterThanOrEqual(0);
      last = radius;
    }
    const { radius, inner } = mistAt(MIST.stands);
    expect(radius - inner).toBeCloseTo(MIST.skin, 0);
    expect(mistAt(MIST.gone).inner).toBeCloseTo(mistAt(MIST.gone).radius + MIST.past, 0);
    expect(mistAt(MIST.gone).amount).toBe(0);
    expect(MIST.gone - MIST.stands).toBeLessThan(0.5);
  });

  it('raises dust from the streets as it passes, weaker with the distance and over before 24 s', () => {
    expect(skirtStrength(20)).toBe(0);
    expect(skirtStrength(60)).toBeGreaterThan(skirtStrength(200));
    expect(skirtStrength(SKIRT.reach)).toBe(0);
    expect(SKIRT_UNTIL, 'the skirt must be over 3 s after the hit, or it costs time after 24 s: shorten SKIRT.lasts').toBeLessThan(3);
    expect(skirtRing(-1)).toEqual([0, 0]);
    expect(skirtRing(SKIRT_UNTIL)).toEqual([0, 0]);
    expect(skirtRing(0.3)[1]).toBeCloseTo(frontAt(0.3), 3);
    const table = skirtTable(16);
    for (let k = 1; k < 16; k++) expect(table[k * 4]).toBeGreaterThan(table[(k - 1) * 4]);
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
