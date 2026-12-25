import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { SOIL, SQUARES, centreOf } from '../src/field/layout.js';
import { topAt } from '../src/field/sod-shape.js';
import { JERK, restOf } from '../src/play/motion.js';
import { BARE, RISE, SUNK, mineAt, mineShows } from '../src/things/mine-pose.js';
import { BALL, CLEAR, HORNS, mineGeometry, tipOf } from '../src/things/mine-shape.js';

const SEEDS = [1, 7, 4242];
const CLOSED = -10;
const points = (() => {
  const { array, count } = mineGeometry().attributes.position;
  return Array.from({ length: count }, (_, i) => new Vector3().fromArray(array, i * 3));
})();

const position = new Vector3();
const quaternion = new Quaternion();
const at = new Vector3();

describe('a mine', () => {
  it('lies wholly under the closed turf of every square, whichever way it is turned', () => {
    // The lowest a sod can be is its rest: hover only raises it.
    let closest = Infinity;
    let where = '';
    for (const seed of SEEDS) {
      for (let square = 0; square < SQUARES; square++) {
        const sod = restOf(square);
        const back = sod.quaternion.clone().invert();
        mineAt(seed, square, 0, CLOSED, position, quaternion);
        for (const point of points) {
          at.copy(point).applyQuaternion(quaternion).add(position);
          if (at.y < -0.04) continue;
          at.sub(sod.position).applyQuaternion(back);
          const room = topAt(square, at.x, at.z) - at.y;
          if (room < closest) {
            closest = room;
            where = `square ${square}, seed ${seed}`;
          }
        }
      }
    }
    expect(closest, `the mine comes out of the sod at ${where}: sink it in mine-pose.js or draw it in mine-shape.js`).toBeGreaterThan(0.0005);
  });

  it('stands higher once it is bare, with three horns well clear of the soil', () => {
    for (const seed of SEEDS) {
      for (let square = 0; square < SQUARES; square += 7) {
        mineAt(seed, square, 0, 10, position, quaternion);
        expect(position.y).toBeCloseTo(SOIL - BARE, 5);
        const tips = HORNS.map((_, k) => tipOf(k).applyQuaternion(quaternion).add(position).y - SOIL);
        for (const tip of tips.slice(0, CLEAR)) expect(tip).toBeGreaterThan(0.07);
        for (const tip of tips.slice(CLEAR)) expect(tip).toBeLessThan(0.06);
        expect(position.y + BALL - SOIL).toBeGreaterThan(0.11);
      }
    }
  });

  it('is shown once its sod has jerked loose, and rises while the sod flies off', () => {
    expect(mineShows(2, 2 + JERK - 0.001)).toBe(false);
    expect(mineShows(2, 2 + JERK)).toBe(true);
    mineAt(7, 40, 2, 2 + JERK, position, quaternion);
    expect(position.y).toBeCloseTo(SOIL - SUNK, 5);
    mineAt(7, 40, 2, 2 + JERK + RISE / 2, position, quaternion);
    expect(position.y).toBeGreaterThan(SOIL - SUNK + 0.01);
    expect(position.y).toBeLessThan(SOIL - BARE - 0.01);
    const [x, z] = centreOf(40);
    expect(Math.hypot(position.x - x, position.z - z)).toBeLessThan(0.02);
  });
});
