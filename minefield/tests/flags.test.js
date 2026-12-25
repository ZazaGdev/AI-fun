import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { centreOf } from '../src/field/layout.js';
import { EVERY, truthOf } from '../scripts/checks/shared.mjs';
import { createStage } from '../src/play/stage.js';
import { makeSlots } from '../src/field/heaps.js';
import { COLS, ROWS, STEP, createCloth, lay, step } from '../src/things/cloth.js';
import { FINE_COLS, FINE_POINTS, FINE_ROWS, framesOf, refine } from '../src/things/cloth-mesh.js';
import { PULL, ROD, SET, TIP_OVER, WON_APART, eyeletsOf, flagAt } from '../src/things/flag-pose.js';

const TOP = 0;
const SQUARE = 40;

function seen(entry, time) {
  const position = new Vector3();
  const quaternion = new Quaternion();
  const size = flagAt(7, SQUARE, entry, time, TOP, position, quaternion);
  const tip = new Vector3(0, ROD.long, 0).multiplyScalar(size).applyQuaternion(quaternion).add(position);
  return { size, foot: position, tip };
}

describe('a flag\'s rod', () => {
  const [x] = centreOf(SQUARE);

  it('stands 3 cm in the turf, left of the middle, once it has settled', () => {
    const { size, foot, tip } = seen({ from: 1 }, 3);
    expect(size).toBe(1);
    expect(foot.y).toBeCloseTo(-ROD.sunk, 2);
    expect(foot.x).toBeCloseTo(x - ROD.left, 1);
    expect(tip.y).toBeGreaterThan(ROD.long - ROD.sunk - 0.01);
  });

  it('is not there before its time, and comes in from above', () => {
    expect(seen({ from: 1 }, 0.99).size).toBe(0);
    expect(seen({ from: 1 }, 1).foot.y).toBeCloseTo(SET.from - ROD.sunk, 3);
    expect(seen({ from: 1 }, 1 + SET.falls / 2).foot.y).toBeGreaterThan(0.2);
  });

  it('is pulled up and gets small, then is gone', () => {
    const entry = { from: 0, gone: 2 };
    const half = seen(entry, 2 + PULL.time / 2);
    expect(half.foot.y).toBeGreaterThan(0.1);
    expect(half.size).toBeLessThan(1);
    expect(seen(entry, 2 + PULL.time * 0.99).size).toBeLessThan(0.1);
    expect(seen(entry, 2 + PULL.time).size).toBe(0);
  });

  it('knocked over, lies towards +x on its sod', () => {
    const { foot, tip } = seen({ from: 0, falls: 2 }, 2 + TIP_OVER.time + 0.5);
    expect(tip.x - foot.x).toBeGreaterThan(0.35);
    expect(tip.y).toBeGreaterThan(0);
    expect(tip.y).toBeLessThan(0.07);
  });

  it('keeps its cloth above the turf when it lies', () => {
    const entry = { from: 0, falls: 0.5 };
    const position = new Vector3();
    const quaternion = new Quaternion();
    const cloth = createCloth();
    const low = [0, 0, 0];
    const high = [0, 0, 0];
    flagAt(7, SQUARE, entry, 0.4, TOP, position, quaternion);
    eyeletsOf(position, quaternion, low, high);
    lay(cloth, low, high, 0.4);
    while (cloth.time < 2) {
      flagAt(7, SQUARE, entry, cloth.time + STEP, TOP, position, quaternion);
      eyeletsOf(position, quaternion, low, high);
      step(cloth, low, high, 0.022, 0, 0.75);
    }
    for (let k = 1; k < cloth.at.length; k += 3) expect(cloth.at[k]).toBeGreaterThan(0.02);
  });
});

describe('the drawn cloth', () => {
  it('goes through every worked point and lies smoothly between them', () => {
    const coarse = new Float64Array(COLS * ROWS * 3);
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) coarse.set([i, j, 0], (j * COLS + i) * 3);
    const fine = refine(coarse, new Float32Array(FINE_POINTS * 3));
    for (let j = 0; j < FINE_ROWS; j++) {
      for (let i = 0; i < FINE_COLS; i++) {
        const at = (j * FINE_COLS + i) * 3;
        expect(fine[at]).toBeCloseTo(i / 2, 5);
        expect(fine[at + 1]).toBeCloseTo(j / 2, 5);
      }
    }
    const normals = new Float32Array(FINE_POINTS * 3);
    framesOf(fine, normals, new Float32Array(FINE_POINTS * 3));
    for (let k = 2; k < normals.length; k += 3) expect(normals[k]).toBeCloseTo(1, 5);
  });
});

describe('the flags of a game', () => {
  const make = () => createStage({ slots: makeSlots(), seed: 7 });

  it('are set, pulled out and cleared with the field', () => {
    const stage = make();
    stage.pass(1);
    stage.flag(3);
    expect(stage.flags.get(3).from).toBe(1);
    stage.pass(1);
    stage.flag(3);
    expect(stage.flags.get(3).gone).toBe(2);
    stage.flag(3);
    expect(stage.flags.get(3)).toEqual({ from: 2 });
    stage.restart(8);
    expect(stage.flags.size).toBe(0);
  });

  const { mines } = truthOf(7);
  const safe = EVERY.filter((square) => !mines.includes(square));

  it('come one after another when the game is won', () => {
    const stage = make();
    for (const square of [SQUARE, ...safe]) stage.open(square);
    expect(stage.board.state).toBe('won');
    const froms = [...stage.flags.values()].map((entry) => entry.from);
    expect(froms).toHaveLength(mines.length);
    froms.forEach((from, k) => expect(from).toBeCloseTo(k * WON_APART));
  });

  it('that are wrong fall over when the game is lost, and the right ones stay', () => {
    const stage = make();
    stage.open(SQUARE);
    const wrong = safe.find((square) => !stage.board.isOpen(square));
    stage.flag(wrong);
    stage.flag(mines[0]);
    stage.pass(1);
    stage.open(mines[1]);
    expect(stage.board.state).toBe('lost');
    expect(stage.flags.get(wrong).falls).toBe(1);
    expect(stage.flags.get(mines[0]).falls).toBeUndefined();
  });
});
