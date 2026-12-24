import { describe, expect, it } from 'vitest';
import { createScale } from '../src/picture/scale.js';

function play(scale, seconds, screenMs, cardMs) {
  for (let time = 0; time < seconds * 1000;) {
    const ms = Math.max(screenMs, cardMs(scale.value ** 2));
    scale.note(ms);
    time += ms;
  }
}
const fresh = () => createScale(null, null, { setScale() {} });

describe('sharpness of the picture', () => {
  it('stays full when the screen sets the pace and not the card', () => {
    for (const rate of [144, 60, 50, 48, 30]) {
      const scale = fresh();
      play(scale, 60, 1000 / rate, () => 6);
      expect(scale.value, `${rate} Hz`).toBe(1);
    }
  });

  it('goes down while the card is too slow, and stays there', () => {
    const scale = fresh();
    play(scale, 60, 1000 / 60, (share) => 4 + 20 * share);
    expect(scale.value).toBeLessThan(1);
    expect(4 + 20 * scale.value ** 2).toBeLessThan(18.1);
  });

  it('still helps on a 50 Hz screen when the flood is too much for the card', () => {
    const scale = fresh();
    play(scale, 30, 20, () => 8);
    play(scale, 60, 20, (share) => 3 + 35 * share);
    expect(scale.value).toBeLessThan(1);
  });

  it('helps a very slow card and overlooks a hidden tab', () => {
    const scale = fresh();
    for (let k = 0; k < 500; k++) scale.note(250);
    expect(scale.value).toBe(1);
    play(scale, 120, 16, (share) => 235 * share);
    expect(scale.value).toBe(0.6);
  });
});
