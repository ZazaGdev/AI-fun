import { describe, expect, it } from 'vitest';
import { box, corners, highest, lowest, overlap } from '../src/field/boxes.js';
import { PER_SIDE, makeSlots } from '../src/field/heaps.js';
import { HALF, PIT, SQUARES } from '../src/field/layout.js';

const slots = makeSlots();
const boxes = slots.map((slot) => box(slot.position, slot.quaternion));
const BEHIND = -3.55;
const HIGHEST = 0.4;

describe('the heaps beside the field', () => {
  it('have room for every sod on either side', () => {
    expect(slots).toHaveLength(2 * PER_SIDE);
    expect(PER_SIDE).toBeGreaterThanOrEqual(Math.ceil(SQUARES / 2));
  });

  it('never let two sods go 2 cm into each other: change the spots in src/field/heaps.js', () => {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j]), `slots ${i} and ${j}`).toBeLessThan(0.02);
    }
  });

  it('keep out of the field, its front and the place of the board, and stay low', () => {
    boxes.forEach((one, i) => {
      for (const at of corners(one)) {
        expect(Math.abs(at.x), `slot ${i} reaches into the field`).toBeGreaterThan(PIT);
        expect(at.z, `slot ${i} stands before the field`).toBeLessThan(HALF);
        expect(at.z, `slot ${i} goes too far back`).toBeGreaterThan(BEHIND);
      }
      expect(highest(one), `slot ${i} is too high`).toBeLessThanOrEqual(HIGHEST);
      expect(lowest(one), `slot ${i} is in the ground`).toBeGreaterThan(-0.02);
    });
  });

  it('let no sod hang in the air: each rests on the ground or on a sod laid before it', () => {
    boxes.forEach((one, i) => {
      const lower = box(one.position.clone().setY(one.position.y - 0.02), one.quaternion);
      const side = Math.floor(i / PER_SIDE) * PER_SIDE;
      const carried = lowest(lower) < 0 || boxes.slice(side, i).some((other) => overlap(lower, other) > 0);
      expect(carried, `slot ${i} hangs`).toBe(true);
    });
  });

  it('are the same every time', () => {
    const again = makeSlots();
    expect(again.map((slot) => slot.position.toArray())).toEqual(slots.map((slot) => slot.position.toArray()));
  });
});
