import { Color } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createMuzzle } from '../src/body/muzzle.js';
import { CHOMP, STEPS_PER_SECOND } from '../src/day/numbers.js';
import { createSchool } from '../src/fish/school.js';
import { createEyeDrops } from '../src/picture/drops.js';
import { TIMES, createChomp } from '../src/play/catch.js';
import { createClock } from '../src/play/clock.js';
import { poseAt } from '../src/play/pose.js';
import { aimOf, viewOf } from '../src/play/view.js';

const REACHED = 16.1;
const EMPTY = 8;
const DEG = 180 / Math.PI;

function play(at, seconds = 1.6) {
  const effects = [];
  const events = [];
  const chomp = createChomp({ onEffect: (effect) => effects.push(effect) });
  const look = { yaw: 0, pitch: 0 };
  const clock = createClock(1, {
    hazards: false,
    aim: (state, mouse) => aimOf(viewOf(poseAt(state), mouse)),
    onStep(found, state, day, mouse) {
      chomp.note(found, state, day, mouse);
      for (const event of found) events.push({ type: event.type, time: state.time });
    },
  });
  clock.runTo('fishing', at);
  events.length = 0;
  const frame = () => {
    const { state } = clock.day;
    const pose = poseAt(state);
    return { doing: state.doing, stones: pose.paws, ...chomp.frame(state, pose, look) };
  };
  const frames = [frame()];
  clock.press();
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
    clock.steps(1, look);
    frames.push(frame());
  }
  return { frames, events, effects };
}

const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const caught = play(REACHED);
const missed = play(EMPTY);
const LUNGE = Math.round(CHOMP.lunge * STEPS_PER_SECOND) + 2;

describe('the picture of a chomp', () => {
  it('builds everything it draws', () => {
    // A name used before its line only fails when it is run, and then the page does not start at all.
    expect(createSchool(new Color(1, 0.8, 0.5)).meshes.length).toBeGreaterThan(1);
    expect(createEyeDrops()).toBeTruthy();
    expect(createMuzzle().meshes.length).toBeGreaterThan(0);
  });

  it('is a catch with a fish in reach and a miss without', () => {
    expect(caught.events.map((e) => e.type)).toContain('caught');
    expect(missed.events.map((e) => e.type)).toContain('missed');
  });

  it.each([['catch', caught], ['miss', missed]])('has no jump after the lunge of a %s', (name, { frames }) => {
    for (let i = LUNGE; i < frames.length; i++) {
      const [a, b] = [frames[i - 1], frames[i]];
      const when = `${name}, ${((i - LUNGE) / STEPS_PER_SECOND).toFixed(3)} s after the lunge: see TIMES in catch.js`;
      expect(apart([a.view.x, a.view.y, a.view.z], [b.view.x, b.view.y, b.view.z]), `the head jumps, ${when}`).toBeLessThan(0.05);
      for (const key of ['yaw', 'pitch', 'roll']) expect(Math.abs(a.view[key] - b.view[key]) * DEG, `the head's ${key} jumps, ${when}`).toBeLessThan(3);
      a.paws.forEach((paw, k) => expect(apart(paw.wrist, b.paws[k].wrist), `paw ${k} jumps, ${when}`).toBeLessThan(0.05));
    }
  });

  it.each([['catch', caught], ['miss', missed]])('puts the paws back on their stones after a %s', (name, { frames }) => {
    const last = frames.at(-1);
    last.paws.forEach((paw, i) => expect(apart(paw.wrist, last.stones[i].wrist)).toBeLessThan(1e-6));
  });

  it('holds the fish between the paws until it goes to the mouth', () => {
    const held = caught.frames.filter((f) => f.held).slice(0, Math.floor(TIMES.toMouth * STEPS_PER_SECOND));
    expect(held.length).toBeGreaterThan(20);
    for (const { held: fish, paws } of held) {
      const [left, right] = paws.map((paw) => paw.wrist);
      const middle = left.map((v, i) => (v + right[i]) / 2);
      expect(apart(fish.position, middle), 'the fish has left the paws: see grip in catch-shapes.js').toBeLessThan(0.3);
    }
  });

  it('gives the same poses for the same inputs', () => {
    expect(JSON.stringify(play(REACHED).frames)).toBe(JSON.stringify(caught.frames));
  });
});

describe('the hit stop', () => {
  it('changes neither the time nor the result of the rules', () => {
    const run = (drive) => {
      const clock = createClock(1, { hazards: false, aim: (state, mouse) => aimOf(viewOf(poseAt(state), mouse)) });
      clock.runTo('fishing', REACHED);
      clock.paused = false;
      const until = clock.day.state.time + 1;
      clock.press();
      while (clock.day.state.time < until - 1e-6) drive(clock);
      const { time, caught: fish, belly, combo } = clock.day.state;
      return { time: Math.round(time * STEPS_PER_SECOND), fish, belly, combo };
    };
    const look = { yaw: 0, pitch: 0 };
    expect(run((clock) => clock.pass(1.0001 / STEPS_PER_SECOND, look))).toEqual(run((clock) => clock.steps(1, look)));
  });
});
