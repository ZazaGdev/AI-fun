import { groundHeight } from '../place/ground-height.js';
import { footing } from '../place/river-stones.js';
import { LENGTH, eyeAt, placeBeside, pointAt } from '../place/path.js';
import { hash2, mix, smooth, clamp } from '../place/noise.js';
import { SIZE, WRIST as SHAPE_WRIST } from './paw-shape.js';

export const WRIST = SHAPE_WRIST.map((v) => v * SIZE);

export const SPEED = 1.25;
export const CYCLE = 1.22;
export const PITCH_DOWN = (28 * Math.PI) / 180;
export const FOV = 66;
export const LAND_AHEAD = 0.92;
export const STANCE = 0.68;
export const SIDES = [-1, 1];
const PAW_X = 0.205;
// Further out at the end, so that both hands show beside the muzzle. The stones of river-stones.js lie under these places.
const STAND = { x: 0.27, ahead: 1.02, apart: 0.02 };
const ARC = 0.13;
const HEEL = [0.004 * SIZE, 0.012 * SIZE];
// Under the claws and not the toes, or the claws go into the ground as the paw rolls off.
const TOE = [0.004 * SIZE, -0.2 * SIZE];

const SLOWING = 0.6;
const EASE_AT = (LENGTH - SLOWING) / SPEED;

function outAt(time) {
  if (time <= EASE_AT) return SPEED * time;
  return LENGTH - SLOWING * Math.exp(-(time - EASE_AT) * (SPEED / SLOWING));
}

// The way back starts far enough out that the cave is seen from outside for more than four seconds.
const HOME_FROM = 11.2;
const HOME_FAST = 1.2;
const HOME_SLOW = 0.72;
const HOME_SLOWS = 4.2;
const HOME_RAMP = 1.2;

function homeAt(time) {
  if (time <= HOME_SLOWS) return HOME_FROM - HOME_FAST * time;
  const u = Math.min(time - HOME_SLOWS, HOME_RAMP);
  const ramped = HOME_FAST * u - ((HOME_FAST - HOME_SLOW) * u * u) / (2 * HOME_RAMP);
  return HOME_FROM - HOME_FAST * HOME_SLOWS - ramped - HOME_SLOW * Math.max(0, time - HOME_SLOWS - HOME_RAMP);
}

export const OUT = { sign: 1, turn: 0, pitch: PITCH_DOWN, at: outAt };
export const HOME = { sign: -1, turn: Math.PI, pitch: (22 * Math.PI) / 180, at: homeAt };

export const walked = (time, way = OUT) => way.at(time);

export const landing = (paw, k) => (k - paw * 0.5) * CYCLE;

// The last landing comes when the eyes have all but arrived, and both paws then stay where they are.
const STOPPED = EASE_AT + (SLOWING / SPEED) * Math.log(SLOWING / 0.12);
// Rounded up, because a paw set on its stone while the eyes are still coming is further off than an arm reaches.
// The way home has no stand: the lids shut on a walking bear.
const lastStep = (paw, way) => (way === OUT ? Math.ceil(STOPPED / CYCLE + paw * 0.5) : Infinity);
const STANDS = 0.3;

export function plant(paw, k, way = OUT) {
  // Turned round, the bear's left is on the other side of the path.
  const side = SIDES[paw] * way.sign;
  // Added in this order, or the way out would differ in its last digit.
  let s = walked(landing(paw, k), way) + way.sign * LAND_AHEAD + way.sign * (hash2(k, paw, 32) - 0.5) * 0.06;
  const last = k >= lastStep(paw, way);
  if (last) s = LENGTH + STAND.ahead - paw * STAND.apart;
  const wide = last ? STAND.x : PAW_X;
  const at = placeBeside(s, side * (wide + (hash2(k, paw, 31) - 0.5) * 0.04));
  const toes = placeBeside(s + way.sign * 0.09, side * wide);
  // At the ledge toes out, because straight ahead the hand hides its own claws. On the way in, as a bear walks: seen
  // from this high the turn also keeps the paw wide in the picture.
  const yaw = at.yaw + way.turn - SIDES[paw] * (last ? 0.46 : hash2(k, paw, 33) * 0.09 - 0.25);
  return { x: at.x, z: at.z, y: footing(toes.x, toes.z, groundHeight(toes.x, toes.z)) - 0.004, yaw, spread: last ? 2.4 : 1 };
}

