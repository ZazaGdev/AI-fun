import { describe, expect, it } from 'vitest';
import { box, corners, highest, lowest, overlap } from '../src/field/boxes.js';
import { BEND, HIGHEST, PER_SIDE, createSlotUnder, makeSlots } from '../src/field/heaps.js';
import { HALF, PIT, SQUARES } from '../src/field/layout.js';

const slots = makeSlots();
const boxes = slots.map((slot) => box(slot.position, slot.quaternion));
const BEHIND = -3.55;

describe('the heaps beside the field', () => {
  it('have room for every sod on either side', () => {
    expect(slots).toHaveLength(2 * PER_SIDE);
    expect(PER_SIDE).toBeGreaterThanOrEqual(Math.ceil(SQUARES / 2));
  });

  it('never let two sods go 3.5 cm into each other: see PRESS in src/field/heaps.js', () => {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j]), `slots ${i} and ${j}`).toBeLessThan(0.035);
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
      expect(lowest(one), `slot ${i} is in the ground`).toBeGreaterThan(-0.025);
    });
  });

  it('let no sod hang in the air: each rests on the ground or on a sod laid before it', () => {
    boxes.forEach((one, i) => {
      const lower = box(one.position.clone().setY(one.position.y - 0.03), one.quaternion);
      const side = Math.floor(i / PER_SIDE) * PER_SIDE;
      const carried = lowest(lower) < 0 || boxes.slice(side, i).some((other) => overlap(lower, other) > 0);
      expect(carried, `slot ${i} hangs`).toBe(true);
    });
  });

  it('lie every way and not in rows: about half upside down, turns all round, none bent more than allowed', () => {
    const flipped = slots.filter((slot) => slot.flipped).length / slots.length;
    expect(flipped).toBeGreaterThan(0.3);
    expect(flipped).toBeLessThan(0.7);
    const quarters = new Set(boxes.map((one) => Math.floor(((Math.atan2(one.axes[0].z, one.axes[0].x) + Math.PI) / (Math.PI / 2)) % 4)));
    expect(quarters.size).toBe(4);
    for (const slot of slots) for (const bend of slot.bend) expect(Math.abs(bend)).toBeLessThanOrEqual(BEND);
  });

  it('name the first slot that covers a place, so that the grass under it lies down with that sod', () => {
    const under = createSlotUnder(slots);
    slots.forEach((slot, i) => expect(under(slot.position.x, slot.position.z)).toBeLessThanOrEqual(i));
    expect(under(0, 0)).toBe(-1);
  });

  it('are the same every time', () => {
    const again = makeSlots();
    expect(again.map((slot) => slot.position.toArray())).toEqual(slots.map((slot) => slot.position.toArray()));
  });
});
