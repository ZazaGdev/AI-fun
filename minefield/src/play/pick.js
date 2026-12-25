import { Quaternion, Vector3 } from 'three';
import { CELL, SOIL, SQUARES, centreOf } from '../field/layout.js';
import { PLATE_MIDDLE, PLATE_OUT, PLATE_UP, SIGN, restingSign } from '../things/sign-pose.js';
import { HEIGHT, LENGTH } from '../things/cloth.js';
import { ROD } from '../things/flag-pose.js';
import { BELL_BOX } from '../things/board-place.js';

// -2, because the squares are 0 and up and nothing found is -1.
export const RINGS = -2;

const HALF_CELL = CELL / 2;
export const PLATE = { wide: SIGN.wide, high: SIGN.high, deep: 0.024, up: SIGN.up };
const EYE = ROD.upper - ROD.sunk;
export const FLAG = { high: ROD.long - ROD.sunk, rod: -ROD.left, cloth: { dx: -ROD.left + 0.1, dz: 0.03, up: EYE - HEIGHT / 2 } };

function enters(origin, direction, low, high) {
  let near = 0;
  let far = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = (low[i] - origin[i]) / direction[i];
    const b = (high[i] - origin[i]) / direction[i];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}

// The plate's own box, turned and tilted as it stands, kept because the mouse asks for all of them in every picture.
const plates = new Map();

function plateOf(seed, square) {
  let box = plates.get(square);
  if (box?.seed !== seed) {
    const position = new Vector3();
    const quaternion = new Quaternion();
    restingSign(seed, square, position, quaternion);
    box = {
      seed,
      middle: PLATE_MIDDLE.clone().applyQuaternion(quaternion).add(position).toArray(),
      axes: [new Vector3(1, 0, 0), PLATE_UP.clone(), PLATE_OUT.clone()].map((axis) => axis.applyQuaternion(quaternion).toArray()),
    };
    plates.set(square, box);
  }
  return box;
}

const PLATE_HALF = [PLATE.wide / 2, PLATE.high / 2, PLATE.deep / 2];
const PLATE_LOW = PLATE_HALF.map((half) => -half);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function entersPlate(origin, direction, { middle, axes }) {
  const from = [origin[0] - middle[0], origin[1] - middle[1], origin[2] - middle[2]];
  return enters(axes.map((axis) => dot(from, axis)), axes.map((axis) => dot(direction, axis)), PLATE_LOW, PLATE_HALF);
}

// Whole cells and not the sods' own width, so that there is no dead line between two squares.
export function pick(origin, direction, board) {
  let best = -1;
  let nearest = Infinity;
  const take = (square, t) => {
    if (t < nearest) {
      nearest = t;
      best = square;
    }
  };
  const tryBox = (square, low, high) => take(square, enters(origin, direction, low, high));
  tryBox(RINGS, BELL_BOX.low, BELL_BOX.high);
  for (let square = 0; square < SQUARES; square++) {
    const [x, z] = centreOf(square);
    if (board.isOpen(square)) {
      tryBox(square, [x - HALF_CELL, SOIL - 0.1, z - HALF_CELL], [x + HALF_CELL, SOIL + 0.015, z + HALF_CELL]);
      if (board.numberAt(square) > 0) take(square, entersPlate(origin, direction, plateOf(board.seed, square)));
    } else {
      tryBox(square, [x - HALF_CELL, SOIL, z - HALF_CELL], [x + HALF_CELL, 0.02, z + HALF_CELL]);
      if (board.isFlagged(square)) {
        const rod = x + FLAG.rod;
        tryBox(square, [rod - 0.012, 0, z - 0.014], [rod + 0.012, FLAG.high + 0.015, z + 0.014]);
        // Roomy below and behind, because the cloth hangs in a lull and streams a little towards the viewer.
        tryBox(square, [rod, EYE - HEIGHT - 0.03, z - 0.025], [rod + LENGTH, EYE + 0.008, z + LENGTH * 0.45]);
      }
    }
  }
  return best;
}
