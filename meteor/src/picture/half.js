import { Fn, Loop, exp2, float, floor, fract, interleavedGradientNoise, min, mix, perspectiveDepthToViewZ, screenCoordinate, screenUV, vec2, vec4 } from 'three/tsl';

// Stepped on in time by the golden ratio, because moving the pattern across the picture instead leaves a fine weave that the smoothing cannot average out.
export const jitterOf = (seen) => fract(interleavedGradientNoise(screenCoordinate.xy).add(seen.tick.mul(0.618034)));

export const rayOf = (seen, uv) => seen.forward.add(seen.right.mul(uv.x.mul(2).sub(1))).add(seen.up.mul(float(1).sub(uv.y.mul(2)))).normalize();

export const awayAt = (seen, depth, uv, ray) => {
  const z = perspectiveDepthToViewZ(depth.sample(uv).r, seen.near, seen.far).negate();
  return z.greaterThan(seen.far.mul(0.93)).select(float(1e7), z.div(ray.dot(seen.forward.normalize())));
};

// Against the nearer of the two: against the farther one a stone before the sky would never count as far from it, and got
// a bright rim of sky.
export const alike = (a, b) => float(1).div(a.sub(b).abs().div(min(a, b).max(0.1)).mul(40).add(1));

// Weighted by how near each half size sample's depth is, so that no house gets a soft rim. A layer smoothed over time brings
// the depth it was smoothed for (kept, as a power of two), because the depth of now is jittered to the other side of an edge.
export const upsampled = (half, size, seen, depth, mine, kept) => Fn(() => {
  const at = screenUV.mul(size).sub(0.5).toVar();
  const corner = floor(at).toVar();
  const part = fract(at).toVar();
  const sum = vec4(0).toVar();
  const weights = float(0).toVar();
  Loop(4, ({ i }) => {
    const o = vec2(float(i.mod(2)), float(i.div(2)));
    const uv = corner.add(o).add(0.5).div(size).toVar();
    const bil = mix(part.x.oneMinus(), part.x, o.x).mul(mix(part.y.oneMinus(), part.y, o.y));
    const theirs = kept ? exp2(kept.sample(uv).r) : awayAt(seen, depth, uv, rayOf(seen, uv));
    const weight = bil.add(0.001).mul(alike(theirs, mine));
    sum.addAssign(half.sample(uv).mul(weight));
    weights.addAssign(weight);
  });
  return sum.div(weights);
})();
