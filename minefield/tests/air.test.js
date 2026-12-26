import { describe, expect, it } from 'vitest';
import { PERIOD, flowAt } from '../src/blast/air/flow.js';
import { CELL, ENDS, MOST_A_PICTURE, ORIGIN, PER_BLAST, SIZE, STEP, THINS_FROM, boundsOf, fadeRate, stepsDue, stepsIn, writeBlast } from '../src/blast/air/grid.js';
import { blastsOf } from '../src/blast/script.js';
import { HALF, SOIL } from '../src/field/layout.js';

const blasts = blastsOf({ mines: [42, 33, 50, 11, 20, 64, 70, 8, 58, 25], hit: 42, seed: 7, start: 10 });
const first = blasts[0].at;

describe('the box of air', () => {
  it('lies on the soil and covers the whole field', () => {
    expect(ORIGIN[1]).toBe(SOIL);
    expect(SIZE).toEqual([96, 48, 96].map((n) => n * CELL));
    expect(-ORIGIN[0]).toBeGreaterThan(HALF + 1);
  });

  it('takes one step a sixtieth from the first blast on, at most two a picture', () => {
    expect(stepsDue(blasts, first - 0.1, 0)).toBe(0);
    expect(stepsDue([], first, 0)).toBe(0);
    let now = first;
    let done = 0;
    for (let picture = 1; picture <= 300; picture++) {
      now += 1 / 60;
      done += stepsDue(blasts, now, done);
      expect(done).toBe(picture);
    }
    expect(stepsDue(blasts, first + 2, 0)).toBe(MOST_A_PICTURE);
  });

  it('stops after its end, with a thousandth of the matter left by then', () => {
    const last = blasts.at(-1).at;
    expect(stepsIn(blasts) * STEP).toBeCloseTo(last + ENDS - first, 1);
    expect(stepsDue(blasts, last + 60, stepsIn(blasts))).toBe(0);
    let left = 1;
    for (let since = 0; since < ENDS; since += STEP) left *= Math.exp(-fadeRate(since) * STEP);
    expect(left).toBeLessThan(0.00105);
    expect(left).toBeGreaterThan(0.0009);
    expect(fadeRate(THINS_FROM)).toBe(0);
  });

  it('writes a blast with its place, its own moment and its fingers', () => {
    const into = new Float32Array(2 * PER_BLAST * 4);
    writeBlast(into, 1, blasts[1], first, [{ p: [1, 0, 2], release: first + 1.2, v: [3, 4, 5], drag: 0.5 }]);
    const at = PER_BLAST * 4;
    expect(into[at]).toBeCloseTo(blasts[1].x);
    expect(into[at + 2]).toBeCloseTo(blasts[1].at - first);
    const [vx, vy, vz] = into.slice(at + 4, at + 7);
    expect(Math.hypot(vx, vy, vz)).toBeCloseTo(blasts[1].fingers[0].speed * blasts[1].strength ** 0.3, 4);
    expect(vy).toBeGreaterThan(Math.hypot(vx, vz));
    expect(into.slice(0, at).every((v) => v === 0)).toBe(true);
    expect(into.slice(at + 23 * 4, at + 23 * 4 + 4)).toEqual(new Float32Array([1, 0, 2, 1.2]));
  });

  it('writes the same numbers whatever the game\'s clock stood at', () => {
    const written = [3.1, 517.73].map((start) => {
      const list = blastsOf({ mines: [42, 33, 50], hit: 42, seed: 7, start });
      const into = new Float32Array(PER_BLAST * 4);
      writeBlast(into, 0, list[1], list[0].at, [{ p: [1, 0, 2], release: Math.fround(list[1].at + 0.05317), v: [3, 4, 5], drag: 0.5 }]);
      return into;
    });
    expect(written[0]).toEqual(written[1]);
  });

  it('carries two sets of noise, and starts one anew only while it shows nothing', () => {
    for (let steps = 1; steps < 600; steps++) {
      const sets = [0, 1].map((set) => flowAt(steps, set));
      expect(sets[0].weight + sets[1].weight).toBeCloseTo(1, 6);
      for (const [k, set] of sets.entries()) if (set.fresh) expect(flowAt(steps, k).weight).toBeLessThan(2 * STEP / PERIOD + 1e-6);
    }
    expect(flowAt(1, 0).fresh).toBe(false);
    expect(flowAt(1, 0).offset).toEqual(flowAt(2, 0).offset);
  });

  it('is drawn only where dust can be, and never outside itself', () => {
    expect(boundsOf(blasts, first - 1)).toBe(null);
    const early = boundsOf(blasts, first + 0.1);
    const late = boundsOf(blasts, first + 9);
    expect(early.high[0] - early.low[0]).toBeLessThan(4);
    expect(late.high[0] - late.low[0]).toBeGreaterThan(early.high[0] - early.low[0]);
    for (let k = 0; k < 3; k++) {
      expect(late.low[k]).toBeGreaterThanOrEqual(ORIGIN[k]);
      expect(late.high[k]).toBeLessThanOrEqual(ORIGIN[k] + SIZE[k] + 1e-9);
    }
  });
});
