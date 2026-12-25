import { AIR_PRESSURE, arrivalAt, frontAt, pressureAt } from './blast.js';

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

export const MIST = { from: 0.25, stands: 1.3, gone: 1.75, near: 60, far: 260, skin: 45, past: 12 };

// It slows down behind the front, because only the pull after the push cools the moist air, and the pull weakens with the distance.
export function mistAt(since) {
  const radius = since <= MIST.from ? 0 : (MIST.far - MIST.past) * (1 - Math.exp(-(since - 0.08) / 0.33));
  const inside = Math.max(MIST.near, radius - MIST.skin);
  return {
    radius,
    inner: inside + (radius + MIST.past - inside) * smooth(MIST.stands, MIST.gone, since),
    amount: smooth(MIST.from, 0.42, since) * (1 - smooth(MIST.stands - 0.1, MIST.gone, since)),
  };
}

export const SKIRT = { inner: 28, weak: 230, reach: 330, hangs: 0.6, lasts: 2.1 };
// Over before 24 s of event time, because from then on the picture must cost what it did.
export const SKIRT_UNTIL = arrivalAt(SKIRT.reach) + SKIRT.lasts;

export const skirtStrength = (r) => Math.min(1, Math.sqrt(pressureAt(r) / 40)) * smooth(SKIRT.inner, SKIRT.inner + 14, r) * (1 - smooth(SKIRT.weak, SKIRT.reach, r));

// The distances in which dust still stands, so that no other picture point pays for reading it.
export function skirtRing(since) {
  if (since <= 0 || since >= SKIRT_UNTIL) return [0, 0];
  return [Math.max(SKIRT.inner, frontAt(since - SKIRT.lasts)), Math.min(SKIRT.reach, frontAt(since))];
}

// A table for the card, because the arrival has no closed form.
export function skirtTable(many = 128) {
  const data = new Float32Array(many * 4);
  for (let k = 0; k < many; k++) {
    const r = ((k + 0.5) / many) * SKIRT.reach;
    data.set([arrivalAt(r), skirtStrength(r), 0, 0], k * 4);
  }
  return data;
}

export const JOLT_FOR = 0.07;

export function joltAt(since, away) {
  const after = since - arrivalAt(away);
  if (away >= BEND.gone || after <= 0 || after >= JOLT_FOR) return 0;
  const strength = Math.min(1, Math.sqrt(pressureAt(away) / (AIR_PRESSURE * 0.12)));
  return Math.sin((Math.PI * after) / JOLT_FOR) ** 2 * strength * (1 - smooth(BEND.fades, BEND.gone, away));
}
