import { describe, expect, it } from 'vitest';
import { BEGINNER, createBoard } from '../src/rules/board.js';
import { blastsOf } from '../src/blast/script.js';
import { CLODS, CRUMBS, NEAREST, STEELS, STRIDE, SUNK, TUFTED, createJob, groundFor, nearestOf, restOf } from '../src/blast/earth-path.js';
import { clodShape } from '../src/blast/earth-shapes.js';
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

  it('keeps its lumps and steel away from the eye', () => {
    const eye = { x: blasts[0].x + 0.4, y: 1.4, z: blasts[0].z + 1.7 };
    const kept = createJob({ seed: SEED, blast: blasts[0], index: 0, ground, eye });
    kept.step(Infinity);
    let near = 0;
    let dropped = 0;
    for (const kind of ['clods', 'steel']) {
      for (let k = 0; k < KINDS[kind]; k++) {
        if (nearestOf(whole[kind], k * STRIDE, eye) < NEAREST) near++;
        if (!kept[kind][k * STRIDE + 16]) dropped++;
        else expect(nearestOf(kept[kind], k * STRIDE, eye), `${kind} ${k}: bend it further in writeClear`).toBeGreaterThanOrEqual(NEAREST);
      }
    }
    expect(near, 'no path comes near this eye any more, so choose a nearer one').toBeGreaterThan(0);
    expect(dropped).toBeLessThan(near / 2 + 1);
  });

  it('has lumps with no side thinner than half the longest and no spikes', () => {
    const at = clodShape().getAttribute('position');
    const widths = [];
    for (let a = 0; a < 3.14; a += 0.2) {
      for (let b = -1.5; b < 1.6; b += 0.2) {
        const way = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
        let low = 0;
        let high = 0;
        for (let i = 0; i < at.count; i++) {
          const along = at.getX(i) * way[0] + at.getY(i) * way[1] + at.getZ(i) * way[2];
          low = Math.min(low, along);
          high = Math.max(high, along);
        }
        widths.push(high - low);
      }
    }
    expect(Math.min(...widths) / Math.max(...widths), 'soften the break faces in clodShape').toBeGreaterThan(0.65);
    const radii = Array.from({ length: at.count }, (_, i) => Math.hypot(at.getX(i), at.getY(i), at.getZ(i))).sort((a, b) => a - b);
    expect(radii.at(-1) / radii[radii.length >> 1], 'lower the noise in clodShape').toBeLessThan(1.4);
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
