import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { CELL, SOIL, SQUARES, centreOf } from '../src/field/layout.js';
import { createView } from '../src/picture/camera.js';
import { FLAG, PLATE, RINGS, pick } from '../src/play/pick.js';
import { BEGINNER, createBoard } from '../src/rules/board.js';
import { BELL } from '../src/things/board-place.js';

const { camera } = createView(1920, 1080);
const EVERY = Array.from({ length: SQUARES }, (_, i) => i);

// The ray from the eye to a point, which is the ray of a mouse standing on it.
function at(x, y, z, board) {
  const towards = new Vector3(x, y, z).sub(camera.position).normalize();
  return pick(camera.position.toArray(), towards.toArray(), board);
}

const fresh = () => createBoard({ ...BEGINNER, seed: 7 });
const around = (reach) => [[0, 0], [-reach, -reach], [reach, -reach], [-reach, reach], [reach, reach]];

describe('mouse to square', () => {
  it('hits every closed square at its middle and near its corners', () => {
    const board = fresh();
    for (const square of EVERY) {
      const [x, z] = centreOf(square);
      for (const [dx, dz] of around(0.24)) expect(at(x + dx, 0, z + dz, board), `square ${square} at ${dx}, ${dz}`).toBe(square);
    }
  });

  it('has no dead line between two squares: the nearer middle counts', () => {
    const board = fresh();
    for (const square of [30, 40, 50]) {
      const [x, z] = centreOf(square);
      expect(at(x + CELL / 2 - 0.004, 0.02, z, board)).toBe(square);
      expect(at(x + CELL / 2 + 0.004, 0.02, z, board)).toBe(square + 1);
    }
  });

  it('gives a plate to its own square, and hits open ground beside it', () => {
    const board = fresh();
    board.open(40);
    const open = EVERY.filter((i) => board.isOpen(i));
    expect(open.length).toBeGreaterThan(1);
    for (const square of open) {
      const [x, z] = centreOf(square);
      for (const [dx, dz] of around(0.15)) expect(at(x + dx, SOIL + 0.004, z + dz, board), `square ${square}`).toBe(square);
      if (board.numberAt(square) > 0) expect(at(x, SOIL + PLATE.up, z + 0.012, board), `plate of ${square}`).toBe(square);
    }
  });

  it('finds the bell before the ground behind it, and nothing beside it', () => {
    const board = fresh();
    const [x, y, z] = BELL.pivot;
    expect(at(x, y - 0.12, z, board)).toBe(RINGS);
    expect(at(x + 0.3, y - 0.12, z, board)).toBe(-1);
  });

  it('gives a flag\'s cloth and rod to its own square, also with flags all round', () => {
    const board = fresh();
    for (const square of EVERY) board.flag(square);
    for (const square of EVERY) {
      const [x, z] = centreOf(square);
      expect(at(x + FLAG.cloth.dx, FLAG.cloth.up, z + FLAG.cloth.dz, board), `cloth of ${square}`).toBe(square);
      expect(at(x + FLAG.rod, FLAG.high / 2, z, board), `rod of ${square}`).toBe(square);
    }
  });
});
