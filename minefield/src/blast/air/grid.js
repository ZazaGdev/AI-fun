import { SOIL } from '../../field/layout.js';

export const CELLS = [96, 48, 96];
export const CELL = 0.1;
export const LIGHT_CELLS = CELLS.map((n) => n / 2);
export const SIZE = CELLS.map((n) => n * CELL);
export const ORIGIN = [-SIZE[0] / 2, SOIL, -SIZE[2] / 2];
export const STEP = 1 / 60;
// More would only make a slow card slower; the air then lags behind for a moment.
export const MOST_A_PICTURE = 2;
export const EMIT_FOR = 0.25;
export const SMOKE_FOR = 2;
export const TRAIL_FOR = 0.5;
export const THINS_FROM = 3;
export const ENDS = 13;
// So that a thousandth of the matter is left when the air stops.
const THINNING = (2 * Math.log(1000)) / (ENDS - THINS_FROM) ** 2;

export const MOST_BLASTS = 10;
export const FINGERS = 11;
export const TRAILS = 12;
export const PER_BLAST = 1 + 2 * FINGERS + 2 * TRAILS;

const EARLY = 1e-3;

// Because the game's clock differs from run to run, and microseconds of it grow into another cloud within 2 s.
const sinceFirst = (time, first) => Math.round((time - first) * 1000) / 1000;

export const fadeRate =(sinceLast) => Math.max(0, sinceLast - THINS_FROM) * THINNING;

export const stepsIn = (blasts) => (blasts.length ? Math.ceil((blasts[blasts.length - 1].at + ENDS - blasts[0].at) / STEP - EARLY) : 0);

export function stepsDue(blasts, now, done) {
  if (!blasts.length || now < blasts[0].at) return 0;
  const wanted = Math.min(stepsIn(blasts), Math.floor((now - blasts[0].at) / STEP + EARLY));
  return Math.max(0, Math.min(MOST_A_PICTURE, wanted - done));
}

export function writeBlast(into, slot, blast, first, trails = []) {
  const at = slot * PER_BLAST * 4;
  into.fill(0, at, at + PER_BLAST * 4);
  into.set([blast.x, blast.z, sinceFirst(blast.at, first), blast.strength], at);
  blast.fingers.slice(0, FINGERS).forEach((finger, i) => {
    const speed = finger.speed * blast.strength ** 0.3;
    const direction = [Math.sin(finger.lean) * Math.cos(finger.heading), Math.cos(finger.lean), Math.sin(finger.lean) * Math.sin(finger.heading)];
    into.set([...direction.map((v) => v * speed), finger.drag, finger.width, 0, 0, 0], at + (1 + i * 2) * 4);
  });
  trails.slice(0, TRAILS).forEach((one, i) => {
    into.set([...one.p, sinceFirst(one.release, first), ...one.v, one.drag],at + (1 + 2 * FINGERS + i * 2) * 4);
  });
}

// The part of the box that dust can have reached, so that rays through clear air cost nothing.
export function boundsOf(blasts, now) {
  const low = [Infinity, ORIGIN[1], Infinity];
  const high = [-Infinity, ORIGIN[1] + SIZE[1], -Infinity];
  for (const blast of blasts) {
    const age = now - blast.at;
    if (age < 0) continue;
    const reach = 1.4 + Math.min(2.2, age * 0.45);
    for (const [k, v] of [[0, blast.x], [2, blast.z]]) {
      low[k] = Math.max(ORIGIN[k], Math.min(low[k], v - reach));
      high[k] = Math.min(ORIGIN[k] + SIZE[k], Math.max(high[k], v + reach + (k === 0 ? age * 0.35 : age * 0.15)));
    }
  }
  return low[0] < Infinity ? { low, high } : null;
}
