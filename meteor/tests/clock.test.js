import { describe, expect, it } from 'vitest';
import { PACES, createClock } from '../src/event/clock.js';
import { HIT_AT, STEP, paceAt } from '../src/event/script.js';
import { randomFrom } from '../src/ground/noise.js';

const STEPS = Math.round(10 / STEP);

function play(pace) {
  const calls = [];
  const times = [];
  const clock = createClock({ onStep: (at, index) => calls.push([at, index]), onRestart() {} });
  clock.setPace(pace);
  const random = randomFrom(Math.round(pace * 1000));
  while (clock.steps < STEPS) {
    clock.tick(0.004 + random() * 0.05);
    times.push(clock.time);
  }
  return { calls: calls.slice(0, STEPS), times };
}

describe('the clock', () => {
  const full = play(PACES[0]);

  it('gives the same steps at every pace, however uneven the pictures come', () => {
    expect(full.calls.length).toBe(STEPS);
    for (const pace of PACES.slice(1)) expect(play(pace).calls).toEqual(full.calls);
  });

  it('never runs backwards, and in slow motion moves on in every picture', () => {
    for (const pace of PACES) {
      const { times } = play(pace);
      const back = times.findIndex((t, i) => i && t < times[i - 1] - 1e-9);
      expect(back, `pace ${pace}: time ran backwards at picture ${back}`).toBe(-1);
    }
    const slow = play(PACES[2]).times;
    const stood = slow.findIndex((t, i) => i && !(t > slow[i - 1]));
    expect(stood, `time stood still at picture ${stood}`).toBe(-1);
  });

  it('slows the last second before the hit by itself, on top of the chosen pace, without a jump', () => {
    const lasted = (pace) => {
      const clock = createClock({ onStep() {}, onRestart() {} });
      clock.setPace(pace);
      const at = {};
      for (let picture = 0; clock.time < HIT_AT + 2; picture++) {
        clock.tick(1 / 120);
        for (const mark of [HIT_AT - 3, HIT_AT - 2, HIT_AT - 1, HIT_AT, HIT_AT + 0.35, HIT_AT + 1, HIT_AT + 2]) if (clock.time >= mark) at[+(mark - HIT_AT).toFixed(2)] ??= picture / 120;
      }
      return { before: at[-2] - at[-3], last: at[0] - at[-1], crossing: at[0.35] - at[0], after: at[2] - at[1] };
    };
    const full = lasted(1);
    expect(full.before).toBeCloseTo(1, 1);
    expect(full.last, 'the last second must play slowly: see paceAt in src/event/script.js').toBeGreaterThan(3.5);
    expect(full.after).toBeCloseTo(1, 1);
    expect(full.crossing, 'the front must take 2 to 3 s to cross the ruins for the viewer').toBeGreaterThan(2);
    expect(full.crossing).toBeLessThan(3);
    expect(paceAt(HIT_AT + 1.2), 'the clock must be back at the chosen pace 1.2 s after the hit').toBeCloseTo(1, 6);
    const slow = lasted(PACES[1]);
    expect(slow.last / full.last, 'the slow last second comes on top of the pace the viewer chose').toBeCloseTo(4, 0);
    for (let time = 0; time < HIT_AT + 3; time += STEP) expect(Math.abs(paceAt(time + STEP) / paceAt(time) - 1), `at ${time.toFixed(2)} s`).toBeLessThan(0.15);
  });

  it('stands while paused and starts from zero again after a restart', () => {
    let restarts = 0;
    const clock = createClock({ onStep() {}, onRestart: () => restarts++ });
    for (let i = 0; i < 60; i++) clock.tick(1 / 60);
    clock.pause();
    const [time, steps] = [clock.time, clock.steps];
    for (let i = 0; i < 60; i++) clock.tick(1 / 60);
    expect([clock.time, clock.steps]).toEqual([time, steps]);
    expect(time).toBeGreaterThan(0.9);
    clock.restart();
    expect([clock.time, clock.steps, restarts]).toEqual([0, 0, 1]);
  });
});
