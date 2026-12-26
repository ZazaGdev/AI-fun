import { Color } from 'three/webgpu';
import { Fn, If, exp, float, max, positionWorld, texture3D, uniform, vec3 } from 'three/tsl';
import { ORIGIN, SIZE } from './grid.js';

const DEPTH = 0.75;
// Because light scattered in the dust still reaches the ground under the thickest of it.
const LEAST = 0.3;

// On the sun's own colour and not in any material, so that everything lit takes it and nothing is built anew at a blast.
export function dustOnTheSun(light, map) {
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
  // Its strength too, because three leaves that out of a light that brings its own colour.
  light.colorNode = uniform(new Color().copy(light.color).multiplyScalar(light.intensity)).mul(through());
  return on;
}
