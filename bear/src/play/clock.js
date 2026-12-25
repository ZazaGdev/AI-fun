import { createDay } from '../day/day.js';
import { PHASES, STEPS_PER_SECOND } from '../day/numbers.js';

const STEP = 1 / STEPS_PER_SECOND;

export function createClock(seed = 1) {
  let owed = 0;
  let pressed = false;
  const clock = {
    day: createDay({ seed, day: 1 }),
    paused: false,
    press() {
      pressed = true;
    },
    steps(count, { yaw = 0, pitch = 0 } = {}) {
      for (let i = 0; i < count; i++) {
        clock.day.step({ yaw, pitch, press: pressed });
        pressed = false;
      }
    },
    pass(seconds, look) {
      if (clock.paused) return;
      owed += seconds;
      const count = Math.floor(owed / STEP);
      owed -= count * STEP;
      clock.steps(count, look);
    },
    // From the start of the day with no input, so that every run sees the same moment.
    runTo(phase, seconds = 0) {
      if (!PHASES.includes(phase)) throw new Error(`There is no phase called ${phase}: use ${PHASES.join(', ')}.`);
      clock.day = createDay({ seed, day: 1 });
      clock.paused = true;
      pressed = false;
      for (let i = 0; clock.day.state.phase !== phase; i++) {
        if (i > 200 * STEPS_PER_SECOND) throw new Error(`The day never came to ${phase} without input: the phases after card need input.next.`);
        clock.steps(1);
      }
      clock.steps(Math.round(seconds * STEPS_PER_SECOND));
    },
  };
  return clock;
}
