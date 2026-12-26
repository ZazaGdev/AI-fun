// A point on an edge holds the colours of two things at once. Dust laid over their mix by one distance lets the sky behind
// a stone through the thin dust before the stone, as a bright rim, so the two are told apart, dusted and mixed again.
import { clamp, dot, float, mix, smoothstep, sqrt, vec3 } from 'three/tsl';

// The first four are the ones that touch it. Two points wide, because the smoothed picture lies that far from the depth of now.
export const ROUND = [[-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [0, -2], [0, 2], [-1, -1], [1, -1], [-1, 1], [1, 1]];
// Below this the depths belong to one slope and not to two things.
export const TWO_THINGS = 1.3;

// `rawBy` asks the picture before its smoothing over time, where each point holds one thing only, the one its depth is of.
// In the smoothed one a stone one point wide is mostly sky, and would shine through the dust as a white dot.
export function edgeOf({ base, mine, round, near, far, rawBy }) {
  const points = [[0, 0], ...ROUND].map(([x, y], i) => ({ away: i ? round[i - 1] : mine, color: rawBy(x, y).toVar(), by: Math.exp(-0.5 * (x * x + y * y)) }));
  const split = sqrt(near.mul(far)).toVar();
  const sums = [vec3(0).toVar(), vec3(0).toVar()];
  const many = [float(0).toVar(), float(0).toVar()];
  for (const { away, color, by } of points) {
    const isNear = away.lessThan(split).select(float(1), float(0)).toVar();
    [isNear, isNear.oneMinus()].forEach((own, k) => {
      const weight = own.mul(by).toVar();
      sums[k].addAssign(color.mul(weight));
      many[k].addAssign(weight);
    });
  }
  const [front, back] = sums.map((sum, k) => sum.div(many[k].max(1e-4)).toVar());
  const between = front.sub(back).toVar();
  const apart = dot(between, between).toVar();
  const told = clamp(dot(base.sub(back), between).div(apart.max(1e-6)), 0, 1);
  // Two things of one colour cannot be told apart by it, only by how much of the nearer is about. Not by the depth of the
  // point alone, which jumps from one to the other with the jitter.
  const about = points.slice(0, 5).reduce((sum, { away }, i) => sum.add(away.lessThan(split).select(float(i ? 1 / 6 : 1 / 3), float(0))), float(0));
  const sure = smoothstep(0.002, 0.03, apart.div(dot(front, front).add(dot(back, back)).max(1e-6)));
  const share = mix(about, told, sure).toVar();
  return { front, back, share };
}
