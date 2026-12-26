import { createDay } from '../day/day.js';
import { PHASES, STEPS_PER_SECOND } from '../day/numbers.js';

const STEP = 1 / STEPS_PER_SECOND;

// Only the page holds its breath when the paws close, so that the day's own time and result stay as they are.
export const HIT_STOP = 0.06;

// Endless, because there is no card yet and the page must be playable day after day.
export function createClock(seed = 1, { hazards = true, endless = false, onStep, aim = (state, look) => look } = {}) {
  const made = (day) => createDay({ seed, day, hazards });
  let owed = 0;
  let pressed = false;
  let pressedAt;
  let anywhere = false;
  let stopped = 0;
  const clock = {
    day: made(1),
    paused: false,
    press(point, wide = false) {
      pressed = true;
      pressedAt = point;
      anywhere = wide;
    },
    steps(count, look, stopOnCatch = false) {
      const mouse = { yaw: 0, pitch: 0, ...look };
      for (let i = 0; i < count; i++) {
        // Left one step late, so that runTo can still arrive at the card.
        if (endless && clock.day.state.phase === 'card') clock.day = made(clock.day.state.day + 1);
        const before = clock.day.state;
        const { yaw, pitch } = pressed ? aim(before, mouse, pressedAt) : mouse;
        const events = clock.day.step({ yaw, pitch, press: pressed, anywhere });
        const { state } = clock.day;
        onStep?.(events, state, clock.day, mouse);
        pressed = false;
        if (stopOnCatch && events.some((event) => event.type === 'caught')) {
          stopped = HIT_STOP;
          return;
        }
      }
    },
    pass(seconds, look) {
      if (clock.paused) return;
      if (stopped > 0) {
        stopped -= seconds;
        return;
      }
      owed += seconds;
      const count = Math.floor(owed / STEP);
      owed -= count * STEP;
      clock.steps(count, look, true);
    },
    // From the start of the day with no input, so that every run sees the same moment.
    runTo(phase, seconds = 0) {
      if (!PHASES.includes(phase)) throw new Error(`There is no phase called ${phase}: use ${PHASES.join(', ')}.`);
      clock.day = made(1);
      clock.paused = true;
      pressed = false;
      stopped = 0;
      owed = 0;
      for (let i = 0; clock.day.state.phase !== phase; i++) {
        if (i > 200 * STEPS_PER_SECOND) throw new Error(`The day never came to ${phase} without input: the phases after card need input.next.`);
        clock.steps(1);
      }
      clock.steps(Math.round(seconds * STEPS_PER_SECOND));
    },
  };
  return clock;
}
