import { describe, expect, it } from 'vitest';
import { PARTS, TOUCHING, worldBoxes } from '../src/build/parts.js';
import { CASE } from '../src/build/sizes.js';

const PLAY = 0.5;
const fans = PARTS.filter((p) => /^(top|side|bottom)-fan-\d$|^rear-fan$/.test(p.id));
const boxesOf = (p) => (p.id === 'rear-fan' ? PARTS.filter((c) => c.parent === p.id).flatMap((c) => worldBoxes(c)) : worldBoxes(p));
const span = (boxes) => [0, 1, 2].map((k) => (Math.min(...boxes.map((b) => b[k])) + Math.max(...boxes.map((b) => b[k + 3]))) / 2);

describe('the parts of the PC', () => {
  it('has ten fans: three under the radiator, three at the front end, three at the bottom, one at the rear', () => {
    expect(fans).toHaveLength(10);
    const where = (start) => fans.filter((p) => p.id.startsWith(start)).map((p) => span(boxesOf(p)));
    const [top, side, bottom, rear] = ['top', 'side', 'bottom', 'rear'].map(where);
    for (const [x, y] of top) expect([y > 150, Math.abs(x) < 200]).toEqual([true, true]);
    for (const [x, , z] of side) expect([x > 100, z < 0]).toEqual([true, true]);
    expect(new Set(side.map(([, y]) => Math.sign(Math.round(y / 100)))).size).toBe(3);
    for (const [, y] of bottom) expect(y).toBeLessThan(-180);
    expect(rear[0][0]).toBeLessThan(-200);
    expect([top.length, side.length, bottom.length, rear.length]).toEqual([3, 3, 3, 1]);
  });

  it('has two memory sticks, two drives on the board, one disk, one card and one supply', () => {
    const count = (re) => PARTS.filter((p) => re.test(p.id)).length;
    expect([count(/^memory-/), count(/^ssd-/), count(/^disk$/), count(/^graphics-card$/), count(/^power-supply$/)]).toEqual([2, 2, 1, 1, 1]);
  });

  it('names every part once, with a label and a parent that exists', () => {
    expect(new Set(PARTS.map((p) => p.id)).size).toBe(PARTS.length);
    for (const p of PARTS) {
      expect(p.label.length).toBeGreaterThan(2);
      if (p.parent) expect(PARTS.some((q) => q.id === p.parent)).toBe(true);
      if (!p.boxes.length) expect(PARTS.some((q) => q.parent === p.id)).toBe(true);
    }
  });

  it('keeps every part inside the case at home', () => {
    const out = PARTS.flatMap((p) => worldBoxes(p)
      .filter(([a, b, c, d, e, f]) => a < -CASE.x - PLAY || b < -CASE.y - PLAY || c < -CASE.z - PLAY || d > CASE.x + PLAY || e > CASE.y + PLAY || f > CASE.z + PLAY)
      .map(() => p.id));
    expect(out).toEqual([]);
  });

  it('puts no part inside another at home, except the pairs named in the list', () => {
    const named = (a, b) => TOUCHING.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
    const inside = [];
    for (let i = 0; i < PARTS.length; i++) {
      for (let j = i + 1; j < PARTS.length; j++) {
        const [a, b] = [PARTS[i], PARTS[j]];
        const hit = worldBoxes(a).some((m) => worldBoxes(b).some((n) => [0, 1, 2].every((k) => Math.min(m[k + 3], n[k + 3]) - Math.max(m[k], n[k]) > PLAY)));
        if (hit && !named(a.id, b.id)) inside.push(`${a.id} in ${b.id}`);
      }
    }
    expect(inside, 'move the part in src/build/sizes.js or parts.js, or name the pair in TOUCHING if the real parts do reach into each other').toEqual([]);
  });
});
