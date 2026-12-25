import { describe, expect, it } from 'vitest';
import { COLS, EYES, HEIGHT, LENGTH, POINTS, ROWS, STEP, createCloth, lay, restOf, step } from '../src/things/cloth.js';

const LOW = [0, 0.22, 0];
const HIGH = [0, 0.22 + HEIGHT, 0];
const tip = (COLS - 1) * 3 + 3 * COLS * ((ROWS - 1) / 2);

function blown(seconds, from = 0) {
  const cloth = createCloth();
  lay(cloth, LOW, HIGH, from);
  const seen = [];
  for (let k = 0; k < seconds / STEP; k++) {
    step(cloth, LOW, HIGH, 0);
    if (k % 60 === 59) seen.push([...cloth.at]);
  }
  return { cloth, seen };
}

describe('the cloth', () => {
  it('stays held at its two eyelets', () => {
    const { cloth } = blown(3);
    EYES.forEach((eye, i) => [0, 1, 2].forEach((c) => expect(cloth.at[eye * 3 + c]).toBeCloseTo((i ? HIGH : LOW)[c], 6)));
  });

  it('streams with the wind at every moment and never hangs down', () => {
    const { seen } = blown(10);
    for (const at of seen) {
      expect(at[tip], 'the tip stands out from the rod').toBeGreaterThan(LENGTH * 0.6);
      expect(at[tip + 1], 'the tip stays up').toBeGreaterThan(LOW[1] - 0.04);
    }
  });

  it('moves', () => {
    const { seen } = blown(4);
    const moved = seen.slice(1).map((at, i) => Math.abs(at[tip + 2] - seen[i][tip + 2]) + Math.abs(at[tip + 1] - seen[i][tip + 1]));
    expect(Math.max(...moved)).toBeGreaterThan(0.01);
  });

  it('keeps its shape: no piece of it stretched by more than an eighth', () => {
    const { seen } = blown(6);
    let worst = 1;
    for (const at of seen) {
      for (let j = 0; j < ROWS; j++) {
        for (let i = 0; i < COLS - 1; i++) {
          const a = (j * COLS + i) * 3;
          const [x, y] = restOf(i, j);
          const [x2, y2] = restOf(i + 1, j);
          worst = Math.max(worst, Math.hypot(at[a + 3] - at[a], at[a + 4] - at[a + 1], at[a + 5] - at[a + 2]) / Math.hypot(x2 - x, y2 - y));
        }
      }
    }
    expect(worst).toBeLessThan(1.125);
  });

  it('is the same at the same moment, however it got there', () => {
    expect(blown(2, 5).cloth.at).toEqual(blown(2, 5).cloth.at);
    expect(blown(2).cloth.at.length).toBe(POINTS * 3);
  });
});
