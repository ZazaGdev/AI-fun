import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeSlots } from '../src/field/heaps.js';
import { HALF, SOD } from '../src/field/layout.js';
import { createView } from '../src/picture/camera.js';
import { BELL_BOX, BOARD, CASE, DRUM, FEET as GROUND, onBoard, onDrum, trodden } from '../src/things/board-place.js';

const SIDE = BOARD.wide / 2 + 0.05;
const CORNERS = [-SIDE, 0, SIDE].flatMap((u) => [0, BOARD.high, CASE.v + CASE.high / 2 + 0.02].flatMap((v) => [0, CASE.deep + 0.03].map((w) => onBoard(u, v, w))));
const FEET = [-1.12, 1.12].map((u) => onBoard(u, -0.36, -0.05));
const POINTS = [...CORNERS, ...FEET, BELL_BOX.low, BELL_BOX.high];
const SHAPES = [['16 to 9', 1920, 1080], ['4 to 3', 1440, 1080], ['a small window of 16 to 9', 1280, 720]];

describe('the board behind the field', () => {
  for (const [name, width, height] of SHAPES) {
    const { camera } = createView(width, height);
    const seen = (point) => new Vector3(...point).project(camera);

    it(`is in the picture and clear of the top edge at ${name}`, () => {
      for (const point of POINTS) {
        const at = seen(point);
        expect(Math.abs(at.x)).toBeLessThan(0.95);
        expect(at.y).toBeLessThan(0.96);
      }
    });

    it(`hides no square at ${name}`, () => {
      const edge = seen([0, 0.02, -HALF]).y;
      for (const point of POINTS) expect(seen(point).y).toBeGreaterThan(edge + 0.02);
    });
  }

  it('stands clear of the heaps', () => {
    const reach = (SOD / 2) * Math.SQRT2;
    for (const slot of makeSlots()) expect(Math.abs(slot.position.x) - reach).toBeGreaterThan(SIDE);
  });

  it('shows numerals at least 20 pixels high in a window of 1280 by 720', () => {
    const { camera } = createView(1280, 720);
    const pixel = (point) => (1 - new Vector3(...point).project(camera).y) * 360;
    for (const counter of [0, 1]) {
      expect(pixel(onDrum(counter, 1, 0, -DRUM.face / 2)) - pixel(onDrum(counter, 1, 0, DRUM.face / 2))).toBeGreaterThan(20);
    }
  });

  it('has the grass trodden before it and left alone beside the field', () => {
    expect(trodden(0, BOARD.z + 0.2)).toBeLessThan(0.5);
    expect(trodden(1.9, BOARD.z)).toBe(1);
    expect(trodden(0, 0)).toBe(1);
    for (const [x, z] of GROUND) expect(trodden(x + 0.1, z)).toBeGreaterThan(1);
  });
});
