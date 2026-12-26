import { Matrix4, Quaternion, Vector3 } from 'three';
import { LENGTHS } from './parts.js';

const CYCLE = 1.24;
const HIP = 0.93;
const ANKLE = 0.075;
const REACH = 0.845;
const SHOULDER = { x: 0.212, y: 1.43 };
const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);

const clamp = (x) => Math.min(1, Math.max(0, x));
export const soft = (x) => x * x * (3 - 2 * x);
const v = (x, y, z) => new Vector3(x, y, z);

// How far a bot still has to go, which is what its step is timed by: the feet cover the way the body does.
export function remainingOf(level, bot) {
  const [x, z] = level.places[bot.place];
  return bot.state === 'walk' ? Math.hypot(x - bot.x, z - bot.z) : 0;
}

export function raisedAt(state, time, aimed = -Infinity, fired = -Infinity) {
  const raising = state === 'aim' ? soft(clamp((time - aimed) / 0.22)) : 0;
  const lowering = time >= fired ? 1 - soft(clamp((time - fired - 0.3) / 0.5)) : 0;
  return Math.max(raising, lowering);
}

function joint(from, to, a, b, pole) {
  const way = to.clone().sub(from);
  const far = Math.min(Math.max(way.length(), Math.abs(a - b) + 1e-3), a + b - 1e-4);
  way.normalize();
  const cos = clamp((a * a + far * far - b * b) / (2 * a * far));
  const side = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
  return {
    mid: from.clone().addScaledVector(way, a * cos).addScaledVector(side, a * Math.sqrt(1 - cos * cos)),
    end: from.clone().addScaledVector(way, far),
  };
}

function footAt(distance, leg, stride) {
  const u = (((distance / CYCLE + leg * 0.5) % 1) + 1) % 1;
  if (u < 0.5) return { ahead: (CYCLE / 4 - u * CYCLE) * stride, lift: 0 };
  const k = (u - 0.5) * 2;
  return { ahead: (-CYCLE / 4 + soft(k) * (CYCLE / 2)) * stride, lift: Math.sin(k * Math.PI) * 0.11 * stride };
}

// Where every part of a figure is, from the bot's own state alone, so that a replay and the pieces get the same.
export function poseOf({ x, z, facing, remaining = 0, raised = 0 }) {
  const stride = clamp(remaining / 0.4) * (1 - raised);
  const distance = -remaining;
  const beat = (distance / CYCLE) * Math.PI * 2;
  const feet = [0, 1].map((leg) => footAt(distance, leg, stride));
  const hipY = Math.min(HIP - 0.008, ...feet.map((foot) => ANKLE + foot.lift + Math.sqrt(Math.max(0, REACH * REACH - foot.ahead * foot.ahead))));
  const bob = hipY - HIP;
  const sway = Math.sin(beat) * 0.022 * stride;
  const twist = Math.sin(beat) * 0.13 * stride;

  const root = new Matrix4().compose(v(x, 0, z), new Quaternion().setFromAxisAngle(UP, facing), ONE);
  const parts = [];
  // The figure faces -z, so its right hand is at +x.
  const put = (name, type, position, quaternion = new Quaternion(), scale = ONE) => {
    const matrix = new Matrix4().compose(position, quaternion, scale).premultiply(root);
    parts.push({ name, type, matrix });
  };
  const ball = (name, position, radius) => put(name, 'ball', position, new Quaternion(), v(radius, radius, radius));
  const between = (name, type, from, to) => put(name, type, from.clone().add(to).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(v(0, -1, 0), to.clone().sub(from).normalize()));
  const turned = (yaw, pitch = 0, roll = 0) => new Quaternion().setFromAxisAngle(UP, yaw).multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), pitch)).multiply(new Quaternion().setFromAxisAngle(v(0, 0, 1), roll));
  const lean = -0.06 * stride;

  put('hips', 'hips', v(sway, 0.985 + bob, 0), turned(-twist * 0.6, 0, -sway));
  put('belly', 'belly', v(sway * 0.6, 1.13 + bob, lean * 0.3), turned(twist * 0.3, lean));
  put('chest', 'chest', v(sway * 0.3, 1.34 + bob, lean * 0.6), turned(twist + raised * 0.06, lean));
  put('neck', 'neck', v(sway * 0.2, 1.515 + bob, lean * 0.9));
  put('head', 'head', v(sway * 0.2, 1.662 + bob, lean), turned(raised * 0.03, -0.05 * raised + lean * 0.5, -0.07 * raised));

  for (const leg of [0, 1]) {
    const s = leg ? 1 : -1;
    const foot = feet[leg];
    const hip = v(s * 0.094 + sway, hipY, 0);
    const ankle = v(s * 0.104, ANKLE + foot.lift, -foot.ahead);
    const { mid, end } = joint(hip, ankle, LENGTHS.thigh, LENGTHS.shin, v(s * 0.06, 0, -1));
    ball(`hipball${leg}`, hip, 0.062);
    between(`thigh${leg}`, 'thigh', hip, mid);
    ball(`knee${leg}`, mid, 0.046);
    between(`shin${leg}`, 'shin', mid, end);
    ball(`ankle${leg}`, v(end.x, end.y - 0.006, end.z - 0.004), 0.034);
    put(`foot${leg}`, 'foot', v(end.x, end.y - 0.046, end.z - 0.045), turned(-s * 0.08, foot.lift * 2.2));
  }

  let gun = null;
  for (const arm of [0, 1]) {
    const s = arm ? 1 : -1;
    const shoulder = v(s * SHOULDER.x + sway * 0.3, SHOULDER.y + bob, lean * 0.6).applyAxisAngle(UP, twist * 0.5);
    const swing = Math.sin(beat + arm * Math.PI) * stride;
    const loose = v(s * 0.265 + sway * 0.3, 0.915 + bob + Math.abs(swing) * 0.04, -0.03 - swing * 0.2);
    const held = arm ? v(0.172, 1.27, -0.27) : v(-0.25, 1.02 + bob, -0.06);
    const target = loose.lerp(held, raised);
    const pole = v(s * (0.45 + 0.2 * raised), -0.35 * raised, 1);
    const { mid, end } = joint(shoulder, target, LENGTHS.upper, LENGTHS.fore, pole);
    ball(`shoulder${arm}`, shoulder, 0.054);
    between(`upper${arm}`, 'upper', shoulder, mid);
    ball(`elbow${arm}`, mid, 0.035);
    between(`fore${arm}`, 'fore', mid, end);
    const along = end.clone().sub(mid).normalize();
    const forward = v(0, 0, -1);
    const aim = along.clone().lerp(forward, raised).normalize();
    put(`hand${arm}`, 'hand', end.clone().addScaledVector(aim, 0.05), new Quaternion().setFromUnitVectors(v(0, -1, 0), aim));
    if (!arm) continue;
    const down = v(0, -1, 0).lerp(v(0, 0, -1), 1 - raised).normalize();
    const up = v(0, 1, 0).lerp(v(0, 0, -1), 1 - raised);
    up.addScaledVector(aim, -up.dot(aim)).normalize();
    const basis = new Matrix4().lookAt(v(0, 0, 0), aim, up.lengthSq() > 0.5 ? up : down.negate());
    const at = end.clone().addScaledVector(aim, 0.075).addScaledVector(up, 0.035);
    gun = new Matrix4().compose(at, new Quaternion().setFromRotationMatrix(basis), ONE).premultiply(root);
  }
  return { parts, gun };
}
