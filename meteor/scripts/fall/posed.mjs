import { boundsOf } from './hulls.mjs';
import { STILL, shapeOf, xyz, xyzw } from './overlap.mjs';

export const rotate = ([qx, qy, qz, qw], [x, y, z]) => {
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
};

const shapes = new WeakMap();
const shapesOf = (hulls) => {
  if (!shapes.has(hulls)) shapes.set(hulls, hulls.map((points) => ({ points, shape: shapeOf(points) })).filter((one) => one.shape));
  return shapes.get(hulls);
};

export function posed(hulls, at, q = [0, 0, 0, 1]) {
  const made = shapesOf(hulls);
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const { points } of made) {
    const own = boundsOf(points);
    for (let n = 0; n < 8; n++) {
      const corner = rotate(q, [n & 1 ? own.high[0] : own.low[0], n & 2 ? own.high[1] : own.low[1], n & 4 ? own.high[2] : own.low[2]]);
      for (let k = 0; k < 3; k++) {
        low[k] = Math.min(low[k], corner[k] + at[k]);
        high[k] = Math.max(high[k], corner[k] + at[k]);
      }
    }
  }
  return { shapes: made.map((one) => one.shape), hulls: made.map((one) => one.points), pos: xyz(at), rot: xyzw(q), at, q, low, high };
}

const WORLD = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
// Kept by item, which stays good because a posed thing is moved about but never turned.
const outlines = new WeakMap();
function outlineOf(item) {
  if (!outlines.has(item)) {
    const points = item.hulls.flatMap((own) => Array.from({ length: own.length / 3 }, (_, i) => rotate(item.q, [own[3 * i], own[3 * i + 1], own[3 * i + 2]])));
    outlines.set(item, { points, axes: WORLD.map((axis) => rotate(item.q, axis)) });
  }
  return outlines.get(item);
}

// Two convex things are no deeper in each other than they overlap along any line, and below nothing there is that gap
// at least between them. Asking the engine costs many times this, so a pair that the lines settle is not asked about.
export function overlapAtMost(one, two) {
  const a = outlineOf(one), b = outlineOf(two);
  let least = Infinity;
  for (const axes of [WORLD, a.axes, b.axes]) {
    for (const [x, y, z] of axes) {
      let low = Infinity, high = -Infinity, from = Infinity, to = -Infinity;
      for (const p of a.points) {
        const v = p[0] * x + p[1] * y + p[2] * z;
        if (v < low) low = v;
        if (v > high) high = v;
      }
      for (const p of b.points) {
        const v = p[0] * x + p[1] * y + p[2] * z;
        if (v < from) from = v;
        if (v > to) to = v;
      }
      const off = (two.at[0] - one.at[0]) * x + (two.at[1] - one.at[1]) * y + (two.at[2] - one.at[2]) * z;
      least = Math.min(least, high - from - off, to + off - low);
    }
  }
  return least;
}

export const standingPosed =(standing) => standing.map((points) => ({ ...posed([points], [0, 0, 0]), rot: STILL }));

export function overGround({ hulls, at, q }, ground) {
  let least = Infinity;
  for (const points of hulls) {
    for (let i = 0; i < points.length; i += 3) {
      const p = rotate(q, [points[i], points[i + 1], points[i + 2]]);
      least = Math.min(least, p[1] + at[1] - ground(p[0] + at[0], p[2] + at[2]));
    }
  }
  return least;
}
