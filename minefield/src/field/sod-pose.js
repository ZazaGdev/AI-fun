import { StorageBufferAttribute } from 'three/webgpu';
import { cross, int, storage, vec3 } from 'three/tsl';
import { SOD, SQUARES } from './layout.js';
import { restOf } from '../play/motion.js';

// Place and how far open, turn, bend: three rows of four a sod.
export const POSE = 12;

export function createPoses() {
  const make = () => {
    const attribute = new StorageBufferAttribute(new Float32Array(SQUARES * POSE), 4);
    for (let square = 0; square < SQUARES; square++) {
      const { position, quaternion } = restOf(square);
      attribute.array.set([...position.toArray(), 0, ...quaternion.toArray(), 0, 0, 0, 0], square * POSE);
    }
    return { attribute, node: storage(attribute, 'vec4', (SQUARES * POSE) / 4).toReadOnly() };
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

export const poseNode = (buffer, square) => {
  const first = int(square).mul(3);
  return { at: buffer.node.element(first), turn: buffer.node.element(first.add(1)), bend: buffer.node.element(first.add(2)) };
};

export const turned = (vector, q) => vector.add(cross(q.xyz, cross(q.xyz, vector).add(vector.mul(q.w))).mul(2));

const HALF_SQUARED = (SOD / 2) ** 2;

// A sod that lies over another sags at its ends, and everything that grows on it or hangs under it sags with it.
export const bent = (local, bend) => vec3(local.x, local.y.sub(local.x.mul(local.x).mul(bend.x).add(local.z.mul(local.z).mul(bend.y)).div(HALF_SQUARED)), local.z);
