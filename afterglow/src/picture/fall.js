import { Quaternion, Vector3 } from 'three';

export const FALL_STEP = 1 / 120;
const STEPS = 480;
const GRAVITY = 9.8;
const OPEN = new Set(['floor', 'trackbed', 'beam', 'roof', 'door', 'train']);

export const solidsForPieces = (level) => level.boxes.filter((box) => !OPEN.has(box.kind));

function groundAt(x, z) {
  if (z > -4 && z < 4.25 && Math.abs(x) < 14.2) return 0;
  return z > -7.4 && z <= -4 ? -1.02 : -1.7;
}

function pushOut(p, v, radius, boxes) {
  let met = false;
  for (const { min, max } of boxes) {
    if (p.x <= min[0] - radius || p.x >= max[0] + radius || p.z <= min[2] - radius || p.z >= max[2] + radius || p.y <= min[1] - radius || p.y >= max[1] + radius) continue;
    let least = null;
    for (const [axis, k] of [['x', 0], ['y', 1], ['z', 2]]) {
      // Never downwards: the floor would lift it straight back into the box.
      for (const face of axis === 'y' ? [max[k] + radius] : [min[k] - radius, max[k] + radius]) {
        const move = Math.abs(face - p[axis]);
        if (!least || move < least.move) least = { axis, face, move };
      }
    }
    p[least.axis] = least.face;
    v[least.axis] *= -0.3;
    met = true;
  }
  return met;
}

const DOWN = new Vector3(0, -1, 0);

// The way of one solid piece, worked out once in fixed steps of world time, so that it is the same at the same world time.
export function fallPath({ position, quaternion, velocity, spin, rate, radius, flat = null, rest = null, toStrike = false }, boxes) {
  const path = new Float32Array(STEPS * 7);
  const p = position.clone();
  const q = quaternion.clone();
  const v = velocity.clone();
  const axis = spin.clone().normalize();
  const turn = new Quaternion();
  const long = new Vector3();
  const level = new Vector3();
  const lie = new Quaternion();
  let turning = rate;
  let resting = 0;
  let struck = null;
  let n = 0;
  for (; n < STEPS && resting < 40 && !struck; n++) {
    path.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w], n * 7);
    v.y -= GRAVITY * FALL_STEP;
    const falling = v.y;
    p.addScaledVector(v, FALL_STEP);
    let met = false;
    // More than once, because out of one wall of a stair house can be into the next.
    for (let pass = 0; pass < 3 && pushOut(p, v, radius, boxes); pass++) met = true;
    q.premultiply(turn.setFromAxisAngle(axis, turning * FALL_STEP));
    const ground = groundAt(p.x, p.z) + radius;
    const down = p.y <= ground;
    if (down) p.y = ground;
    if (toStrike && (met || down)) struck = { at: (n + 1) * FALL_STEP, position: p.clone(), quaternion: q.clone(), velocity: new Vector3(v.x, Math.abs(falling), v.z) };
    if (!down) continue;
    if (v.y < -1) {
      v.y *= -0.3;
      v.x *= 0.62;
      v.z *= 0.62;
      turning *= 0.55;
    } else {
      v.y = 0;
      v.multiplyScalar(1 - 5.5 * FALL_STEP);
      turning *= 1 - 9 * FALL_STEP;
    }
    if (flat) {
      long.set(...flat).applyQuaternion(q);
      level.set(long.x, 0, long.z);
      if (level.lengthSq() > 1e-4) {
        lie.setFromUnitVectors(long, level.normalize()).multiply(q);
        q.slerp(lie, 9 * FALL_STEP);
      }
    }
    if (rest) {
      long.copy(rest).applyQuaternion(q);
      lie.setFromUnitVectors(long, DOWN).multiply(q);
      q.slerp(lie, 14 * FALL_STEP);
    }
    resting = v.lengthSq() < 0.01 ? resting + 1 : 0;
  }
  const made = path.slice(0, n * 7);
  made.struck = struck;
  return made;
}

export function alongPath(path, time, position, quaternion) {
  const last = path.length / 7 - 1;
  const at = Math.min(last, Math.max(0, time / FALL_STEP));
  const i = Math.floor(at);
  const j = Math.min(last, i + 1);
  const k = at - i;
  const mix = (o) => path[i * 7 + o] + (path[j * 7 + o] - path[i * 7 + o]) * k;
  position.set(mix(0), mix(1), mix(2));
  quaternion.set(mix(3), mix(4), mix(5), mix(6)).normalize();
}
