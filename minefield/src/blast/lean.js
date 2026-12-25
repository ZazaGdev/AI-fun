import { Quaternion, Vector3 } from 'three';
import { centreOf } from '../field/layout.js';
import { clamp, hash, smooth } from '../field/noise.js';
import { soilHeight } from '../field/soil-height.js';
import { PLATE_MIDDLE, PLATE_UP, SIGN, restingSign } from '../things/sign-pose.js';
import { ROD } from '../things/flag-pose.js';
import { craterAt } from './crater.js';

export const PLATE_REACH = 0.9;
export const LEANS = [5, 35];
// Less towards the eye, because a plate tipped that way turns its face to the ground.
export const LEAN_NEAR = 20;
export const WHIP_REACH = 2.2;
const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);

const axis = new Vector3();
const turn = new Quaternion();
const arm = new Vector3();

// A thing that lies down only ever bounces up again, because the soil is under it.
function swung(u, down) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < 0.7) return down ? (u / 0.7) ** 2 : smooth(0, 1, u / 0.7);
  const w = (u - 0.7) / 0.3;
  return 1 + (down ? -0.07 * Math.abs(Math.sin(2 * Math.PI * w)) : 0.12 * Math.sin(2 * Math.PI * w)) * (1 - w);
}

function tipped(quaternion, x, z, out = new Quaternion()) {
  const angle = Math.hypot(x, z);
  if (angle < 1e-6) return out.copy(quaternion);
  return out.setFromAxisAngle(axis.set(z / angle, 0, -x / angle), angle).multiply(quaternion);
}

const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

export function cornersOf(position, quaternion) {
  return CORNERS.map(([u, v]) => new Vector3(u * SIGN.wide / 2, 0, 0).add(PLATE_MIDDLE).addScaledVector(PLATE_UP, v * SIGN.high / 2).applyQuaternion(quaternion).add(position));
}

function downTo(position, quaternion, x, z, blasts) {
  const lies = new Quaternion();
  for (let angle = 0.4; angle < 1.8; angle += 0.02) {
    tipped(quaternion, x * angle, z * angle, lies);
    if (cornersOf(position, lies).some((at) => at.y <= soilHeight(at.x, at.z) + craterAt(at.x, at.z, blasts, 1e9, () => 1) + 0.004)) return angle;
  }
  return Math.PI / 2;
}

const plans = new WeakMap();

// Kept, because the search for where a plate lands asks the soil hundreds of times.
export function plateBlown(seed, square, blasts) {
  let known = plans.get(blasts);
  if (!known) plans.set(blasts, (known = new Map()));
  const key = seed * 100 + square;
  if (known.has(key)) return known.get(key);
  const { position, quaternion } = restingSign(seed, square);
  const hits = [];
  for (const blast of blasts) {
    const dx = position.x - blast.x;
    const dz = position.z - blast.z;
    const far = Math.hypot(dx, dz);
    if (far >= PLATE_REACH || far < 0.01) continue;
    const own = (salt) => hash(seed, square, salt * 100 + blast.square);
    const near = 1 - 0.5 * smooth(0.6, PLATE_REACH, far);
    const x = dx / far;
    const z = dz / far;
    const most = z > 0 ? LEANS[1] - (LEANS[1] - LEAN_NEAR) * z : LEANS[1];
    const angle = clamp((LEANS[0] + 30 * own(11)) * near * blast.strength, LEANS[0], most) * DEG;
    hits.push({ at: blast.at + far / 60, lasts: 0.3 + 0.3 * own(12), x, z, angle, far, strength: near * blast.strength });
  }
  let plan = null;
  if (hits.length) {
    // Only back or to a side, because one that falls towards the eye lands on its face.
    const hard = hits.filter((hit) => hit.z < 0.3).sort((a, b) => a.far - b.far)[0];
    const knocked = hard && hash(seed, square, 1500) < 0.3 ? { ...hard, angle: downTo(position, quaternion, hard.x, hard.z, blasts) } : null;
    const worst = hits.reduce((a, b) => (b.strength > a.strength ? b : a));
    plan = { hits, knocked, dirt: [-worst.x, worst.strength], at: Math.min(...hits.map((hit) => hit.at)) };
  }
  known.set(key, plan);
  return plan;
}

export function leanPlate(plan, now, quaternion) {
  if (!plan || now <= plan.at) return quaternion;
  let x = 0;
  let z = 0;
  for (const hit of plan.hits) {
    const share = swung((now - hit.at) / hit.lasts, false) * hit.angle;
    x += hit.x * share;
    z += hit.z * share;
  }
  const length = Math.hypot(x, z);
  const most = (z > 0 ? LEANS[1] - ((LEANS[1] - LEAN_NEAR) * z) / length : LEANS[1]) * DEG;
  if (length > most * 1.12) {
    x *= (most * 1.12) / length;
    z *= (most * 1.12) / length;
  }
  const down = plan.knocked;
  if (down) {
    const share = swung((now - down.at) / down.lasts, true);
    if (share > 0) {
      x += (down.x * down.angle - x) * share;
      z += (down.z * down.angle - z) * share;
    }
  }
  return quaternion.copy(tipped(quaternion, x, z, turn));
}

const distanceTo = (square, blast) => {
  const [x, z] = centreOf(square);
  return Math.hypot(x - ROD.left - blast.x, z - blast.z);
};

export function blowRod(seed, square, flagged, blasts, now, position, quaternion) {
  const [x, z] = centreOf(square);
  let tx = 0;
  let tz = 0;
  for (const blast of blasts) {
    const far = distanceTo(square, blast);
    const t = now - blast.at - far / 30;
    if (t <= 0 || far >= WHIP_REACH || far < 0.01) continue;
    const ax = (x - ROD.left - blast.x) / far;
    const az = (z - blast.z) / far;
    const force = (1 - far / WHIP_REACH) * blast.strength;
    let angle = 0.45 * force * Math.exp(-t * 3.5) * Math.sin(2 * Math.PI * 3 * t);
    if (far < 1.3 && flagged.every((other) => other === square || distanceTo(other, blast) >= far)) angle += (9 + 9 * hash(seed, square, 1600)) * DEG * smooth(0, 0.4, t);
    tx += ax * angle;
    tz += az * angle;
  }
  if (!tx && !tz) return;
  tipped(UP_TURN, tx, tz, turn);
  // Because a rod bends where it leaves the turf, not at its buried foot.
  arm.set(0, ROD.sunk, 0).applyQuaternion(quaternion);
  position.add(arm);
  quaternion.premultiply(turn);
  position.sub(arm.copy(UP).multiplyScalar(ROD.sunk).applyQuaternion(quaternion));
}

const UP_TURN = new Quaternion();
