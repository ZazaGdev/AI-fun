import { describe, expect, it } from 'vitest';
import { MOST_TURN, cycleOf, lobeAt, phaseAt, sinceOfPhase, weightOf } from '../src/cloud/flow.js';
import { dtOf, sinceAt, turnAt } from '../src/cloud/grid.js';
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
  it('finds the time of a phase again', () => {
    for (let since = 0; since <= 240; since += 0.73) expect(sinceOfPhase(phaseAt(since))).toBeCloseTo(since, 6);
    expect(sinceOfPhase(phaseAt(240))).toBeCloseTo(240, 6);
  });
  it('renews a set before the roll has turned it too far', () => {
    for (const set of [0, 1]) {
      for (let cycle = 1; ; cycle++) {
        const [start, end] = [0, 1].map((k) => sinceOfPhase(cycle + k - set * 0.5));
        if (end > 240) break;
        const step = (end - start) / 200;
        let turned = 0;
        for (let k = 0; k < 200; k++) turned += turnAt(start + (k + 0.5) * step) * step;
        expect(turned, `set ${set}, ${start.toFixed(1)} to ${end.toFixed(1)} s`).toBeLessThan(MOST_TURN * 1.002);
      }
    }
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
