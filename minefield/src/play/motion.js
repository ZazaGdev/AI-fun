import { Euler, Quaternion, Vector3 } from 'three';
import { centreOf, THICK } from '../field/layout.js';
import { clamp, hash, mix, smooth } from '../field/noise.js';
import { liftOf, tiltOf, yawOf } from '../field/sod-shape.js';

export const JERK = 0.06;
export const JUMP = 0.05;
export const ROCK = 0.15;
export const RING = 0.035;
export const WAVE_LONGEST = 0.6;

const q0 = new Quaternion();
const spin = new Quaternion();
const out = new Quaternion();
const axis = new Vector3();
const flatAxis = new Vector3();
const euler = new Euler();

// Kept, because every picture asks for all 81 and new objects each time would feed the collector.
const rests = [];
export function restOf(square) {
  if (!rests[square]) {
    const [x, z] = centreOf(square);
    const [tx, tz] = tiltOf(square);
    rests[square] = {
      position: new Vector3(x, -THICK / 2 + liftOf(square), z),
      quaternion: new Quaternion().setFromEuler(euler.set(tx, yawOf(square), tz)),
    };
  }
  return rests[square];
}

const at = new Vector3();
const from = new Vector3();

export function flightOf(seed, square, start, slot, index) {
  return {
    start,
    slot,
    index,
    duration: 0.6 + hash(seed, square, 41) * 0.3,
    apex: 0.9 + hash(seed, square, 42) * 0.6,
    turns: slot.flipped && hash(seed, square, 43) < 0.5 ? 0 : 1,
    lean: (hash(seed, square, 44) - 0.5) * 0.3,
  };
}

export const landsAt = (move) => move.start + JERK + move.duration;

export function poseOf(square, now, move, lift, into) {
  const rest = restOf(square);
  at.copy(rest.position);
  out.copy(rest.quaternion);
  let open = 0;
  const t = move ? now - move.start : -1;
  const sag = move ? smooth(0, 1, clamp((t - JERK - move.duration) / ROCK, 0, 1)) : 0;
  const hit = move?.clack === undefined ? -1 : now - move.clack;
  const jump = hit < 0 ? 0 : JUMP * Math.sin((Math.PI / 2) * clamp(hit / 0.05, 0, 1));
  if (t < 0) {
    at.y += lift + jump;
    if (hit >= 0) out.premultiply(spin.setFromAxisAngle(axis.set(0.7, 0, -1).normalize(), jump * 0.9));
  } else {
    open = clamp(t / 0.25, 0, 1);
    const up = 0.028 * Math.sin((Math.PI / 2) * clamp(t / JERK, 0, 1)) + lift * (1 - clamp(t / JERK, 0, 1)) + jump;
    at.y += up;
    out.premultiply(spin.setFromAxisAngle(axis.set(1, 0, 0.6).normalize(), move.lean * 0.15 * clamp(t / JERK, 0, 1)));
    const u = clamp((t - JERK) / move.duration, 0, 1);
    if (u > 0) {
      const end = move.slot.position;
      from.copy(at);
      q0.copy(out);
      const flat = flatAxis.set(end.z - from.z, 0, from.x - end.x).normalize();
      at.x = mix(from.x, end.x, u);
      at.z = mix(from.z, end.z, u);
      const arc = move.apex - (from.y + end.y) / 2;
      at.y = mix(from.y, end.y, u) + 4 * arc * u * (1 - u);
      out.slerpQuaternions(q0, move.slot.quaternion, smooth(0, 1, u) * 0.4 + u * 0.6);
      out.premultiply(spin.setFromAxisAngle(flat, -2 * Math.PI * move.turns * (u * 0.7 + smooth(0, 1, u) * 0.3)));
      const after = t - JERK - move.duration;
      if (after >= 0 && after < ROCK) {
        const swing = Math.sin((after / ROCK) * Math.PI * 2) * (1 - after / ROCK);
        out.premultiply(spin.setFromAxisAngle(flat, swing * 0.07));
        at.y += Math.abs(swing) * 0.012;
      }
    }
  }
  into[0] = at.x;
  into[1] = at.y;
  into[2] = at.z;
  into[3] = open;
  into[4] = out.x;
  into[5] = out.y;
  into[6] = out.z;
  into[7] = out.w;
  into[8] = sag * (move?.slot.bend[0] ?? 0);
  into[9] = sag * (move?.slot.bend[1] ?? 0);
  return into;
}
