import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { FORE_METRES } from '../body/paw-shape.js';
import { clamp, mix, smooth } from '../place/noise.js';

// In the eye's own space (x right, y up, -z forward), so that paws and fish follow the head together.
export const HELD = [0, -0.02, -0.58];
export const MOUTH = [0, -0.2, -0.46];
export const GONE = [0, -0.55, -0.34];
const HIDDEN = [0.8, -0.56, -0.08];
const LONGEST = 0.9;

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

function elbowOf(camera, side, wrist) {
  const hidden = toWorld(camera, [side * HIDDEN[0], HIDDEN[1], HIDDEN[2]]);
  const away = hidden.map((v, i) => v - wrist[i]);
  const far = Math.hypot(...away);
  const long = clamp(far, FORE_METRES, LONGEST);
  return wrist.map((v, i) => v + (away[i] / far) * long);
}

function paw(camera, side, place, [pitch, yaw, roll, lean = 0], { spread = 2.4, curl = 0.4 } = {}) {
  const wrist = toWorld(camera, place);
  return {
    wrist, elbow: elbowOf(camera, side, wrist), q: camera.q.clone().multiply(turnOf(0, 0, side * lean)).multiply(turnOf(pitch, side * yaw, -side * roll)),
    spread, curl, load: 0, yaw: 0, pitch: 0, roll: 0, planted: false, since: 1, lift: 1,
  };
}

// Under and before the two ends of the fish, so that its flank stays in sight and the claws come over it. Lower at the
// head (`head` is its side), because otherwise the paw hides the eye and the jaws.
// `bite` turns the toes up past the flank and lets the claws come back over it, which is what the hit stop has to show.
export function grip(camera, fish, beat = 0, head = 1, bite = 0) {
  return SIDE.map((side) => {
    const give = Math.sin(beat + (side > 0 ? 2.2 : 0));
    const atHead = side === head;
    const place = add(fish, [
      side * mix(atHead ? 0.35 : 0.39, atHead ? 0.41 : 0.33, bite) + 0.008 * give,
      mix(atHead ? -0.21 : -0.14, atHead ? -0.22 : -0.21, bite) + 0.016 * give,
      mix(0.11, 0.13, bite) + 0.008 * Math.cos(beat),
    ]);
    const turned = [mix(1.24, 1.75, bite) + 0.07 * give, 0, mix(0.45, 0.1, bite), mix(atHead ? 0.54 : 0.82, atHead ? 0.76 : 0.86, bite) + 0.04 * give];
    return paw(camera, side, place, turned, { curl: mix(0.42, 0.6, bite) + 0.1 * give });
  });
}

export const clap = (camera, apart = 0) => SIDE.map((side) => paw(camera, side, [side * (0.11 + apart), -0.17, -0.62], [0.45, 0.2, 1.15], { curl: 0.25 }));

export function standing(state) {
  const elbow = state.elbow;
  return { ...state, elbow, q: turnOf(state.pitch, state.yaw, state.roll ?? 0), roll: 0, yaw: 0, pitch: 0 };
}

export function between(a, b, t, lift = [0, 0, 0]) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const arc = Math.sin(Math.PI * t);
  const wrist = lerp(a.wrist, b.wrist, t).map((v, i) => v + lift[i] * arc);
  const elbow = lerp(a.elbow, b.elbow, t).map((v, i) => v + lift[i] * arc * 0.5);
  const made = t < 0.5 ? a : b;
  return {
    ...made, wrist, elbow, q: a.q.clone().slerp(b.q, t),
    spread: mix(a.spread, b.spread, t), curl: mix(a.curl, b.curl, t), load: mix(a.load, b.load, t), lift: mix(a.lift ?? 0, b.lift ?? 0, t),
    planted: false, since: 1,
  };
}
