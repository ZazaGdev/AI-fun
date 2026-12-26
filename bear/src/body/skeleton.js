import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { ELBOW, FORE_AXIS, SHOULDER, SIZE, TOES, WRIST, segmentDistance } from './paw-shape.js';

export const FORE = 0;
export const HAND = 1;
export const toeBase = (i) => 2 + i * 2;
export const toeEnd = (i) => 3 + i * 2;
export const UPPER = 12;
export const BONES = 13;

// Wide, because a narrow join folds a thick leg like a hose.
const ELBOW_BLEND = 0.06;
const WRIST_BLEND = 0.055;

const flip = (p, side) => [p[0] * side, p[1], p[2]];

function segments() {
  const list = [
    { bone: FORE, a: SHOULDER, b: WRIST, radius: 0.07 },
  ];
  TOES.forEach((toe, i) => {
    list.push({ bone: HAND, a: WRIST, b: [toe.knuckle[0] * 0.7, 0.047, -0.07], radius: 0.046 });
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
  const found = near.map((d, bone) => [Math.exp(-(d - least) / 0.0075), bone]);
  const past = (joint, blend) => {
    const share = Math.min(1, Math.max(0, 0.5 + p.reduce((sum, v, i) => sum + (v - joint[i]) * FORE_AXIS[i], 0) / (2 * blend)));
    return share * share * (3 - 2 * share);
  };
  const upper = past(ELBOW, ELBOW_BLEND);
  const leg = past(WRIST, WRIST_BLEND);
  const limb = found[FORE][0] + found[HAND][0];
  found[HAND] = [limb * (1 - leg), HAND];
  found[UPPER] = [limb * leg * upper, UPPER];
  found[FORE] = [limb * leg * (1 - upper), FORE];
  found.sort((a, b) => b[0] - a[0]).length = 4;
  const total = found.reduce((sum, f) => sum + f[0], 0);
  return { bones: found.map((f) => f[1]), weights: found.map((f) => f[0] / total) };
}

const along = new Vector3();
const bindAlong = new Vector3();
const turn = new Quaternion();
const work = new Matrix4();
const foreTurn = new Quaternion();
const foreWay = new Vector3();
const bent = new Quaternion();
const faced = new Quaternion();
const UP = new Vector3(0, 1, 0);

function stretched(out, a, b, from, to, rotation) {
  bindAlong.set(...b).sub(new Vector3(...a));
  const stretch = along.copy(to).sub(from).length() / (bindAlong.length() * SIZE);
  bindAlong.normalize();
  const toY = new Quaternion().setFromUnitVectors(bindAlong, new Vector3(0, 1, 0));
  out.makeTranslation(from.x, from.y, from.z);
  out.multiply(work.makeRotationFromQuaternion(rotation));
  out.multiply(work.makeRotationFromQuaternion(toY.clone().invert()));
  out.multiply(work.makeScale(1, stretch, 1));
  out.multiply(work.makeRotationFromQuaternion(toY));
  out.multiply(work.makeScale(SIZE, SIZE, SIZE));
  out.multiply(work.makeTranslation(-a[0], -a[1], -a[2]));
  return out;
}

// The upper arm is turned on from the forearm and not from its own rest, so that the skin does not twist at the elbow.
// Faced the bear's way before it is aimed: the shortest turn from the morning's way to the way home rolls the arm on
// its back, and the skin is wrung at the wrist.
function armMatrices(out, bind, pose) {
  faced.setFromAxisAngle(UP, pose.turn ?? 0);
  foreWay.copy(pose.wrist).sub(pose.elbow).normalize();
  bindAlong.set(...bind(WRIST)).sub(new Vector3(...bind(ELBOW))).normalize().applyQuaternion(faced);
  foreTurn.setFromUnitVectors(bindAlong, foreWay).multiply(faced);
  stretched(out[FORE], bind(ELBOW), bind(WRIST), pose.elbow, pose.wrist, foreTurn);
  along.copy(pose.elbow).sub(pose.shoulder).normalize();
  turn.copy(bent.setFromUnitVectors(foreWay, along)).multiply(foreTurn);
  stretched(out[UPPER], bind(SHOULDER), bind(ELBOW), pose.shoulder, pose.elbow, turn);
}

function about(out, at, rx, ry) {
  out.makeTranslation(at[0], at[1], at[2]);
  out.multiply(work.makeRotationY(ry));
  out.multiply(work.makeRotationX(rx));
  return out.multiply(work.makeTranslation(-at[0], -at[1], -at[2]));
}

export function poseBones(out, side, pose) {
  const bind = (p) => flip(p, side);
  armMatrices(out, bind, pose);
  const hand = out[HAND].makeTranslation(pose.wrist.x, pose.wrist.y, pose.wrist.z);
  if (pose.q) hand.multiply(work.makeRotationFromQuaternion(pose.q));
  else {
    hand.multiply(work.makeRotationY(pose.yaw));
    hand.multiply(work.makeRotationX(pose.pitch));
    if (pose.roll) hand.multiply(work.makeRotationZ(pose.roll));
  }
  // Flattened towards the ground, not towards the wrist, so that the sole stays where it is under load.
  hand.multiply(work.makeTranslation(0, -WRIST[1] * SIZE, 0));
  hand.multiply(work.makeScale(1 + 0.05 * pose.load, 1 - 0.07 * pose.load, 1 + 0.02 * pose.load));
  hand.multiply(work.makeScale(SIZE, SIZE, SIZE));
  hand.multiply(work.makeTranslation(-side * WRIST[0], 0, -WRIST[2]));
  const bend = new Matrix4();
  TOES.forEach((toe, i) => {
    // Hardly fanned, because a bear's claws lie nearly side by side even with the toes spread.
    const fan = -side * (i - 2) * (0.006 + 0.022 * pose.spread);
    out[toeBase(i)].multiplyMatrices(hand, about(bend, bind(toe.knuckle), -pose.curl * 0.55, fan));
    out[toeEnd(i)].multiplyMatrices(out[toeBase(i)], about(bend, bind(toe.mid), -pose.curl * 0.6, 0));
  });
  return out;
}

export const newBones = () => Array.from({ length: BONES }, () => new Matrix4());
