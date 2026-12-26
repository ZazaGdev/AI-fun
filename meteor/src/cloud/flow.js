import { cellAt, turnAt } from './grid.js';

// A set must be renewed before the roll turns it this far, in radians, or its lobes are drawn out into hair.
export const MOST_TURN = 1.2;
const EVERY = 0.05;
const LAST = 260;

// The logarithm of the age, because the flow slows: a set lives a second early on and ten and more seconds late.
export const rateAt = (since) => Math.max(2.2 / (since + 0.8), turnAt(since) / MOST_TURN);

const TABLE = Array.from({ length: Math.round(LAST / EVERY) + 1 }, () => 0);
for (let k = 1; k < TABLE.length; k++) TABLE[k] = TABLE[k - 1] + rateAt((k - 0.5) * EVERY) * EVERY;
const PAST = rateAt(LAST);

export function phaseAt(since) {
  const at = Math.max(0, since) / EVERY;
  const k = Math.floor(at);
  if (k >= TABLE.length - 1) return TABLE.at(-1) + (Math.max(0, since) - LAST) * PAST;
  return TABLE[k] + (TABLE[k + 1] - TABLE[k]) * (at - k);
}

export function sinceOfPhase(phase) {
  if (phase <= 0) return 0;
  if (phase >= TABLE.at(-1)) return LAST + (phase - TABLE.at(-1)) / PAST;
  let low = 0;
  let high = TABLE.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (TABLE[middle] > phase) high = middle;
    else low = middle;
  }
  return (low + (phase - TABLE[low]) / (TABLE[high] - TABLE[low])) * EVERY;
}

export const cycleOf = (since, set) => Math.floor(phaseAt(since) + set * 0.5);

export function weightOf(since, set) {
  const phase = phaseAt(since) + set * 0.5;
  return 1 - Math.abs(2 * (phase - Math.floor(phase)) - 1);
}

const smooth = (value) => {
  const k = Math.min(1, Math.max(0, value));
  return k * k * (3 - 2 * k);
};

export const lobeAt = (since) => cellAt(since) * (4.3 + 6.7 * smooth(since / 20));

const part = (value) => value - Math.floor(value);

// Size and place of the noise stay fixed for a whole cycle, or the lobes would swim while the box grows. The cycle is
// the one of the last step, because its map was renewed then; the weight follows the picture, which lies up to a step before.
export function cycleAt(since, set, shown = since) {
  const cycle = cycleOf(since, set);
  const peak = sinceOfPhase(cycle + 0.5 - set * 0.5);
  return {
    start: sinceOfPhase(cycle - set * 0.5),
    peak,
    weight: cycleOf(shown, set) === cycle ? weightOf(shown, set) : 0,
    lobe: lobeAt(peak),
    offset: [part(cycle * 0.618034 + set * 0.37), part(cycle * 0.754878 + set * 0.11), part(cycle * 0.569841 + set * 0.71)],
  };
}
