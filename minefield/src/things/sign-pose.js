import { Euler, Quaternion, Vector3 } from 'three';
import { centreOf } from '../field/layout.js';
import { hash } from '../field/noise.js';
import { soilHeight } from '../field/soil-height.js';
import { JERK } from '../play/motion.js';

export const SIGN = { wide: 0.3, high: 0.3, corner: 0.024, up: 0.19, ahead: 0.014, tilt: 0.6, digit: 0.215 };
// Lower than 0.7 m, because from there a few signs would start inside their own sod (tests/signs.test.js).
export const DROP = { after: JERK + 0.28, falls: 0.12, from: 0.55, trembles: 0.25 };
export const PLATE_UP = new Vector3(0, Math.cos(SIGN.tilt), -Math.sin(SIGN.tilt));
export const PLATE_OUT = new Vector3(0, Math.sin(SIGN.tilt), Math.cos(SIGN.tilt));
export const PLATE_MIDDLE = new Vector3(0, SIGN.up, SIGN.ahead);

const euler = new Euler();
const rock = new Quaternion();
const axis = new Vector3();

// Kept, because every picture of a wave asks for all of them and the soil's height is dear to work out.
const rests = new Map();

export function restingSign(seed, square, position = new Vector3(), quaternion = new Quaternion()) {
  let rest = rests.get(square);
  if (rest?.seed !== seed) {
    const [x, z] = centreOf(square);
    const own = (salt) => hash(seed, square, salt) * 2 - 1;
    const at = new Vector3(x + own(61) * 0.012, 0, z + own(62) * 0.012);
    at.y = soilHeight(at.x, at.z) - 0.003;
    rest = { seed, at, turn: new Quaternion().setFromEuler(euler.set(0, own(63) * 0.122, own(64) * 0.087, 'YXZ')) };
    rests.set(square, rest);
  }
  position.copy(rest.at);
  quaternion.copy(rest.turn);
  return { position, quaternion };
}

export const signShows = (start, time) => time >= start + DROP.after;
export const signLands = (start) => start + DROP.after + DROP.falls;

export function signAt(seed, square, start, time, position, quaternion) {
  restingSign(seed, square, position, quaternion);
  const falling = time - start - DROP.after;
  if (falling < DROP.falls) {
    position.y += DROP.from * (1 - (Math.max(0, falling) / DROP.falls) ** 2);
    return;
  }
  const since = falling - DROP.falls;
  if (since >= DROP.trembles) return;
  const swing = 0.07 * Math.sin(2 * Math.PI * 14 * since) * (1 - since / DROP.trembles);
  quaternion.multiply(rock.setFromAxisAngle(axis.set(1, 0, (hash(seed, square, 65) - 0.5) * 0.8).normalize(), swing));
}
