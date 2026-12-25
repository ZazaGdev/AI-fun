import { describe, expect, it } from 'vitest';
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';
import { PER_SIDE, makeSlots } from '../src/field/heaps.js';
import { SOD, SQUARES, THICK, columnOf } from '../src/field/layout.js';
import { flightOf, poseOf } from '../src/play/motion.js';
import { DROP, PLATE_MIDDLE, SIGN, signAt } from '../src/things/sign-pose.js';

const GRASS = 0.035;

function box(position, quaternion, half) {
  const turn = new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(quaternion));
  const axes = [0, 1, 2].map((i) => new Vector3().setFromMatrix3Column(turn, i));
  return { position, axes, half };
}

// Two boxes are apart when some line exists on which their shadows do not meet.
function meet(a, b) {
  const apart = new Vector3().subVectors(b.position, a.position);
  const lines = [...a.axes, ...b.axes];
  for (const u of a.axes) for (const v of b.axes) lines.push(new Vector3().crossVectors(u, v));
  return lines.every((line) => {
    if (line.lengthSq() < 1e-8) return true;
    const reach = (one) => one.axes.reduce((sum, axis, i) => sum + Math.abs(axis.dot(line)) * one.half[i], 0);
    return Math.abs(apart.dot(line)) <= reach(a) + reach(b);
  });
}

describe('a sign coming down', () => {
  it('goes through its own flying sod on no square', () => {
    const slots = makeSlots();
    const pose = new Float32Array(12);
    const position = new Vector3();
    const quaternion = new Quaternion();
    const hits = [];
    for (const seed of [7, 2, 31]) {
      for (let square = 0; square < SQUARES; square++) {
        const sides = columnOf(square) < 4 ? [0] : columnOf(square) > 4 ? [1] : [0, 1];
        for (const index of sides.flatMap((side) => [0, 9, 21, 33].map((k) => side * PER_SIDE + k))) {
          const move = flightOf(seed, square, 0, slots[index], index);
          for (let time = DROP.after; time < 0.9; time += 0.008) {
            poseOf(square, time, move, 0, pose);
            const turn = new Quaternion(pose[4], pose[5], pose[6], pose[7]);
            const sod = box(new Vector3(pose[0], pose[1], pose[2]), turn, [SOD / 2, THICK / 2 + GRASS / 2, SOD / 2]);
            sod.position.add(new Vector3(0, GRASS / 2, 0).applyQuaternion(turn));
            signAt(seed, square, 0, time, position, quaternion);
            const tilted = quaternion.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -SIGN.tilt));
            const plate = box(PLATE_MIDDLE.clone().applyQuaternion(quaternion).add(position), tilted, [SIGN.wide / 2, SIGN.high / 2, 0.012]);
            if (meet(sod, plate)) {
              hits.push(`seed ${seed} square ${square} to ${index} at ${time.toFixed(2)} s`);
              break;
            }
          }
        }
      }
    }
    expect(hits.slice(0, 6), `${hits.length} of the flights: raise DROP.after in src/things/sign-pose.js or lower DROP.from`).toEqual([]);
  });
});
