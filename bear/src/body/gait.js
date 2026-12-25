import { groundHeight } from '../place/ground-height.js';
import { footing } from '../place/river-stones.js';
import { LENGTH, eyeAt, placeBeside, pointAt } from '../place/path.js';
import { hash2, mix, smooth, clamp } from '../place/noise.js';
import { FORE_METRES, SIZE, WRIST as SHAPE_WRIST } from './paw-shape.js';

export const WRIST = SHAPE_WRIST.map((v) => v * SIZE);

export const SPEED = 1.25;
export const CYCLE = 1.1136;
export const EYE_HEIGHT = 0.58;
export const PITCH_DOWN = (24 * Math.PI) / 180;
export const FOV = 66;
export const LAND_AHEAD = 0.73;
export const STANCE = 0.62;
export const SIDES = [-1, 1];
const PAW_X = 0.205;
// Further out at the end, so that both hands show beside the muzzle. The stones of river-stones.js lie under these places.
const STAND = { x: 0.27, ahead: 1.02, apart: 0.02 };
const ARC = 0.13;
const END_AHEAD = 0.04;
const LONGEST_ARM = 0.85;
const HIDDEN = { x: 0.46, y: 0.12, behind: 0.05, lift: -0.08 };
const HEEL = [0.004 * SIZE, 0.012 * SIZE];
const TOE = [0.008 * SIZE, -0.17 * SIZE];

const SLOWING = 0.6;
const EASE_AT = (LENGTH - SLOWING) / SPEED;

export function walked(time) {
  if (time <= EASE_AT) return SPEED * time;
  return LENGTH - SLOWING * Math.exp(-(time - EASE_AT) * (SPEED / SLOWING));
}

export const landing = (paw, k) => (k - paw * 0.5) * CYCLE;

// The last landing comes when the eyes have all but arrived, and both paws then stay where they are.
const STOPPED = EASE_AT + (SLOWING / SPEED) * Math.log(SLOWING / 0.12);
const lastStep = (paw) => Math.floor(STOPPED / CYCLE + paw * 0.5);
const STANDS = 0.3;

export function plant(paw, k) {
  const side = SIDES[paw];
  let s = walked(landing(paw, k)) + LAND_AHEAD + (hash2(k, paw, 32) - 0.5) * 0.06;
  const last = k >= lastStep(paw);
  if (last) s = LENGTH + STAND.ahead - paw * STAND.apart;
  const wide = last ? STAND.x : PAW_X;
  const at = placeBeside(s, side * (wide + (hash2(k, paw, 31) - 0.5) * 0.04));
  const toes = placeBeside(s + 0.09, side * wide);
  // At the ledge toes out and lifted, because flat and straight ahead the hand hides its own toes and claws.
  const yaw = at.yaw - side * (last ? 0.3 : 0.04 + hash2(k, paw, 33) * 0.09);
  return { x: at.x, z: at.z, y: footing(toes.x, toes.z, groundHeight(toes.x, toes.z)) - 0.004, yaw, spread: last ? 2.4 : 1, tip: last ? 0.07 : 0 };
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
  let pitch = at.tip ?? 0;
  let pivot = HEEL;
  if (since < SETTLE) pitch = mix(LAND_PITCH, pitch, smooth(0, SETTLE, since));
  else if (since > STANCE - ROLL) {
    pitch = LEAVE_PITCH * smooth(STANCE - ROLL, STANCE, since) ** 1.3;
    pivot = TOE;
  }
  const load = smooth(0, 0.11, since) * (1 - smooth(STANCE - 0.2, STANCE - 0.02, since));
  return { wrist: turned(at, pivot, pitch), pitch, yaw: at.yaw, load, spread: mix(at.spread ?? 1, 0.2, smooth(STANCE - 0.25, STANCE, since)), curl: at.tip ? -0.3 : 0.05, lift: 0, planted: true, since };
}

