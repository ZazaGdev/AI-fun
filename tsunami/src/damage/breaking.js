import { STEP } from '../event/script.js';

// Depth times speed squared, in m3/s2, because the push of the flow on a wall grows with it.
export const STRENGTH = {
  awning: 2.5, cloth: 1, glass: 7, shopfront: 9, door: 11, sign: 12, shutter: 13, cooler: 16, railing: 16, infill: 30, furniture: 4,
  fence: 26, 'road sign': 14, tree: 30, lamp: 60, pole: 95, bush: 34, plant: 6, 'sea wall': 150,
};
const SPREAD = [0.55, 1.6];
// Standing water counts too, because it presses on a dry room even where nothing flows.
const STILL = 1.3;

const share = (id, salt = 0) => {
  const v = Math.sin(id * 127.1 + salt * 311.7 + 3.7) * 43758.5453;
  return v - Math.floor(v);
};
export const seeded = share;

export const strengthOf = (kind, id) => (STRENGTH[kind] ?? Infinity) * (SPREAD[0] + (SPREAD[1] - SPREAD[0]) * share(id));

export function loadOn(water, bottom, isWall = false) {
  if (!water || water.level < bottom + 0.25) return 0;
  const reach = Math.min(1, (water.level - bottom) / 0.8);
  return reach * (water.depth * (water.u * water.u + water.w * water.w) + (isWall ? STILL * water.depth * water.depth : 0));
}

export const breaks = (kind, id, load) => load > strengthOf(kind, id);

const HOLD = { kiosk: 9, timber: 50, house: 88, block: Infinity };
const LASTS = { kiosk: [0.8, 2], timber: [2.2, 28], house: [2.5, 23], block: [1, 1] };

// Harm adds up, because houses that fell at the first touch of one load would all fall in the same second. The water needs
// time to wash the foot of a wall out, so two houses under the same load can stand for a different while.
export function createHouse(b) {
  const holds = HOLD[b.family];
  const lasts = LASTS[b.family][0] + LASTS[b.family][1] * share(b.id, 20);
  let harm = 0;
  return {
    get harm() { return harm; },
    get share() { return holds; },
    push(load, steps = 1) {
      const over = load / holds;
      if (over > 0.4) harm += Math.min(1.8, over) * STEP * steps / lasts;
      return harm >= 1;
    },
  };
}
