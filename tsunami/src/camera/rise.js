import { clamp, mix } from '../ground/noise.js';

export const VIEWS = {
  beach: { key: '1', name: 'Beach', from: [50, 4.4, 4], to: [-40, 1.4, 26], fov: 58 },
  street: { key: '2', name: 'Street', from: [122, 10.8, 1.5], to: [66, 4, -1], fov: 60 },
  above: { key: '3', name: 'Above', from: [215, 74, -128], to: [52, 0, 18], fov: 52 },
  wall: { key: '4', name: 'Sea wall', from: [70, 4.1, 34], to: [40, 2.9, -10], fov: 60 },
  roof: { key: '5', name: 'Rooftop', from: [104, 27, 44], to: [20, 2, 6], fov: 60 },
};
export const RISE_TO = 'above';
export const RISE_SECONDS = 3.6;

// Seconds before the water is there. No longer, because the wave coming at the lens is what one came to see.
const LEAD = 1.2;
// Over the solver's level, because chop and lumps are drawn up to 1.2 m higher.
const CLEARANCE = 1.4;
// No further, because water that heaps up in front of the houses for a moment comes nearer too and then stays there.
const LOOK_FAR = 28;
const SHALLOW = 0.25;
const AT_IT = 4;
const [MEMORY, LEAST_MEMORY] = [0.5, 0.25];

export const [WATCHING, RISING, RISEN, FREE] = ['watching', 'rising', 'risen', 'free'];

export function after(mode, what) {
  if (what === 'chosen') return WATCHING;
  if (what === 'given' || what === 'taken') return FREE;
  if (what === 'covered') return mode === WATCHING ? RISING : mode;
  if (what === 'arrived') return mode === RISING ? RISEN : mode;
  throw new Error(`The camera knows nothing of "${what}": use chosen, given, taken, covered or arrived.`);
}

export const leftByItself = (mode) => mode === RISING || mode === RISEN;

/**
 * Watches the water that stands as high as the camera, in the four directions, and tells when it will be here.
 * By how fast its edge comes nearer and not by how fast it flows, because in front of the houses water heaps up higher than the
 * camera in the street and stays there. `waterAt` is the 2 m copy.
 */
export function createLookout(waterAt) {
  let seen = [];
  return {
    forget() { seen = []; },
    covered([x, y, z], time) {
      const high = (px, pz) => {
        const water = waterAt(px, pz);
        return water && water.depth >= SHALLOW && water.level + CLEARANCE >= y;
      };
      const away = [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([a, b]) => {
        for (let d = 0; d <= LOOK_FAR; d += 2) for (const side of [-4, -2, 0, 2, 4]) if (high(x + a * d + b * side, z + b * d + a * side)) return d;
        return Infinity;
      });
      if (Math.min(...away) <= AT_IT) return true;
      if (seen.length && time < seen.at(-1).time) seen = [];
      if (!seen.length || time > seen.at(-1).time) seen.push({ time, away });
      while (time - seen[0].time > MEMORY) seen.shift();
      const [first] = seen;
      const passed = time - first.time;
      if (passed < LEAST_MEMORY) return false;
      return away.some((now, k) => Number.isFinite(first.away[k]) && now < first.away[k] && now * passed < LEAD * (first.away[k] - now));
    },
  };
}

export function dryStart([x, y, z], waterAt) {
  let level = -Infinity;
  for (const a of [-2, 0, 2]) for (const b of [-2, 0, 2]) level = Math.max(level, waterAt(x + a, z + b)?.level ?? -Infinity);
  return [x, Math.max(y, level + CLEARANCE), z];
}

// A curve that leaves straight up and only then turns aside, because houses stand at both sides of the street.
export function placeOnTheWay(from, to, part) {
  const t = clamp(part, 0, 1);
  const s = t * t * t * (t * (t * 6 - 15) + 10);
  return { share: s, at: from.map((v, k) => (k === 1 ? mix(mix(v, to[k], s), to[k], s) : mix(v, to[k], s * s))) };
}

export const turnBetween = (from, to, share) => from + (((((to - from + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI) * share;
