import { clamp, hash } from '../field/noise.js';

export const KINDS = 3;
export const DELAY_MOST = 0.02;
const NEAR_EYE = 1.2;
const FAR_EYE = 12;
// Low enough that a later mine near the eye is still not heard over the first one at the far side of the field.
const LATER = 0.68;

export const SILENT_FOR = 3;
export const INSECTS_OVER = 4;
export const BIRDS_AFTER = SILENT_FOR + INSECTS_OVER;
export const LOOP_BIRDS = { after: 12, over: 8 };

export const delayOf = (far) => DELAY_MOST * clamp((far - NEAR_EYE) / (FAR_EYE - NEAR_EYE), 0, 1);
export const cutoffOf = (far) => clamp(16000 * (4 / far) ** 1.5, 2500, 16000);

export function blastCues(blasts, seed) {
  let kind = Math.floor(hash(seed, 0, 501) * KINDS);
  let first = kind;
  return blasts.map((blast, i) => {
    // A step of one or two, never none, so that no two in a row are the same recording.
    const next = (kind + 1 + Math.floor(hash(seed, blast.square, 502) * (KINDS - 1))) % KINDS;
    // The third is the one not heard yet, or a short game could go by with only two of the three.
    if (i) kind = i === 2 ? KINDS - kind - first : next;
    const own = hash(seed, blast.square, 503);
    return {
      name: `blast${kind + 1}`,
      kind: 'blast',
      square: blast.square,
      at: blast.at,
      place: [blast.x, 0, blast.z],
      gain: i ? LATER * (0.82 + 0.18 * own) : 1,
      pace: 0.93 + 0.14 * hash(seed, blast.square, 504),
    };
  });
}

// On the game's clock, because the checks do not know the audio's time, in which `made` is and which stands at `when` now.
export const askedOf = (cue, made, now, when) => ({ name: cue.name, square: cue.square, at: cue.at, due: now + (made.when - when), delay: made.delay, far: made.far, gain: cue.gain, place: cue.place });

export function birdCalls(blasts, seed) {
  if (!blasts.length) return [];
  let at = blasts[blasts.length - 1].at + BIRDS_AFTER + 0.3;
  return [1, 2, 3, 4].map((n) => {
    const angle = hash(seed, n, 511) * Math.PI * 2;
    const far = 5 + 4 * hash(seed, n, 512);
    const call = { name: `bird${n}`, kind: 'bird', at, place: [Math.cos(angle) * far, 0.5, Math.sin(angle) * far], gain: 0.7 + 0.3 * hash(seed, n, 513), pace: 0.95 + 0.1 * hash(seed, n, 514) };
    // Shorter each time, because one bird after another dares and even gaps would sound like a signal.
    at += 2.1 - n * 0.3 + 0.6 * hash(seed, n, 515);
    return call;
  });
}

export function meadowShares(blasts, now) {
  if (!blasts.length || now < blasts[0].at) return { birds: 1, insects: 1 };
  const since = now - blasts[blasts.length - 1].at;
  return {
    birds: clamp((since - LOOP_BIRDS.after) / LOOP_BIRDS.over, 0, 1),
    insects: clamp((since - SILENT_FOR) / INSECTS_OVER, 0, 1),
  };
}
