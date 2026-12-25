import { arrivalAt, pressureAt } from './blast.js';

/** Seconds after the hit between which every swing dies, so that the town is back at exact rest. */
export const CALM = [9, 12];
// kPa, set so that nothing moves past about 700 m, where the front is too weak to be seen in a crown.
const STILL = 3.7;
const FULL = 29;
// Longer in seconds than the front's own wind, because by that wind alone a plant only twitches.
const HELD = 0.3;
const KICK = 0.8;
const PEAK_SEARCH = 4;

const soft = (from, to, v) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export const shareAt = (r) => Math.min(1, Math.max(0, (pressureAt(r) - STILL) / (FULL - STILL))) ** 0.9;

export const calmAt = (since) => 1 - soft(CALM[0], CALM[1], since);

// A closed form and not steps, so that any time can be asked for: a kick from the front plus a load that holds and dies away.
function answer(hz, damping) {
  const w = 2 * Math.PI * hz;
  const wd = w * Math.sqrt(1 - damping * damping);
  const c = (w * w) / (w * w - (2 * damping * w) / HELD + 1 / (HELD * HELD));
  const b = (KICK * w + c / HELD - damping * w * c) / wd;
  return (t) => (t <= 0 ? 0 : c * Math.exp(-t / HELD) + Math.exp(-damping * w * t) * (b * Math.sin(wd * t) - c * Math.cos(wd * t)));
}

/** `stem` and `crown` are the most that wood gives, in radians, so no plant ever bends beyond them. */
export function createSwing(r, { hz, damping, stem, crown, lag = 0.1 / hz }) {
  const share = shareAt(r);
  if (!share) return null;
  const move = answer(hz, damping);
  let peak = 0;
  for (let t = 0; t < PEAK_SEARCH / hz; t += 0.02 / hz) peak = Math.max(peak, move(t));
  const arrival = arrivalAt(r);
  return {
    arrival,
    at(since) {
      const t = since - arrival;
      if (t <= 0 || since >= CALM[1]) return null;
      const calm = calmAt(since);
      // Held to 1, because the peak was found by samples and the true one can lie a hair above it.
      const reach = (v) => Math.min(1, v / peak) * share * calm;
      const top = reach(move(t - lag));
      // Less on the way back, because leaves that trail a returning stem are not in a wind.
      return [reach(move(t)) * stem, (top < 0 ? top * 0.6 : top) * crown];
    },
  };
}