function turned(at, pivot, pitch) {
  const y = WRIST[1] - pivot[0];
  const z = WRIST[2] - pivot[1];
  const wy = pivot[0] + y * Math.cos(pitch) - z * Math.sin(pitch);
  const wz = pivot[1] + y * Math.sin(pitch) + z * Math.cos(pitch);
  return [at.x + Math.sin(at.yaw) * wz, at.y + wy, at.z + Math.cos(at.yaw) * wz];
}

const LAND_PITCH = 0.32;
const LEAVE_PITCH = -0.62;
const SETTLE = 0.09;
const ROLL = 0.13;

function stand(at, since) {
  let pitch = 0;
  let pivot = HEEL;
  if (since < SETTLE) pitch = mix(LAND_PITCH, pitch, smooth(0, SETTLE, since));
  else if (since > STANCE - ROLL) {
    pitch = LEAVE_PITCH * smooth(STANCE - ROLL, STANCE, since) ** 1.3;
    pivot = TOE;
  }
  const load = smooth(0, 0.11, since) * (1 - smooth(STANCE - 0.2, STANCE - 0.02, since));
  return { wrist: turned(at, pivot, pitch), pitch, yaw: at.yaw, load, spread: mix(at.spread ?? 1, 0.2, smooth(STANCE - 0.25, STANCE, since)), curl: 0.05, lift: 0, planted: true, since };
}

export function pawAt(paw, time, way = OUT) {
  const phase = time / CYCLE + paw * 0.5;
  const k = Math.min(Math.floor(phase + 1e-9), lastStep(paw, way));
  let since = Math.max(0, (phase - k) * CYCLE);
  if (k === lastStep(paw, way)) since = Math.min(since, STANDS);
  const at = plant(paw, k, way);
  const { turn } = way;
  if (since <= STANCE) return { ...stand(at, since), step: k, turn };
  const u = (since - STANCE) / (CYCLE - STANCE);
  const next = plant(paw, k + 1, way);
  const from = stand(at, STANCE);
  const to = stand(next, 0);
  const gone = smooth(0, 1, u) * 0.65 + u * 0.35;
  const wrist = from.wrist.map((v, i) => mix(v, to.wrist[i], gone));
  wrist[1] += ARC * Math.sin(Math.PI * u ** 0.85) ** 0.9;
  wrist[0] += SIDES[paw] * way.sign * 0.015 * Math.sin(Math.PI * u);
  const hang = mix(LEAVE_PITCH, 0.48, smooth(0.08, 0.6, u));
  const pitch = mix(hang, LAND_PITCH, smooth(0.75, 0.96, u));
  const curl = 0.5 * Math.sin(Math.PI * clamp(u * 2.2, 0, 1)) - 0.45 * Math.sin(Math.PI * clamp((u - 0.4) / 0.6, 0, 1));
  const spread = mix(0.2, 1, smooth(0.3, 0.7, u));
  return { wrist, pitch, yaw: mix(at.yaw, next.yaw, gone), load: 0, spread, curl, lift: Math.sin(Math.PI * u), planted: false, since, step: k, turn };
}

export function recentLandings(time, within = 0.8, way = OUT) {
  const found = [];
  for (let paw = 0; paw < 2; paw++) {
    const k = Math.min(Math.floor(time / CYCLE + paw * 0.5 + 1e-9), lastStep(paw, way));
    for (let back = 0; back < 2; back++) {
      const ago = time - landing(paw, k - back);
      if (ago >= 0 && ago < within) found.push({ paw, ago });
    }
  }
  return found;
}

export function headAt(time, way = OUT) {
  const step = (time / CYCLE) * Math.PI * 2;
  let dip = 0;
  for (const { ago } of recentLandings(time, 0.8, way)) dip += 0.022 * (ago / 0.11) * Math.exp(1 - ago / 0.11);
  const moving = way === OUT ? 1 - smooth(EASE_AT + 0.3, EASE_AT + 1.8, time) : 1;
  const s = walked(time, way);
  const at = placeBeside(s, way.sign * 0.028 * Math.sin(step + 0.5) * moving);
  return {
    s,
    x: at.x,
    y: pointAt(s).y + eyeAt(s) + 0.01 * Math.cos(step * 2 + 0.6) * moving - dip,
    z: at.z,
    roll: 0.026 * Math.sin(step + 0.9) * moving,
    pitch: -way.pitch + 0.018 * Math.cos(step * 2 + 1.1) * moving - dip * 0.5,
    yaw: at.yaw + way.turn + 0.012 * Math.sin(step + 2) * moving,
  };
}
