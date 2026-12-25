import { describe, expect, it } from 'vitest';
import { PACES, createClock } from '../src/event/clock.js';
import { STEP } from '../src/event/script.js';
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
