import { describe, expect, it } from 'vitest';
import { EACH, crumbsOf } from '../src/field/falling.js';
import { makeSlots } from '../src/field/heaps.js';
import { PIT, SOIL } from '../src/field/layout.js';
import { JERK, flightOf, landsAt } from '../src/play/motion.js';

const slots = makeSlots();
const flights = [[0, 3], [40, 11], [80, 60]].map(([square, slot]) => [square, flightOf(7, square, 2.5, slots[slot], slot)]);

describe('the crumbs a flying sod loses', () => {
  it('are the same every time the same flight is asked', () => {
    for (const [square, move] of flights) expect(crumbsOf(square, move)).toEqual(crumbsOf(square, move));
  });

  it('leave the sod during its flight and come to rest on the ground, not under it and not in the air', () => {
    for (const [square, move] of flights) {
      const { start, velocity, look } = crumbsOf(square, move);
      for (let k = 0; k < EACH; k++) {
        const [x, y, z, released] = start.slice(k * 4, k * 4 + 4);
        const [vx, vy, vz, time] = velocity.slice(k * 4, k * 4 + 4);
        expect(released).toBeGreaterThan(move.start);
        expect(released).toBeLessThan(landsAt(move) - JERK);
        expect(time).toBeGreaterThanOrEqual(0);
        expect(time, `crumb ${k} of ${square} falls for too long`).toBeLessThan(2);
        const rests = [x + vx * time, y + vy * time - 4.9 * time * time, z + vz * time];
        const inPit = Math.abs(rests[0]) < PIT && Math.abs(rests[2]) < PIT;
        const floor = inPit ? SOIL : 0;
        // A crumb that breaks loose lower than the ground it is over lies where it broke off.
        if (y > floor + 0.03) {
          expect(rests[1], `crumb ${k} of ${square}`).toBeGreaterThan(floor - 0.03);
          expect(rests[1], `crumb ${k} of ${square}`).toBeLessThan(floor + 0.09);
        }
        expect(look[k * 4]).toBeLessThan(0.015);
      }
    }
  });
});
