import { Vector3 } from 'three/webgpu';
import { SIDES } from '../src/body/gait.js';
import { FORE, UPPER, newBones, poseBones } from '../src/body/skeleton.js';

export function bonesOf(paw, state) {
  const [wrist, elbow, shoulder] = [state.wrist, state.elbow, state.shoulder].map((v) => new Vector3(...v));
  return poseBones(newBones(), SIDES[paw], { ...state, wrist, elbow, shoulder });
}

export function skinned(mesh, bones, k, from = mesh.positions) {
  const at = new Vector3();
  const point = new Vector3();
  for (let b = 0; b < 4; b++) point.addScaledVector(at.fromArray(from, k * 3).applyMatrix4(bones[mesh.bones[k * 4 + b]]), mesh.weights[k * 4 + b]);
  return point;
}

export const isHand = (mesh, k) => mesh.bones[k * 4] !== FORE && mesh.bones[k * 4] !== UPPER;
