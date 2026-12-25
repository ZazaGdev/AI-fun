import { describe, expect, it } from 'vitest';
import { BEGINNER, createBoard } from '../src/rules/board.js';
import { blastsOf } from '../src/blast/script.js';
import { CLODS, CRUMBS, STEELS, STRIDE, SUNK, TUFTED, createJob, groundFor, restOf } from '../src/blast/earth-path.js';
import { makeSlots } from '../src/field/heaps.js';

const SEED = 7;
const START = 4;

function lost() {
  const board = createBoard({ ...BEGINNER, seed: SEED });
  board.open(40);
  for (let square = 0; square < 81; square++) {
    const event = board.open(square).find((one) => one.type === 'lost');
    if (event) return { board, event };
  }
  throw new Error('seed 7 gives no lost game any more: choose another seed in tests/earth.test.js.');
}

const { board, event } = lost();
const blasts = blastsOf({ mines: event.mines, hit: event.at, seed: SEED, start: START });
const mined = new Set(blasts.map((blast) => blast.square));
const closed = (square) => !board.isOpen(square) && !mined.has(square);
const ground = groundFor({ closed, slots: makeSlots().slice(0, 30) });
const job = (blast) => createJob({ seed: SEED, blast, index: 0, ground });

const KINDS = { crumbs: CRUMBS, clods: CLODS, tufts: TUFTED, steel: STEELS };

describe('the earth a blast throws', () => {
  const whole = job(blasts[0]);
  whole.step(Infinity);

  it('comes to rest on its ground, not in the air and not under it', () => {
    let worst = 0;
    for (const [kind, count] of Object.entries(KINDS)) {
      for (let k = 0; k < count; k++) {
        const at = k * STRIDE;
        const size = whole[kind][at + 16];
        const rest = restOf(whole[kind], at);
        const under = ground(rest.x, rest.z, rest.after);
        const off = Math.abs(rest.y - under.y - size * SUNK);
        worst = Math.max(worst, off);
        expect(off, `${kind} ${k} at ${rest.x.toFixed(2)}, ${rest.z.toFixed(2)}`).toBeLessThan(0.006);
        expect(rest.after).toBeGreaterThan(START);
        expect(rest.after, `${kind} ${k} flies for too long`).toBeLessThan(blasts[0].at + 4);
      }
    }
    expect(worst).toBeGreaterThanOrEqual(0);
  });

  it('is thrown up high and falls down again, so that the fingers have a top', () => {
    let highest = 0;
    for (let k = 0; k < CRUMBS; k++) {
      const at = k * STRIDE;
      const drag = whole.crumbs[at + 7];
      const up = whole.crumbs[at + 5];
      highest = Math.max(highest, whole.crumbs[at + 1] + up / drag - (9.8 / drag ** 2) * Math.log1p((drag * up) / 9.8));
    }
    expect(highest).toBeGreaterThan(2);
    expect(highest).toBeLessThan(5);
  });

  it('is the same for the same seed', () => {
    const again = job(blasts[0]);
    again.step(Infinity);
    for (const kind of Object.keys(KINDS)) expect(again[kind]).toEqual(whole[kind]);
  });

  it('is the same worked out in parts as in one step', () => {
    const parts = job(blasts[0]);
    const counted = { crumbs: 0, clods: 0, tufts: 0, steel: 0 };
    while (parts.done < parts.total) {
      expect(parts.step(499)).toBeGreaterThan(0);
      const written = parts.written();
      for (const kind of Object.keys(counted)) {
        expect(written[kind]).toBeGreaterThanOrEqual(counted[kind]);
        counted[kind] = written[kind];
      }
    }
    expect(counted).toEqual(KINDS);
    for (const kind of Object.keys(KINDS)) expect(parts[kind]).toEqual(whole[kind]);
  });
});
