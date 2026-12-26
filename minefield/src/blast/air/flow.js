import { STEP } from './grid.js';

// Not longer, otherwise the jets draw the carried noise out into hair.
export const PERIOD = 0.75;

const part = (value) => value - Math.floor(value);
const phaseAt = (steps, set) => (steps * STEP) / PERIOD + set * 0.5;

// Two sets half a cycle apart, so that the one that starts anew carries no weight at that moment.
export function flowAt(steps, set) {
  const phase = phaseAt(steps, set);
  const cycle = Math.floor(phase);
  return {
    weight: 1 - Math.abs(2 * part(phase) - 1),
    fresh: steps <= 0 || cycle !== Math.floor(phaseAt(steps - 1, set)),
    offset: [part(cycle * 0.618034 + set * 0.37), part(cycle * 0.754878 + set * 0.11), part(cycle * 0.569841 + set * 0.71)],
  };
}
