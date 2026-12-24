import { describe, expect, it } from 'vitest';
import {
  FREE, RISEN, RISE_TO, RISING, VIEWS, WATCHING, after, createLookout, dryStart, leftByItself, placeOnTheWay, turnBetween,
} from '../src/camera/rise.js';
import { createLayout } from '../src/city/layout.js';

const nowhere = () => null;
const flood = (front, level, depth = 3) => (x) => (x < front ? { level, depth, u: 0, w: 0 } : null);
const beach = VIEWS.beach.from;
// Seconds at which the camera leaves when the water is `floodAt(time)`, or null when it stays.
const leaves = (from, floodAt, until = 10) => {
  let time = 0;
  const lookout = createLookout((x, z) => floodAt(time)(x, z));
  for (; time < until; time += 1 / 30) if (lookout.covered(from, time)) return time;
  return null;
};

describe('the camera that gets out of the water', () => {
  it('stays while the water is far, low, thin or runs away', () => {
    expect(leaves(beach, () => nowhere)).toBe(null);
    expect(leaves(beach, (t) => flood(-300 + 20 * t, 8))).toBe(null);
    expect(leaves(beach, (t) => flood(20 * t, 1.5))).toBe(null);
    expect(leaves(beach, (t) => flood(20 * t, 8, 0.1))).toBe(null);
    expect(leaves(beach, (t) => flood(40 - 12 * t, 8))).toBe(null);
  });

  it('stays while water heaps up in front of the houses and does not come nearer', () => {
    const street = VIEWS.street.from;
    expect(leaves(street, (t) => (x) => (x < street[0] - 28 ? { level: 5 + 2 * t, depth: 6, u: 18, w: 0 } : { level: 6.6, depth: 2.6, u: 21, w: 0 }))).toBe(null);
  });

  it('leaves before a wave is there, and when water has risen up to it', () => {
    const wave = (speed) => leaves(beach, (t) => flood(beach[0] + speed * (t - 5), 6));
    for (const speed of [8, 16, 24]) {
      expect(5 - wave(speed), `a wave of ${speed} m/s`).toBeGreaterThan(0.6);
      expect(5 - wave(speed), `a wave of ${speed} m/s`).toBeLessThan(1.6);
    }
    const [, high] = VIEWS.street.from;
    const risen = leaves(VIEWS.street.from, (t) => flood(999, 4 + t));
    expect(4 + risen).toBeGreaterThan(high - 1.6);
    expect(4 + risen).toBeLessThan(high - 1);
  });

  it('never begins under water', () => {
    expect(dryStart(beach, nowhere)).toEqual(beach);
    expect(dryStart(beach, flood(999, 2, 0))).toEqual(beach);
    const [x, y, z] = dryStart(beach, flood(999, 9, 0));
    expect([x, z]).toEqual([beach[0], beach[2]]);
    expect(y).toBeGreaterThan(10);
  });

  it('belongs to the viewer from the first touch on, until the next viewpoint is chosen', () => {
    expect(after(FREE, 'chosen')).toBe(WATCHING);
    expect(after(WATCHING, 'covered')).toBe(RISING);
    expect(after(RISING, 'arrived')).toBe(RISEN);
    for (const mode of [WATCHING, RISING, RISEN, FREE]) {
      expect(after(after(mode, 'taken'), 'covered')).toBe(FREE);
      expect(after(after(mode, 'given'), 'covered')).toBe(FREE);
      expect(after(mode, 'chosen')).toBe(WATCHING);
    }
    expect(after(FREE, 'arrived')).toBe(FREE);
    expect([WATCHING, RISING, RISEN, FREE].map(leftByItself)).toEqual([false, true, true, false]);
    expect(() => after(FREE, 'lost')).toThrow(/use chosen/);
  });

  it('rises softly, straight up first and through no house', () => {
    const goal = VIEWS[RISE_TO].from;
    const houses = createLayout();
    for (const [name, { from }] of Object.entries(VIEWS)) {
      if (name === RISE_TO) continue;
      expect(placeOnTheWay(from, goal, 0).at).toEqual(from);
      placeOnTheWay(from, goal, 1).at.forEach((v, k) => expect(v).toBeCloseTo(goal[k], 9));
      const step = (part) => Math.hypot(...placeOnTheWay(from, goal, part + 0.01).at.map((v, k) => v - placeOnTheWay(from, goal, part).at[k]));
      expect(step(0)).toBeLessThan(0.05);
      expect(step(0.99)).toBeLessThan(0.05);
      for (let part = 0; part <= 1; part += 0.002) {
        const [x, y, z] = placeOnTheWay(from, goal, part).at;
        const aside = Math.hypot(x - from[0], z - from[2]);
        if (y - from[1] < 10) expect(aside, name).toBeLessThan((y - from[1]) * 0.35 + 0.01);
        const hit = houses.find((b) => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1 && y < b.ground + b.height + 0.5 && y > from[1] + 0.5);
        expect(hit, `the way up from ${name} runs through building ${hit?.id} at ${part.toFixed(2)}`).toBeUndefined();
      }
    }
  });

  it('turns the shorter way round', () => {
    expect(turnBetween(3, -3, 1)).toBeCloseTo(2 * Math.PI - 3, 9);
    expect(turnBetween(0.2, 0.6, 0.5)).toBeCloseTo(0.4, 9);
  });
});
