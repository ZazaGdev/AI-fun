import { describe, expect, it } from 'vitest';
import { EJECTA, ejectaGeometry, ejectaGround } from '../src/city/ejecta.js';
import { createLayout, inside } from '../src/city/layout.js';
import { MOST_TRIANGLES, craterGeometry } from '../src/ground/crater-mesh.js';
import { HIT } from '../src/ground/height.js';

const buildings = createLayout();
const geometry = ejectaGeometry(buildings);
const { pieces } = geometry.userData;
const position = geometry.getAttribute('position');
const corners = ({ from, to }) => Array.from({ length: to - from }, (_, k) => [position.getX(from + k), position.getY(from + k), position.getZ(from + k)]);

describe('the thrown slabs and stones', () => {
  it('stay under their triangle limits, the patch too', () => {
    expect(position.count / 3, 'lower EJECTA or draw more stones coarse in ejecta.js').toBeLessThanOrEqual(EJECTA.most);
    expect(craterGeometry().index.count / 3, 'widen SPACINGS in crater-mesh.js').toBeLessThanOrEqual(MOST_TRIANGLES);
  });

  it('are as many as planned', () => {
    const count = (kind) => pieces.filter((one) => one.kind === kind).length;
    expect([count('slab'), count('stone'), count('block')]).toEqual([EJECTA.slabs, EJECTA.stones, EJECTA.blocks]);
    for (const { kind, x, z } of pieces) if (kind === 'stone') {
      expect(Math.hypot(x - HIT.x, z - HIT.z)).toBeGreaterThanOrEqual(EJECTA.from);
      expect(Math.hypot(x - HIT.x, z - HIT.z)).toBeLessThanOrEqual(EJECTA.to);
    }
  });

  it('lie in no house', () => {
    const within = pieces.filter((one) => corners(one).some(([x, , z]) => buildings.some((b) => inside(b, x, z))));
    expect(within.length, 'give free() in ejecta.js more room for what reaches into a house').toBe(0);
  });

  it('neither float nor lie wholly under the ground', () => {
    for (const one of pieces) {
      const over = corners(one).map(([x, y, z]) => y - ejectaGround(x, z));
      expect(Math.min(...over), `a ${one.kind} at ${one.x.toFixed(1)} ${one.z.toFixed(1)} floats: settle() it`).toBeLessThan(0);
      expect(Math.max(...over), `a ${one.kind} at ${one.x.toFixed(1)} ${one.z.toFixed(1)} is buried: settle() it`).toBeGreaterThan(0.03);
    }
  });
});
