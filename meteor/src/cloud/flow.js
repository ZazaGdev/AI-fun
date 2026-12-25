import { cellAt } from './grid.js';

// The logarithm of the age, because the flow slows: a set lives a second early on and ten and more seconds late.
export const phaseAt = (since) => 2.2 * Math.log1p(Math.max(0, since) / 0.8);
export const sinceOfPhase = (phase) => 0.8 * Math.expm1(phase / 2.2);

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

// Size and place of the noise stay fixed for a whole cycle, or the lobes would swim while the box grows.
export function cycleAt(since, set) {
  const cycle = cycleOf(since, set);
  const peak = Math.max(0, sinceOfPhase(cycle + 0.5 - set * 0.5));
  return {
    weight: weightOf(since, set),
    lobe: lobeAt(peak),
    offset: [part(cycle * 0.618034 + set * 0.37), part(cycle * 0.754878 + set * 0.11), part(cycle * 0.569841 + set * 0.71)],
  };
}
