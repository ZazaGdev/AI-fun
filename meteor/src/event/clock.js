import { STEP, paceAt } from './script.js';

const MOST_STEPS = 4;
export const PACES = [1, 1 / 4, 1 / 16];

/** The one clock. It moves in whole steps, so that two runs of the event do exactly the same. */
export function createClock({ onStep, onRestart }) {
  let steps = 0;
  let paused = false;
  let pace = 1;
  // Full after a scripted step, because the state itself then has to be shown and not a moment before it.
  let left = STEP;
  const advance = (count) => {
    for (let i = 0; i < count; i++) {
      onStep((steps + 1) * STEP, steps);
      steps++;
    }
    if (count > 0) left = STEP;
    return count;
  };
  const part = () => Math.min(1, Math.max(0, left / STEP));
  return {
    get steps() { return steps; },
    get stepped() { return steps * STEP; },
    get part() { return part(); },
    get time() { return Math.max(0, (steps - 1 + part()) * STEP); },
    get pace() { return pace; },
    get paused() { return paused; },
    setPace(value) {
      if (!(value > 0 && value <= 1)) throw new Error(`The pace ${value} is not possible: use one of ${PACES.join(', ')}, or any number above 0 up to 1.`);
      pace = value;
    },
    pause() { paused = true; },
    play() { paused = false; },
    restart() { steps = 0; left = STEP; onRestart(); },
    tick(seconds) {
      if (paused) return 0;
      left += Math.min(seconds, 0.25) * pace * paceAt(Math.max(0, (steps - 1 + part()) * STEP));
      const count = Math.max(0, Math.min(MOST_STEPS, Math.floor(left / STEP + 1e-6)));
      for (let i = 0; i < count; i++) {
        onStep((steps + 1) * STEP, steps);
        steps++;
      }
      left = count === MOST_STEPS ? 0 : left - count * STEP;
      return count;
    },
    advance,
  };
}
