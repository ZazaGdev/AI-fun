import { SEED, STEP } from '../src/sim/feel.js';
import { createFight } from '../src/sim/fight.js';
import { FIRST_TRAIN } from '../src/sim/levels/first-train.js';
import { createAutopilot } from '../tests/autopilot.js';

export function record(pilot, mostSteps = 120 * 240) {
  const fight = createFight(FIRST_TRAIN, SEED);
  const next = createAutopilot(pilot);
  const inputs = [];
  while (!fight.over && inputs.length < mostSteps) {
    const input = next(fight);
    inputs.push(input);
    fight.step(input);
  }
  return { inputs, over: fight.over, time: fight.time, real: inputs.length * STEP, fight };
}

let shortest = null;

export function shortestWin(pilots = 24) {
  if (shortest) return shortest;
  let best = null;
  for (let pilot = 1; pilot <= pilots; pilot++) {
    const run = record(pilot);
    if (run.over === 'won' && (!best || run.real < best.real)) best = run;
  }
  if (!best) throw new Error(`The made-up player won none of ${pilots} fights of the game's seed. Run npm test: the fight itself is off.`);
  shortest = best;
  return best;
}

// Running to and fro in the open keeps time at full speed, so that a fight is lost quickly.
export function quickLoss() {
  const fight = createFight(FIRST_TRAIN, SEED);
  const inputs = [];
  while (!fight.over && inputs.length < 120 * 60) {
    const input = { forward: 0, strafe: Math.floor(inputs.length / 60) % 2 ? 1 : -1, yaw: 0, pitch: 0, trigger: false };
    inputs.push(input);
    fight.step(input);
  }
  if (fight.over !== 'dead') throw new Error('Running to and fro was not hit within a minute. Give quickLoss another way to stand in the way.');
  return { inputs, real: inputs.length * STEP };
}

export function fullestStep(inputs) {
  const fight = createFight(FIRST_TRAIN, SEED);
  let best = { step: 0, weight: 0 };
  const born = [];
  inputs.forEach((input, step) => {
    for (const event of fight.step(input)) if (event.type === 'shot') born.push(event.time);
    const weight = born.reduce((sum, time) => sum + 2 ** (-(fight.time - time) / 1.1), 0);
    if (weight > best.weight) best = { step: step + 1, weight };
  });
  return best.step;
}
