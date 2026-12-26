import { afterEach, describe, expect, it, vi } from 'vitest';
import { createScale, pictureTime } from '../src/picture/scale.js';

const FAST = 1000 / 144;

// The times reach the scale by the same way as in the loop of src/main.js.
function play(scale, seconds, screenMs, cardMs) {
  let last = null;
  for (let time = 0; time < seconds * 1000;) {
    scale.note(pictureTime(last, time).real);
    last = time;
    time += Math.max(screenMs, cardMs(scale.value ** 2));
  }
}
const fresh = (changed = () => {}) => createScale(null, null, { setScale: changed });

describe('size of the picture', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stays as it was while the frame is folded away, and follows it when it is shown again', () => {
    const sizes = [];
    const fit = createScale({ setPixelRatio() {}, setSize: (width, height) => sizes.push([width, height]) }, { updateProjectionMatrix() {} }, null).fit;
    vi.stubGlobal('devicePixelRatio', 1);
    for (const [width, height] of [[900, 500], [0, 0], [900, 0], [640, 360]]) {
      vi.stubGlobal('innerWidth', width);
      vi.stubGlobal('innerHeight', height);
      fit();
    }
    expect(sizes).toEqual([[900, 500], [640, 360]]);
  });
});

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

  it('still helps on a 50 Hz screen when the card is too slow for it', () => {
    const scale = fresh();
    play(scale, 30, 20, () => 8);
    play(scale, 60, 20, (share) => 3 + 35 * share);
    expect(scale.value).toBeLessThan(1);
  });

  it('gives the slowest cards the smallest step', () => {
    for (const ms of [130, 150, 230, 400]) {
      const scale = fresh();
      play(scale, 300, 1000 / 60, (share) => ms * share);
      expect(scale.value, `${ms} ms a picture at full size`).toBe(0.6);
    }
  });

  it('overlooks a hidden tab and a wait of a second or more', () => {
    const scale = fresh();
    for (let k = 0; k < 500; k++) scale.note(pictureTime(null, k * 60000).real);
    for (let k = 0; k < 500; k++) scale.note(1000);
    expect(scale.value).toBe(1);
  });

  it('cuts the time of a picture for the clock of the game only', () => {
    expect(pictureTime(1000, 1230)).toEqual({ real: 230, seconds: 0.1 });
    expect(pictureTime(null, 1230)).toEqual({ real: 0, seconds: 0 });
  });

  it('gets sharp again after a slow spell', () => {
    for (const slow of [8, 6]) {
      const scale = fresh();
      play(scale, slow, FAST, (share) => 40 * share);
      expect(scale.value).toBeLessThan(1);
      play(scale, 60, FAST, () => 6);
      expect(scale.value, `after ${slow} s of 40 ms`).toBe(1);
    }
  });

  it('gets sharp again on a 60 Hz screen, after every lost game anew', () => {
    const scale = fresh();
    for (let game = 0; game < 4; game++) {
      play(scale, 8, 1000 / 60, (share) => 40 * share);
      expect(scale.value, `blasts of game ${game}`).toBeLessThan(1);
      play(scale, 160, 1000 / 60, () => 8);
      expect(scale.value, `after game ${game}`).toBe(1);
    }
  });

  it('tries a sharper picture at most twice in ten minutes on a card between two steps', () => {
    for (const screen of [FAST, 1000 / 60]) {
      let changes = 0;
      const scale = fresh(() => changes++);
      play(scale, 600, screen, (share) => 21 * share);
      expect(scale.value).toBeLessThan(1);
      expect(changes).toBeLessThanOrEqual(5);
    }
  });

  it('waits far longer each time it had to come down again', () => {
    const ups = [];
    let time = 0;
    let shown = 1;
    const scale = fresh((value) => {
      if (value > shown) ups.push(time);
      shown = value;
    });
    // Too slow at full size and far quicker one step down, which the pixels alone could not do.
    play(scale, 600, FAST, (share) => {
      const ms = share > 0.9 ? 20 : 10;
      time += ms;
      return ms;
    });
    expect(ups.length).toBeGreaterThan(2);
    expect(ups.length).toBeLessThanOrEqual(5);
    for (let k = 2; k < ups.length; k++) expect((ups[k] - ups[k - 1]) / (ups[k - 1] - ups[k - 2])).toBeGreaterThan(1.7);
  });
});
