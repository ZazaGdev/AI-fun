import { uniform } from 'three/tsl';
import { CHURCH_ID } from '../city/church.js';
import { GONE } from '../city/pieces.js';
import { HIT_AT } from '../event/script.js';
import { HIT, SQUARE } from '../ground/height.js';
import { frontAt } from './blast.js';

export const GONE_REACH = 34;

export function createStrike() {
  const since = uniform(-1);
  const front = uniform(0);
  const was = uniform(-1);
  return {
    since, front, was,
    // From the exact time and not by steps, so that pause, pace, restart and runTo backwards need nothing of their own.
    update(time) {
      // Of the picture drawn before, so that what the strike moves hands on true motion vectors.
      was.value = since.value;
      since.value = time < HIT_AT ? -1 : time - HIT_AT;
      front.value = frontAt(time - HIT_AT);
    },
  };
}

// Sorted once and walked by a mark, because some twenty thousand pieces fall and a picture may not look at each.
export function createFalls(pieces) {
  // Not the parts that are kept: the baked fall moves them, or without it they have to stay standing.
  const order = pieces.list.filter((p) => p.falls !== undefined && !p.kept).sort((a, b) => a.falls - b.falls);
  let down = 0;
  return {
    update(since) {
      while (down < order.length && order[down].falls <= since) pieces.setState(order[down++].id, GONE);
      while (down && order[down - 1].falls > since) {
        const { id, state } = order[--down];
        pieces.setState(id, state);
      }
    },
    reset() { down = 0; },
  };
}

// Houses stay, also their fronts that stand within reach, because they come apart by their own plan later.
export const struckPieces = (list) => list.filter(({ building, at: [x, , z] }) => building === CHURCH_ID
  || (building === -1 && (Math.hypot(x - HIT.x, z - HIT.z) < GONE_REACH || (x > SQUARE.x0 && x < SQUARE.x1 && z > SQUARE.z0 && z < SQUARE.z1)))).map((p) => p.id);
