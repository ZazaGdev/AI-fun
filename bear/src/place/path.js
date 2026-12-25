import { smooth } from './noise.js';

export const LENGTH = 18.75;
export const MOUTH = 5.5;
export const CLEARING_END = 15;

const EYE_LOW = 0.58;
const EYE_HIGH = 1;
const DROP = 0.45;

const bend = (u) => 0.8 * Math.sin((2 * Math.PI * (u - 4)) / 13.5) * smooth(2.5, 8.5, u) * (1 - smooth(12.5, 19, u));

const FROM = -6;
const TO = 30;
const FINE = 0.02;
const along = [];
for (let i = 0, s = 0, u = FROM; u <= TO; i++, u = FROM + i * FINE) {
  if (i) s += Math.hypot(FINE, bend(u) - bend(u - FINE));
  along.push(s);
}
const AT_BED = along[Math.round(-FROM / FINE)];

export function uAt(s) {
  const want = s + AT_BED;
  let lo = 0;
  let hi = along.length - 1;
  if (want <= 0) return FROM + want;
  if (want >= along[hi]) return TO + want - along[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (along[mid] < want) lo = mid;
    else hi = mid;
  }
  return FROM + (lo + (want - along[lo]) / (along[hi] - along[lo])) * FINE;
}

export function sAt(u) {
  const k = Math.min(along.length - 1.001, Math.max(0, (u - FROM) / FINE));
  const i = Math.floor(k);
  return along[i] + (along[i + 1] - along[i]) * (k - i) - AT_BED;
}

export const END_U = uAt(LENGTH);
const BANK_U = uAt(CLEARING_END);

export const xAt = (u) => bend(u);

export const wayHeight = (u) => -DROP * smooth(BANK_U, END_U, u) + 0.035 * Math.sin(u * 0.9 + 0.4) * smooth(4, 7, u) * (1 - smooth(BANK_U - 1, BANK_U + 1, u));

const slope = (u) => (bend(u + 0.01) - bend(u - 0.01)) / 0.02;

// The yaw is the camera's own convention, because the head and the paws take it as it is.
export function pointAt(s) {
  const u = uAt(s);
  return { x: bend(u), y: wayHeight(u), z: -u, yaw: Math.atan(-slope(u)) };
}

export function placeBeside(s, side, ahead = 0) {
  const p = pointAt(s);
  return {
    x: p.x + Math.cos(p.yaw) * side - Math.sin(p.yaw) * ahead,
    z: p.z - Math.sin(p.yaw) * side - Math.cos(p.yaw) * ahead,
    yaw: p.yaw,
  };
}

export const eyeAt = (s) => EYE_LOW + (EYE_HIGH - EYE_LOW) * smooth(LENGTH - 1, LENGTH, s);

export function offWay(x, z) {
  const u = Math.min(END_U, Math.max(0, -z));
  const across = (x - bend(u)) / Math.hypot(1, slope(u));
  return Math.hypot(across, -z - u);
}
