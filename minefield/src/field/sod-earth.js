import { float, fwidth, mx_noise_float, positionWorld, smoothstep, vec3 } from 'three/tsl';

const STEP = 0.0016;

function shape(at) {
  const broad = mx_noise_float(at.mul(27));
  const middle = mx_noise_float(at.mul(85).add(7.1));
  const crumbs = smoothstep(0.04, 0.55, middle);
  const pits = smoothstep(0.1, 0.6, broad.mul(0.35).sub(middle));
  return { height: broad.mul(0.0036).add(crumbs.mul(0.0028)).sub(pits.mul(0.0024)), broad, crumbs, pits };
}

// In the shader, because the sod's mesh is far too coarse for pits and crumbs, and in the sod's own space, so that they ride
// with it in flight. The slope is taken from the noise itself: taken over the picture's points it comes out in blocks.
export function tornEarth(p, which) {
  const at = p.add(vec3(which.mul(0.37), 0, which.mul(0.71)));
  const near = smoothstep(0.0042, 0.0015, fwidth(positionWorld).length());
  const here = shape(at);
  const slope = vec3(
    shape(at.add(vec3(STEP, 0, 0))).height.sub(here.height),
    shape(at.add(vec3(0, STEP, 0))).height.sub(here.height),
    shape(at.add(vec3(0, 0, STEP))).height.sub(here.height),
  ).div(float(STEP));
  const finest = mx_noise_float(at.mul(260).add(3.3)).mul(near);
  const grit = vec3(finest, mx_noise_float(at.mul(260).add(19.7)).mul(near), mx_noise_float(at.mul(260).add(41.1)).mul(near));
  return {
    slope: slope.mul(0.5).add(grit.mul(0.32)),
    tone: here.broad.mul(0.2).add(here.crumbs.mul(0.5)).sub(here.pits.mul(0.32)).add(finest.mul(0.34)).add(1).max(0.3),
  };
}

export function rootFelt(across, height, which, depth) {
  const fibres = mx_noise_float(vec3(across.mul(300), height.mul(110), which.mul(3.1))).add(mx_noise_float(vec3(across.mul(90), height.mul(420), which)).mul(0.5));
  return smoothstep(0.11, 0.015, fibres.abs()).mul(smoothstep(0.2, 0.04, depth));
}
