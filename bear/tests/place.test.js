import { describe, expect, it } from 'vitest';
import { KINDS, clearOfTrail, inSight, scatter, trees } from '../src/place/layout.js';
import { groundHeight } from '../src/place/ground-height.js';
import { nearEye } from '../src/place/clear.js';
import { LENGTH, eyeAt, offWay, pointAt } from '../src/place/path.js';

const wood = trees();
const things = scatter(wood);
const all = [...wood.near, ...wood.far, ...wood.young, ...wood.poles];

describe('the wood', () => {
  it('has its trees, near and far', () => {
    expect(wood.near.filter((t) => offWay(t.x, t.z) < 14).length).toBeGreaterThanOrEqual(14);
    expect(wood.near.filter((t) => offWay(t.x, t.z) <= 2.5).length).toBeGreaterThanOrEqual(3);
    expect(wood.far.length).toBeGreaterThan(250);
  });

  it('leaves the trail and the sight of the falls free of trees', () => {
    for (const tree of all) {
      expect(offWay(tree.x, tree.z) - tree.radius, `tree at ${tree.x.toFixed(1)}, ${tree.z.toFixed(1)}: move it in layout.js`).toBeGreaterThan(0.6);
      expect(inSight(tree.x, tree.z)).toBe(false);
    }
  });

  it('leaves no stone, stump or log on the trail', () => {
    for (const thing of things) {
      if (!KINDS[thing.kind].hard) continue;
      expect(offWay(thing.x, thing.z), `${thing.kind} at ${thing.x.toFixed(1)}, ${thing.z.toFixed(1)}: see clearOfTrail`).toBeGreaterThanOrEqual(clearOfTrail(thing.kind, thing.size) - 0.01);
    }
  });

  it('sinks every thing into the ground and floats none', () => {
    for (const thing of things) {
      if (thing.onRock) continue;
      const under = groundHeight(thing.x, thing.z);
      expect(thing.y, `${thing.kind} floats: put() in layout.js takes the lowest ground under it`).toBeLessThanOrEqual(under + 0.001);
      expect(under - thing.y).toBeLessThan(1);
    }
    for (const tree of all) expect(tree.y).toBeLessThan(groundHeight(tree.x, tree.z));
  });

  it('never has the eyes inside anything', () => {
    for (let s = 0; s <= LENGTH; s += 0.1) {
      const at = pointAt(s);
      const eye = at.y + eyeAt(s);
      for (const tree of all) {
        if (tree.young) continue;
        expect(Math.hypot(tree.x - at.x, tree.z - at.z)).toBeGreaterThan(tree.radius + 0.3);
      }
      for (const thing of things) {
        if (thing.onRock) continue;
        const k = KINDS[thing.kind];
        const near = Math.hypot(thing.x - at.x, thing.z - at.z) < k.reach * thing.size * 0.8 + 0.1;
        if (near) expect(eye, `${thing.kind} at ${s.toFixed(1)} m reaches the eyes`).toBeGreaterThan(thing.y + k.tall * thing.size + 0.05);
      }
    }
  });

  it('takes away what would slide past the eyes', () => {
    const at = pointAt(10);
    expect(nearEye([at.x + 0.3, at.y + eyeAt(10), at.z]), 'nearEye() in clear.js must catch a point 0.3 m beside the eyes').toBe(true);
    expect(nearEye([at.x + 1.5, at.y + eyeAt(10), at.z])).toBe(false);
  });

  it('is the same twice', () => {
    expect(scatter(trees())).toEqual(things);
  });
});
