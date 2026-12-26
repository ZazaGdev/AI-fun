import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { clamp, mix, smooth } from '../place/noise.js';

// In the eye's own space (x right, y up, -z forward), so that jaws and fish follow the head together. Low in the
// picture, so that the snout covers the middle of the fish and its head and tail stand out on both sides.
export const JAWS = [0, -0.22, -0.5];
export const THROAT = [0, -0.32, -0.46];
export const GONE = [0, -0.68, -0.36];

export const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
export const ease = (t) => smooth(0, 1, clamp(t, 0, 1));
export const bump = (from, to, t) => (t <= from || t >= to ? 0 : Math.sin((Math.PI * (t - from)) / (to - from)) ** 2);

const turnOf = (pitch, yaw, roll) => new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, 'YXZ'));

export function cameraOf(view) {
  return { at: [view.x, view.y, view.z], q: turnOf(view.pitch, view.yaw, view.roll) };
}

export const toWorld = (camera, place) => new Vector3(...place).applyQuaternion(camera.q).add(new Vector3(...camera.at)).toArray();
export const wayToWorld = (camera, way) => new Vector3(...way).applyQuaternion(camera.q).toArray();
