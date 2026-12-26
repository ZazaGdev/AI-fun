import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { clamp, mix, smooth } from '../place/noise.js';

// In the eye's own space (x right, y up, -z forward), so that jaws, paw and fish follow the head together.
export const JAW_DIP = (5.5 * Math.PI) / 180;
const JAW_AWAY = 0.55;
export const JAWS = [0, -Math.sin(JAW_DIP) * JAW_AWAY, -Math.cos(JAW_DIP) * JAW_AWAY];
export const THROAT = [0, -0.2, -0.45];
export const GONE = [0, -0.6, -0.33];

export const SIDE = [-1, 1];

const add = (a, b) => a.map((v, i) => v + b[i]);
export const lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
export const ease = (t) => smooth(0, 1, clamp(t, 0, 1));
export const bump = (from, to, t) => (t <= from || t >= to ? 0 : Math.sin((Math.PI * (t - from)) / (to - from)) ** 2);

const turnOf = (pitch, yaw, roll) => new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, 'YXZ'));

export function cameraOf(view) {
  return { at: [view.x, view.y, view.z], q: turnOf(view.pitch, view.yaw, view.roll) };
}

export const toWorld = (camera, place) => new Vector3(...place).applyQuaternion(camera.q).add(new Vector3(...camera.at)).toArray();
export const wayToWorld = (camera, way) => new Vector3(...way).applyQuaternion(camera.q).toArray();

function paw(camera, side, place, [pitch, yaw, roll, lean = 0], { spread = 2.4, curl = 0.4 } = {}) {
  const wrist = toWorld(camera, place);
  return {
    wrist, q: camera.q.clone().multiply(turnOf(0, 0, side * lean)).multiply(turnOf(pitch, side * yaw, -side * roll)),
    spread, curl, load: 0, yaw: 0, pitch: 0, roll: 0, planted: false, since: 1, lift: 1,
  };
}

// Under the fish and a little behind it, toes up past the flank, so that the claws come over it towards the eye.
export function under(camera, side, fish, give = 0) {
  const place = add(fish, [side * 0.21 + 0.008 * give, -0.238 + 0.012 * give, 0.03]);
  return paw(camera, side, place, [1.65 + 0.07 * give, 0, 0.12, 0.8 + 0.04 * give], { curl: 0.55 + 0.08 * give });
}

export function standing(state) {
  return { ...state, q: turnOf(state.pitch, state.yaw, state.roll ?? 0), roll: 0, yaw: 0, pitch: 0 };
}

export function between(a, b, t, lift = [0, 0, 0]) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const arc = Math.sin(Math.PI * t);
  const wrist = lerp(a.wrist, b.wrist, t).map((v, i) => v + lift[i] * arc);
  const made = t < 0.5 ? a : b;
  return {
    ...made, wrist, q: a.q.clone().slerp(b.q, t),
    spread: mix(a.spread, b.spread, t), curl: mix(a.curl, b.curl, t), load: mix(a.load, b.load, t), lift: mix(a.lift ?? 0, b.lift ?? 0, t),
    planted: false, since: 1,
  };
}
