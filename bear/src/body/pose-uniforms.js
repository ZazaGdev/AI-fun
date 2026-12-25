import { Matrix4, Vector3 } from 'three/webgpu';
import { attribute, uniform, uniformArray } from 'three/tsl';
import { BONES, newBones } from './skeleton.js';

export function createPose() {
  const now = newBones();
  const before = newBones();
  const nowNode = uniformArray(now, 'mat4');
  const beforeNode = uniformArray(before, 'mat4');
  const sway = uniform(new Vector3());
  const swayBefore = uniform(new Vector3());
  const ground = uniform(0);
  return {
    now, before, sway, swayBefore, ground, nowNode, beforeNode,
    keep() {
      for (let i = 0; i < BONES; i++) before[i].copy(now[i]);
      swayBefore.value.copy(sway.value);
    },
    shift(dz) {
      const move = new Matrix4().makeTranslation(0, 0, dz);
      for (const bone of before) bone.premultiply(move);
    },
  };
}

export function skinOf(node, bones, weights) {
  return node.element(bones.x.toInt()).mul(weights.x)
    .add(node.element(bones.y.toInt()).mul(weights.y))
    .add(node.element(bones.z.toInt()).mul(weights.z))
    .add(node.element(bones.w.toInt()).mul(weights.w));
}

export const meshBones = () => [attribute('boneIds', 'vec4'), attribute('boneWeights', 'vec4')];
