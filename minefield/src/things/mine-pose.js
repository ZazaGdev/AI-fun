import { Euler } from 'three';
import { SOIL, centreOf } from '../field/layout.js';
import { hash, smooth } from '../field/noise.js';
import { JERK } from '../play/motion.js';

// 6 cm and not 5 under the closed turf, because the lowest spot of a sod lies 1.5 cm below zero and the top of the ball would show there.
export const SUNK = 0.06;
// Higher once it is bare, because a dark ball that is half under dark earth does not read as a mine from the usual view.
export const BARE = 0.02;
export const RISE = 0.25;

const euler = new Euler();

export const mineShows = (start, time) => time >= start + JERK;

export function placeOf(seed, square) {
  const [x, z] = centreOf(square);
  return [x + (hash(seed, square, 91) * 2 - 1) * 0.012, z + (hash(seed, square, 92) * 2 - 1) * 0.012];
}

export function mineAt(seed, square, start, time, position, quaternion) {
  const own = (salt) => hash(seed, square, salt) * 2 - 1;
  const up = smooth(0, 1, (time - start - JERK) / RISE);
  const [x, z] = placeOf(seed, square);
  position.set(x, SOIL - SUNK + (SUNK - BARE) * up, z);
  quaternion.setFromEuler(euler.set(own(93) * 0.09, own(94) * 0.4, own(95) * 0.09, 'YXZ'));
}
