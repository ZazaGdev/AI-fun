import { Quaternion, Vector3 } from 'three';
import { centreOf } from '../field/layout.js';
import { hash, smooth } from '../field/noise.js';
import { HEIGHT } from './cloth.js';

export const ROD = { radius: 0.006, long: 0.42, sunk: 0.03, left: 0.08, upper: 0.372 };
export const EYE_HEIGHTS = [ROD.upper - HEIGHT, ROD.upper];
export const SET = { from: 0.35, falls: 0.09, jolt: 0.2 };
export const PULL = { up: 0.3, time: 0.15 };
export const TIP_OVER = { time: 0.5, angle: 1.5 };
export const WON_APART = 0.06;

const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(0, 0, 1);
const axis = new Vector3();
const turn = new Quaternion();
const arm = new Vector3();

export const flagShows = (entry, time) => time >= entry.from && (entry.gone === undefined || time < entry.gone + PULL.time);

export const fallenShare = (entry, time) => (entry.falls === undefined ? 0 : Math.min(1, Math.max(0, (time - entry.falls) / TIP_OVER.time)));

export function flagAt(seed, square, entry, time, top, position, quaternion) {
  if (!flagShows(entry, time)) return 0;
  const [x, z] = centreOf(square);
  const own = (salt) => hash(seed, square, salt) * 2 - 1;
  position.set(x - ROD.left + own(81) * 0.008, top - ROD.sunk, z + own(82) * 0.012);
  quaternion.setFromAxisAngle(axis.set(own(83), 0, own(84)).normalize(), 0.025 + Math.abs(own(85)) * 0.05);

  const since = time - entry.from;
  if (since < SET.falls) {
    position.y += SET.from * (1 - (since / SET.falls) ** 2);
  } else if (since < SET.falls + SET.jolt) {
    const jolt = since - SET.falls;
    const dying = (1 - jolt / SET.jolt) ** 2;
    position.y -= 0.014 * Math.sin(Math.PI * Math.min(1, jolt / 0.07));
    quaternion.premultiply(turn.setFromAxisAngle(axis.set(own(86) * 0.5, 0, 1).normalize(), 0.11 * Math.sin(2 * Math.PI * 11 * jolt) * dying));
  }

  const fallen = fallenShare(entry, time);
  if (fallen > 0) {
    const after = time - entry.falls - TIP_OVER.time;
    const bounce = after > 0 && after < 0.2 ? 0.09 * Math.sin((after / 0.2) * Math.PI) * (1 - after / 0.2) : 0;
    turn.setFromAxisAngle(SIDE, -(TIP_OVER.angle * fallen * fallen - bounce));
    // Because a rod knocked over turns where it leaves the turf, not at its buried foot.
    arm.set(0, ROD.sunk * (1 - fallen), 0);
    const pivot = position.y + ROD.sunk;
    position.y = pivot;
    position.sub(arm.applyQuaternion(turn));
    quaternion.premultiply(turn);
  }

  if (entry.gone === undefined || time < entry.gone) return 1;
  const pulled = (time - entry.gone) / PULL.time;
  position.y += PULL.up * smooth(0, 1, pulled);
  return Math.max(0.001, 1 - pulled ** 2);
}

export function eyeletsOf(position, quaternion, low, high) {
  EYE_HEIGHTS.forEach((height, e) => {
    arm.copy(UP).multiplyScalar(height).applyQuaternion(quaternion).add(position);
    arm.toArray(e ? high : low);
  });
}
