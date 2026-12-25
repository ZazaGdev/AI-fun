import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { ELBOW, SHOULDER, SIZE, STUB, TOES, WRIST, segmentDistance } from './paw-shape.js';

export const UPPER = 0;
export const FORE = 1;
export const HAND = 2;
export const toeBase = (i) => 3 + i * 2;
export const toeEnd = (i) => 4 + i * 2;
export const BONES = 13;

const flip = (p, side) => [p[0] * side, p[1], p[2]];

function segments() {
  const list = [
    { bone: UPPER, a: ELBOW, b: SHOULDER, radius: 0.09 },
    { bone: UPPER, a: SHOULDER, b: STUB, radius: 0.12 },
    { bone: FORE, a: ELBOW, b: WRIST, radius: 0.064 },
  ];
  TOES.forEach((toe, i) => {
    list.push({ bone: HAND, a: WRIST, b: [toe.knuckle[0] * 0.7, 0.048, -0.082], radius: 0.036 });
    list.push({ bone: toeBase(i), a: toe.knuckle, b: toe.mid, radius: toe.radii[0] });
    list.push({ bone: toeEnd(i), a: toe.mid, b: toe.tip, radius: toe.radii[1] });
  });
  return list;
}
const SEGMENTS = segments();

export function weightsAt(p) {
  const near = new Array(BONES).fill(Infinity);
  for (const s of SEGMENTS) near[s.bone] = Math.min(near[s.bone], segmentDistance(p, s.a, s.b) - s.radius);
  const least = Math.min(...near);
  const found = near.map((d, bone) => [Math.exp(-(d - least) / 0.0075), bone]).sort((a, b) => b[0] - a[0]).slice(0, 4);
  const total = found.reduce((sum, f) => sum + f[0], 0);
  return { bones: found.map((f) => f[1]), weights: found.map((f) => f[0] / total) };
}

const along = new Vector3();
const bindAlong = new Vector3();
const turn = new Quaternion();
const work = new Matrix4();

function segmentMatrix(out, a, b, from, to) {
  bindAlong.set(...b).sub(new Vector3(...a));
  along.copy(to).sub(from);
  const stretch = along.length() / (bindAlong.length() * SIZE);
  bindAlong.normalize();
  along.normalize();
  const toY = new Quaternion().setFromUnitVectors(bindAlong, new Vector3(0, 1, 0));
  turn.setFromUnitVectors(bindAlong, along);
  out.makeTranslation(from.x, from.y, from.z);
  out.multiply(work.makeRotationFromQuaternion(turn));
  out.multiply(work.makeRotationFromQuaternion(toY.clone().invert()));
  out.multiply(work.makeScale(1, stretch, 1));
  out.multiply(work.makeRotationFromQuaternion(toY));
  out.multiply(work.makeScale(SIZE, SIZE, SIZE));
  out.multiply(work.makeTranslation(-a[0], -a[1], -a[2]));
  return out;
}

function about(out, at, rx, ry) {
  out.makeTranslation(at[0], at[1], at[2]);
  out.multiply(work.makeRotationY(ry));
  out.multiply(work.makeRotationX(rx));
  return out.multiply(work.makeTranslation(-at[0], -at[1], -at[2]));
}

export function poseBones(out, side, pose) {
  const bind = (p) => flip(p, side);
  segmentMatrix(out[UPPER], bind(SHOULDER), bind(ELBOW), pose.shoulder, pose.elbow);
  segmentMatrix(out[FORE], bind(ELBOW), bind(WRIST), pose.elbow, pose.wrist);
  const hand = out[HAND].makeTranslation(pose.wrist.x, pose.wrist.y, pose.wrist.z);
  hand.multiply(work.makeRotationY(pose.yaw));
  hand.multiply(work.makeRotationX(pose.pitch));
  // Flattened towards the ground, not towards the wrist, so that the sole stays where it is under load.
  hand.multiply(work.makeTranslation(0, -WRIST[1] * SIZE, 0));
  hand.multiply(work.makeScale(1 + 0.05 * pose.load, 1 - 0.07 * pose.load, 1 + 0.02 * pose.load));
  hand.multiply(work.makeScale(SIZE, SIZE, SIZE));
  hand.multiply(work.makeTranslation(-side * WRIST[0], 0, -WRIST[2]));
  const bend = new Matrix4();
  TOES.forEach((toe, i) => {
    const fan = -side * (i - 2) * (0.035 + 0.075 * pose.spread);
    out[toeBase(i)].multiplyMatrices(hand, about(bend, bind(toe.knuckle), -pose.curl * 0.55, fan));
    out[toeEnd(i)].multiplyMatrices(out[toeBase(i)], about(bend, bind(toe.mid), -pose.curl * 0.6, 0));
  });
  return out;
}

export const newBones = () => Array.from({ length: BONES }, () => new Matrix4());
