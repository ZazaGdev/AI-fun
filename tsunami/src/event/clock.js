import { STEP } from './script.js';

const MOST_STEPS = 4;

/** The one clock. It moves in whole steps, so that two runs of the event do exactly the same. */
export function createClock({ onStep, onRestart, mayStep = () => true, first = 0 }) {
  let steps = 0;
  let paused = false;
  let left = 0;
  const base = Math.round(first / STEP);
  const advance = (count) => {
    for (let i = 0; i < count; i++) {
      if (!mayStep(steps)) return i;
      onStep((base + steps) * STEP, steps);
      steps++;
    }
    return count;
  };
  return {
    get time() { return (base + steps) * STEP; },
    get steps() { return steps; },
    get paused() { return paused; },
    pause() { paused = true; left = 0; },
    play() { paused = false; },
    restart() { steps = 0; left = 0; onRestart(); },
    tick(seconds) {
      if (paused) return 0;
      left += Math.min(seconds, 0.25);
      const count = Math.min(MOST_STEPS, Math.floor(left / STEP + 1e-6));
      const done = advance(count);
      left = count === MOST_STEPS ? 0 : left - done * STEP;
      return done;
    },
    advance,
  };
}
