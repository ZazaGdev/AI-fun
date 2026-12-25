import { AIR_PRESSURE, arrivalAt, pressureAt } from './blast.js';

const smooth = (from, to, v) => {
  const k = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

export const BEND = { most: 14, full: 40, fades: 600, gone: 900 };

// Pixels of a picture of 1080 lines. By the root of the pressure, because by the pressure itself nothing would be seen past 150 m.
export const bendAt = (front) => (front <= 0 ? 0
  : BEND.most * Math.min(1, Math.sqrt(pressureAt(front) / BEND.full)) * (1 - smooth(BEND.fades, BEND.gone, front)));

// Far thicker than a real front, which would be thinner than a pixel, and growing so that it can still be seen far off.
export const thickAt = (front) => Math.min(9, Math.max(3, front * 0.022));

export const JOLT_FOR = 0.07;

export function joltAt(since, away) {
  const after = since - arrivalAt(away);
  if (away >= BEND.gone || after <= 0 || after >= JOLT_FOR) return 0;
  const strength = Math.min(1, Math.sqrt(pressureAt(away) / (AIR_PRESSURE * 0.12)));
  return Math.sin((Math.PI * after) / JOLT_FOR) ** 2 * strength * (1 - smooth(BEND.fades, BEND.gone, away));
}
