import { describe, expect, it } from 'vitest';
import { createScaler, SCALES } from '../src/picture/scaler.js';

const FAST = 1 / 144;

// The jitter of a real screen, so that no case rests on two times being exactly alike.
function play(scaler, seconds, screen, card) {
  for (let time = 0, i = 0; time < seconds; i++) {
    const took = Math.max(screen, card(scaler.scale ** 2)) + (i % 2 ? 0.0002 : -0.0002);
    scaler.took(took);
    time += took;
  }
  return scaler.scale;
}

describe('a slow card', () => {
  it('is not what a slow screen is: the picture stays full when the screen sets the pace', () => {
    for (const rate of [144, 60, 50, 48, 30]) expect(play(createScaler(), 60, 1 / rate, () => 0.005), `${rate} Hz`).toBe(1);
  });

  it('gets a smaller picture, just as small as it needs', () => {
    const scale = play(createScaler(), 60, 1 / 60, (share) => 0.004 + 0.02 * share);
    expect(scale).toBeLessThan(1);
    expect(scale).toBeGreaterThan(0.6);
    expect(0.004 + 0.02 * scale ** 2).toBeLessThan(0.0181);
    expect(play(createScaler(), 60, 1 / 50, (share) => 0.003 + 0.035 * share)).toBeLessThan(1);
  });

  it('is helped within a minute also at three pictures a second, and a hidden tab or a wait of a second changes nothing', () => {
    expect(play(createScaler(), 60, 1 / 60, (share) => 0.33 * share)).toBe(SCALES.at(-1));
    const scaler = createScaler();
    for (let i = 0; i < 1000; i++) scaler.took(i % 100 ? 1 / 60 : 30);
    for (let i = 0; i < 500; i++) scaler.took(1);
    expect(scaler.scale).toBe(1);
  });
});

describe('the sharpness after a slow spell', () => {
  const mend = 'the way back up is CALM, PROVEN and raised in src/picture/scaler.js';

  it('comes back within a minute', () => {
    for (const [slow, full] of [[6, 0.04], [8, 0.04], [10, 0.064]]) {
      const scaler = createScaler();
      expect(play(scaler, slow, FAST, (share) => full * share)).toBeLessThan(1);
      expect(play(scaler, 60, FAST, () => 0.006), `after ${slow} s of ${full * 1000} ms: ${mend}`).toBe(1);
    }
  });

  it('comes back on a 60 Hz screen, after every lost game anew', () => {
    const scaler = createScaler();
    for (let game = 0; game < 4; game++) {
      expect(play(scaler, 8, 1 / 60, (share) => 0.04 * share), `the spell of game ${game}`).toBeLessThan(1);
      expect(play(scaler, 160, 1 / 60, () => 0.008), `after game ${game}: ${mend}`).toBe(1);
    }
  });

  function counted(scaler) {
    const changes = [];
    let time = 0;
    return {
      changes,
      get scale() { return scaler.scale; },
      took(seconds) {
        time += seconds;
        const before = scaler.scale;
        if (scaler.took(seconds)) changes.push({ time, up: scaler.scale > before });
      },
    };
  }

  it('is tried at most twice in ten minutes on a card between two steps', () => {
    for (const screen of [FAST, 1 / 60]) {
      const scaler = counted(createScaler());
      expect(play(scaler, 600, screen, (share) => 0.021 * share)).toBeLessThan(1);
      expect(scaler.changes.filter((change) => change.up).length).toBeGreaterThan(0);
      expect(scaler.changes.length).toBeLessThanOrEqual(5);
    }
  });

  it('is waited for far longer each time it had to come down again', () => {
    const scaler = counted(createScaler());
    // Too slow at full size and far quicker one step down, which the pixels alone could not do.
    play(scaler, 600, FAST, (share) => (share > 0.9 ? 0.02 : 0.01));
    const ups = scaler.changes.filter((change) => change.up).map((change) => change.time);
    expect(ups.length).toBeGreaterThan(2);
    expect(ups.length).toBeLessThanOrEqual(5);
    for (let k = 2; k < ups.length; k++) expect((ups[k] - ups[k - 1]) / (ups[k - 1] - ups[k - 2])).toBeGreaterThan(1.7);
  });
});