export function pawAt(paw, time) {
  const phase = time / CYCLE + paw * 0.5;
  const k = Math.min(Math.floor(phase + 1e-9), lastStep(paw));
  let since = Math.max(0, (phase - k) * CYCLE);
  if (k === lastStep(paw)) since = Math.min(since, STANDS);
  const at = plant(paw, k);
  if (since <= STANCE) return { ...stand(at, since), step: k };
  const u = (since - STANCE) / (CYCLE - STANCE);
  const next = plant(paw, k + 1);
  const from = stand(at, STANCE);
  const to = stand(next, 0);
  const way = smooth(0, 1, u) * 0.65 + u * 0.35;
  const wrist = from.wrist.map((v, i) => mix(v, to.wrist[i], way));
  wrist[1] += ARC * Math.sin(Math.PI * u ** 0.85) ** 0.9;
  wrist[0] += SIDES[paw] * 0.015 * Math.sin(Math.PI * u);
  const hang = mix(LEAVE_PITCH, 0.48, smooth(0.08, 0.6, u));
  const pitch = mix(hang, LAND_PITCH, smooth(0.75, 0.96, u));
  const curl = 0.5 * Math.sin(Math.PI * clamp(u * 2.2, 0, 1)) - 0.45 * Math.sin(Math.PI * clamp((u - 0.4) / 0.6, 0, 1));
  const spread = mix(0.2, 1, smooth(0.3, 0.7, u));
  return { wrist, pitch, yaw: mix(at.yaw, next.yaw, way), load: 0, spread, curl, lift: Math.sin(Math.PI * u), planted: false, since, step: k };
}

export function recentLandings(time, within = 0.8) {
  const found = [];
  for (let paw = 0; paw < 2; paw++) {
    const k = Math.min(Math.floor(time / CYCLE + paw * 0.5 + 1e-9), lastStep(paw));
    for (let back = 0; back < 2; back++) {
      const ago = time - landing(paw, k - back);
      if (ago >= 0 && ago < within) found.push({ paw, ago });
    }
  }
  return found;
}

export function headAt(time) {
  const step = (time / CYCLE) * Math.PI * 2;
  let dip = 0;
  for (const { ago } of recentLandings(time)) dip += 0.022 * (ago / 0.11) * Math.exp(1 - ago / 0.11);
  const moving = 1 - smooth(EASE_AT + 0.3, EASE_AT + 1.8, time);
  const s = walked(time);
  const at = placeBeside(s, 0.028 * Math.sin(step + 0.5) * moving);
  return {
    s,
    x: at.x,
    y: pointAt(s).y + eyeAt(s) + 0.01 * Math.cos(step * 2 + 0.6) * moving - dip,
    z: at.z,
    roll: 0.026 * Math.sin(step + 0.9) * moving,
    pitch: -PITCH_DOWN + 0.018 * Math.cos(step * 2 + 1.1) * moving - dip * 0.5,
    yaw: at.yaw + 0.012 * Math.sin(step + 2) * moving,
  };
}

// The arm is a cheat for the eyes alone: it aims at a point beside and under them, so that its end stays out of the picture.
export function forearm(paw, state, time) {
  const { wrist, lift } = state;
  const s = walked(time);
  const eye = pointAt(s);
  const forward = [-Math.sin(eye.yaw), -Math.cos(eye.yaw)];
  const ahead = (wrist[0] - eye.x) * forward[0] + (wrist[2] - eye.z) * forward[1];
  const aim = placeBeside(s, SIDES[paw] * HIDDEN.x, Math.min(-HIDDEN.behind, ahead - 0.45));
  const under = groundHeight(wrist[0], wrist[2]) + (eyeAt(s) - EYE_HEIGHT);
  const away = [aim.x - wrist[0], under + HIDDEN.y + HIDDEN.lift * lift - wrist[1], aim.z - wrist[2]];
  const far = Math.hypot(...away);
  const back = -(away[0] * forward[0] + away[2] * forward[1]) / far;
  const length = clamp((ahead - END_AHEAD) / back, FORE_METRES, LONGEST_ARM);
  return wrist.map((v, i) => v + (away[i] / far) * length);
}
