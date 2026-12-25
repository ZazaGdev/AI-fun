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

export function mineAt(seed, square, start, time, position, quaternion) {
  const [x, z] = centreOf(square);
  const own = (salt) => hash(seed, square, salt) * 2 - 1;
  const up = smooth(0, 1, (time - start - JERK) / RISE);
  position.set(x + own(91) * 0.012, SOIL - SUNK + (SUNK - BARE) * up, z + own(92) * 0.012);
  quaternion.setFromEuler(euler.set(own(93) * 0.09, own(94) * 0.4, own(95) * 0.09, 'YXZ'));
}
