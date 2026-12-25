import { groundHeight } from '../place/ground-height.js';
import { hash2, mix, smooth, clamp } from '../place/noise.js';
import { SIZE, WRIST as SHAPE_WRIST } from './paw-shape.js';

export const WRIST = SHAPE_WRIST.map((v) => v * SIZE);

export const CYCLE = 1.2;
export const SPEED = 1.45;
export const EYE_HEIGHT = 0.71;
export const PITCH_DOWN = (23 * Math.PI) / 180;
export const FOV = 64;
export const LAND_AHEAD = 0.98;
export const STANCE = 0.7;
export const SIDES = [-1, 1];
const PAW_X = 0.195;
const UPPER_LENGTH = 0.38 * SIZE;
const FORE_LENGTH = 0.32 * SIZE;
const HEEL = [0.004 * SIZE, 0.012 * SIZE];
const TOE = [0.008 * SIZE, -0.17 * SIZE];

export const walked = (time) => SPEED * time;

export const landing = (paw, k) => (k - paw * 0.5) * CYCLE;

export function plant(paw, k) {
  const side = SIDES[paw];
  const seed = ((k % 4) + 4) % 4;
  const x = side * (PAW_X + (hash2(seed, paw, 31) - 0.5) * 0.04);
  const z = -(SPEED * landing(paw, k) + LAND_AHEAD + (hash2(seed, paw, 32) - 0.5) * 0.06);
  return { x, z, y: groundHeight(x, z - 0.09) - 0.004, yaw: -side * (0.04 + hash2(seed, paw, 33) * 0.09) };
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
  if (since < SETTLE) pitch = LAND_PITCH * (1 - smooth(0, SETTLE, since));
  else if (since > STANCE - ROLL) {
    pitch = LEAVE_PITCH * smooth(STANCE - ROLL, STANCE, since) ** 1.3;
    pivot = TOE;
  }
  const load = smooth(0, 0.11, since) * (1 - smooth(STANCE - 0.2, STANCE - 0.02, since));
  return { wrist: turned(at, pivot, pitch), pitch, yaw: at.yaw, load, spread: load, curl: 0.05, planted: true, since };
}

export function pawAt(paw, time) {
  const phase = time / CYCLE + paw * 0.5;
  const k = Math.floor(phase + 1e-9);
  const since = Math.max(0, (phase - k) * CYCLE);
  const at = plant(paw, k);
  if (since <= STANCE) return { ...stand(at, since), step: k };
  const u = (since - STANCE) / (CYCLE - STANCE);
  const next = plant(paw, k + 1);
  const from = stand(at, STANCE);
  const to = stand(next, 0);
  const way = smooth(0, 1, u) * 0.65 + u * 0.35;
  const wrist = from.wrist.map((v, i) => mix(v, to.wrist[i], way));
  wrist[1] += 0.17 * Math.sin(Math.PI * u ** 0.85) ** 0.9;
  wrist[0] += SIDES[paw] * 0.035 * Math.sin(Math.PI * u);
  const hang = mix(LEAVE_PITCH, -1.05, smooth(0, 0.3, u));
  const pitch = mix(hang, LAND_PITCH, smooth(0.35, 0.93, u));
  const curl = 0.75 * Math.sin(Math.PI * clamp(u * 1.15, 0, 1));
  return { wrist, pitch, yaw: mix(at.yaw, next.yaw, way), load: 0, spread: 0.15, curl, planted: false, since, step: k };
}

export function recentLandings(time, within = 0.8) {
  const found = [];
  for (let paw = 0; paw < 2; paw++) {
    const k = Math.floor(time / CYCLE + paw * 0.5 + 1e-9);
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
  return {
    x: 0.028 * Math.sin(step + 0.5),
    y: EYE_HEIGHT + 0.01 * Math.cos(step * 2 + 0.6) - dip,
    z: -walked(time),
    roll: 0.026 * Math.sin(step + 0.9),
    pitch: -PITCH_DOWN + 0.018 * Math.cos(step * 2 + 1.1) - dip * 0.5,
    yaw: 0.012 * Math.sin(step + 2),
  };
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export function reach(paw, wrist, time) {
  const side = SIDES[paw];
  let shoulder = [side * 0.31, EYE_HEIGHT - 0.43, -walked(time) + 0.27];
  let away = minus(wrist, shoulder);
  let far = Math.hypot(...away);
  const most = (UPPER_LENGTH + FORE_LENGTH) * 0.975;
  if (far > most) {
    shoulder = wrist.map((v, i) => v - (away[i] / far) * most);
    away = minus(wrist, shoulder);
    far = most;
  }
  const u = away.map((v) => v / far);
  const a = (UPPER_LENGTH ** 2 - FORE_LENGTH ** 2 + far * far) / (2 * far);
  const h = Math.sqrt(Math.max(0, UPPER_LENGTH ** 2 - a * a));
  const pole = [side, -0.1, -0.05];
  const lean = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2];
  const out = pole.map((v, i) => v - u[i] * lean);
  const long = Math.hypot(...out) || 1;
  return { shoulder, elbow: shoulder.map((v, i) => v + u[i] * a + (out[i] / long) * h) };
}
