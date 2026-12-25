import { StorageBufferAttribute } from 'three/webgpu';
import { cross, int, storage } from 'three/tsl';
import { SQUARES } from './layout.js';
import { restOf } from '../play/motion.js';

export function createPoses() {
  const make = () => {
    const attribute = new StorageBufferAttribute(new Float32Array(SQUARES * 8), 4);
    for (let square = 0; square < SQUARES; square++) {
      const { position, quaternion } = restOf(square);
      attribute.array.set([...position.toArray(), 0, ...quaternion.toArray()], square * 8);
    }
    return { attribute, node: storage(attribute, 'vec4', SQUARES * 2).toReadOnly() };
  };
  const now = make();
  const before = make();
  return {
    now,
    before,
    array: now.attribute.array,
    keep() {
      before.attribute.array.set(now.attribute.array);
      before.attribute.needsUpdate = true;
    },
    changed() {
      now.attribute.needsUpdate = true;
    },
  };
}

export const poseNode = (buffer, square) => ({
  at: buffer.node.element(int(square).mul(2)),
  turn: buffer.node.element(int(square).mul(2).add(1)),
});

export const turned = (vector, q) => vector.add(cross(q.xyz, cross(q.xyz, vector).add(vector.mul(q.w))).mul(2));
