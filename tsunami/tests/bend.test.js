import { describe, expect, it } from 'vitest';
import { STREAMING, WOOD } from '../src/city/wood.js';
import { createBend, createPlant, leanOf, stepBend, stepLimp } from '../src/damage/bend.js';

const DEGREES = 180 / Math.PI;
const wave = (time) => (time < 0 ? null : { depth: Math.min(4.5, time * 5), u: 12, w: 3 });

function run(plant, flowAt, seconds, step = stepBend) {
  const bend = createBend();
  const angles = [];
  for (let k = 0; k < seconds * 60; k++) {
    step(bend, plant, flowAt(k / 60));
    angles.push(leanOf(bend) * DEGREES);
  }
  return { bend, angles, fastest: Math.max(...angles.map((v, k) => (k ? Math.abs(v - angles[k - 1]) : v))) };
}

const until = (angles, goal) => angles.findIndex((v) => v > goal) / 60;

describe('a tree in the flood', () => {
  for (const [name, wood, soon] of [['palm', WOOD.palm(7.3), 0.6], ['street tree', WOOD.street(6), 0.5], ['yard tree', WOOD.yard(4.2), 0.5]]) {
    const plant = createPlant(wood);

    it(`${name}: goes over in more than ${soon} s and in less than 2.5 s, and never jumps`, () => {
      const { angles, fastest } = run(plant, wave, 4);
      expect(until(angles, 30)).toBeGreaterThan(soon);
      expect(until(angles, 30)).toBeLessThan(2.5);
      expect(fastest).toBeLessThan(2.5);
      expect(Math.max(...angles)).toBeLessThan(115);
    });

    it(`${name}: comes to rest in an even current`, () => {
      const { angles } = run({ ...plant, root: { ...plant.root, tears: undefined, most: 0.3 } }, () => ({ depth: 2, u: 5, w: 0 }), 40);
      const end = angles.slice(-60);
      expect(Math.max(...end) - Math.min(...end)).toBeLessThan(0.05);
    });
  }

  it('palm: its leaves stream out once they hang into fast water, slower than the water, and come back when it is gone', () => {
    const plant = createPlant(WOOD.palm(7.3));
    const { bend } = run(plant, () => ({ depth: 2.2, u: 9, w: 0 }), 3);
    expect(Math.hypot(...bend.crown)).toBeLessThan(0.15);
    const crown = [];
    for (let k = 0; k < 120; k++) { stepBend(bend, plant, { depth: 5.6, u: 16, w: 0 }); crown.push(Math.hypot(...bend.crown)); }
    const full = crown.findIndex((v) => v > STREAMING * 0.7) / 60;
    expect(full).toBeGreaterThan(0.35);
    expect(full).toBeLessThan(1.5);
    for (let k = 0; k < 900; k++) stepBend(bend, plant, null);
    expect(Math.hypot(...bend.crown)).toBeLessThan(0.05);
  });

  it('leans down the current', () => {
    const { bend } = run(createPlant(WOOD.palm(7.3)), () => ({ depth: 4, u: -3, w: 6 }), 3);
    expect(bend.stem[0]).toBeLessThan(0);
    expect(bend.stem[1] / bend.stem[0]).toBeCloseTo(-2, 1);
  });

  it('comes back slowly, swings past and stays a little bent, and then does not move at all', () => {
    const { bend, angles, fastest } = run(createPlant(WOOD.palm(7.3)), (time) => (time < 4 ? wave(time) : null), 60);
    const after = angles.slice(4 * 60);
    expect(after[0]).toBeGreaterThan(45);
    expect(after[20]).toBeGreaterThan(after[0] * 0.7);
    expect(Math.min(...after)).toBeLessThan(after.at(-1) - 1);
    expect(after.at(-1)).toBeGreaterThan(5);
    expect(after.at(-1)).toBeLessThan(35);
    expect(fastest).toBeLessThan(2.5);
    expect(bend.still).toBe(true);
    expect(bend.torn).toBe(false);
  });

  it('is torn out only after it has bent, and only where the current is strong', () => {
    const plant = createPlant(WOOD.street(6));
    const hit = run(plant, wave, 4);
    expect(hit.bend.torn).toBe(true);
    const calm = run(plant, () => ({ depth: 1.2, u: 2, w: 0 }), 60);
    expect(calm.bend.torn).toBe(false);
    expect(Math.max(...calm.angles)).toBeLessThan(6);
  });

  it('stays finite in water as fast and deep as it never gets, and is the same on every run', () => {
    const flow = (time) => ({ depth: 14 * Math.abs(Math.sin(time * 9)), u: 30 * Math.sin(time * 7), w: 25 * Math.cos(time * 5) });
    for (const wood of [WOOD.palm(6.8), WOOD.street(5.4), WOOD.yard(4.2)]) {
      const [one, two] = [run(createPlant(wood), flow, 30), run(createPlant(wood), flow, 30)];
      expect(one.angles.every((v) => Number.isFinite(v) && v < 200)).toBe(true);
      expect(one.bend).toEqual(two.bend);
    }
  });
});

describe('a bush in the flood', () => {
  it('lies down quickly but not from one picture to the next, and gets up again', () => {
    const { angles, fastest, bend } = run({ tall: 1.5 }, (time) => (time < 3 ? wave(time) : null), 12, stepLimp);
    expect(Math.max(...angles)).toBeGreaterThan(50);
    expect(until(angles, 30)).toBeGreaterThan(0.15);
    expect(fastest).toBeLessThan(4);
    expect(leanOf(bend)).toBe(0);
  });
});
