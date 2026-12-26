const FAST = 1.6;
const SLOWEST = 1 / 14;
const TURN = FAST / SLOWEST - 1;

// The logarithm of the age, because the flow slows: a set lives under a second early on and fourteen late.
export const phaseOf = (since) => (since < TURN ? FAST * Math.log1p(Math.max(0, since)) : FAST * Math.log1p(TURN) + (since - TURN) * SLOWEST);

export const sinceOf = (phase) => (phase < phaseOf(TURN) ? Math.expm1(Math.max(0, phase) / FAST) : TURN + (phase - phaseOf(TURN)) / SLOWEST);

const part = (value) => value - Math.floor(value);

// The cycle is the one of the last step, the rest follows the picture, which lies up to a step before.
export function setAt(since, set, shown = since) {
  const cycle = Math.floor(phaseOf(since) + set * 0.5);
  const phase = Math.max(cycle, phaseOf(shown) + set * 0.5);
  return {
    cycle,
    weight: 1 - Math.abs(2 * (phase - cycle) - 1),
    age: Math.max(0, shown - sinceOf(cycle - set * 0.5)),
    offset: [part(cycle * 0.618034 + set * 0.37), part(cycle * 0.754878 + set * 0.11), part(cycle * 0.569841 + set * 0.71)],
  };
}

const COARSE_FROM = 60;
const RATE = 30;
const LATE_RATE = 15;

export const sinceAtStep = (step) => (step <= COARSE_FROM * RATE ? step / RATE : COARSE_FROM + (step - COARSE_FROM * RATE) / LATE_RATE);
