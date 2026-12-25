import { describe, expect, it } from 'vitest';
import { cycleOf, lobeAt, weightOf } from '../src/cloud/flow.js';
import { dtOf, sinceAt } from '../src/cloud/grid.js';
import { HIT_AT, blastAt } from '../src/event/script.js';

describe('the carried detail', () => {
  it('starts a set anew only while it has no weight', () => {
    for (let step = 0; step < 3000; step++) {
      const since = sinceAt(step);
      for (const set of [0, 1]) {
        if (cycleOf(since + dtOf(step), set) !== cycleOf(since, set)) expect(weightOf(since, set), `set ${set} at ${since.toFixed(2)} s`).toBeLessThan(0.35);
      }
    }
  });
  it('always has one set in full or two in part', () => {
    for (let since = 0; since < 200; since += 0.37) expect(weightOf(since, 0) + weightOf(since, 1)).toBeCloseTo(1, 6);
  });
  it('has lobes of about 6 m early and 55 m at half a minute', () => {
    expect(lobeAt(0.5)).toBeGreaterThan(5);
    expect(lobeAt(0.5)).toBeLessThan(8);
    expect(lobeAt(30)).toBeGreaterThan(48);
    expect(lobeAt(30)).toBeLessThan(62);
  });
});

describe('the dome of the hit', () => {
  it('blinds in full for a quarter of a second and is gone within one', () => {
    expect(blastAt(HIT_AT - 0.01)).toBe(0);
    expect(blastAt(HIT_AT + 0.2)).toBe(1);
    expect(blastAt(HIT_AT + 1)).toBe(0);
  });
});
