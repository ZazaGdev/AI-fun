import { describe, expect, it } from 'vitest';
import { createScale } from '../src/picture/scale.js';

const STEPS = [1, 0.85, 0.72, 0.6];
const SLOW = [22, 26, 30, 34, 40, 50, 60, 80, 100, 150, 230, 400];
const fresh = (changed = () => {}) => createScale(null, null, { setScale: changed });

function settle(screenMs, whole) {
  let time = 0;
  let last = 0;
  let lowest = 1;
  const scale = fresh((value) => {
    last = time / 1000;
    lowest = Math.min(lowest, value);
  });
  while (time < 12000) {
    const ms = Math.max(screenMs, whole * scale.value ** 2);
    time += ms;
    scale.note(ms);
  }
  return { last, lowest, value: scale.value };
}

describe('the first seconds', () => {
  it('reach the right step in under 4 s and never go below it on the way', () => {
    for (const rate of [60, 144]) {
      for (const whole of SLOW) {
        const right = STEPS.find((one) => whole * one ** 2 <= 18) ?? 0.6;
        const { last, lowest, value } = settle(1000 / rate, whole);
        const card = `${whole} ms a picture at full size, ${rate} Hz`;
        expect(value, card).toBe(right);
        expect(lowest, card).toBe(right);
        expect(last, card).toBeLessThan(4);
      }
    }
  });

  it('keep a good card at full size through one hitch, whenever it comes and however long it is', () => {
    for (const hitch of [60, 250, 600, 990, 3000]) {
      for (let at = 0; at < 60; at++) {
        const changes = [];
        const scale = fresh((value) => changes.push(value));
        for (let k = 0; k < 600; k++) scale.note(k === at ? hitch : 1000 / 60);
        expect(changes, `${hitch} ms at picture ${at}`).toEqual([]);
      }
    }
  });

  it('are sharp again within 4 s when a good card was slow only while the page loaded', () => {
    for (const [ms, count] of [[240, 6], [150, 9], [80, 20]]) {
      const scale = fresh();
      for (let k = 0; k < count; k++) scale.note(ms);
      for (let time = ms * count; time < 4000; time += 1000 / 60) scale.note(1000 / 60);
      expect(scale.value, `${count} pictures of ${ms} ms`).toBe(1);
    }
  });

  it('still help a slow card that hitches right after its first step', () => {
    const scale = fresh();
    let since = 0;
    for (let time = 0; time < 12000;) {
      const ms = scale.value < 1 && since++ < 5 ? 200 : 40 * scale.value ** 2;
      scale.note(ms);
      time += ms;
    }
    expect(scale.value).toBe(0.6);
  });
});
