import { Fn, If, exp, float, max, positionWorld, texture3D, uniform, vec3 } from 'three/tsl';
import { ORIGIN, SIZE } from './grid.js';

const DEPTH = 1.6;
// Because light scattered in the dust still reaches the ground under the thickest of it.
const LEAST = 0.18;

// Only for the struck materials, because on the sun's own colour every material paid 1 ms while nothing had gone off.
export function dustOnTheSun(map) {
  const on = uniform(0);
  const through = Fn(() => {
    const share = float(1).toVar();
    If(on.greaterThan(0), () => {
      const uvw = positionWorld.sub(vec3(...ORIGIN)).div(vec3(...SIZE)).toVar();
      const out = uvw.sub(0.5).abs().toVar();
      If(out.x.lessThan(0.5).and(out.z.lessThan(0.5)).and(uvw.y.lessThan(1)), () => {
        share.assign(max(exp(texture3D(map, uvw, 0).x.mul(-DEPTH)), LEAST));
      });
    });
    return share;
  });
  const shaded = Fn(([shadow]) => shadow.mul(through()));
  return {
    on,
    shade(material) {
      material.receivedShadowNode = shaded;
    },
  };
}
