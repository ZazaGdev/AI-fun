import { float, fwidth, luminance, mix, mx_noise_float, positionWorld, smoothstep, vec2, vec3 } from 'three/tsl';
import { WALL } from '../materials/library.js';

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

// Shared, because the pit's wall beside the sods' walls must read as the same earth.
export function cutEarth(library, p, across, which, offset, depth) {
  // On its side, because the picture's streaks run upright and soil lies in layers; its bumps are not used for the same reason.
  const wall = library.layer(WALL, vec2(p.y.add(offset.y), across.add(offset.x)), 0.34);
  const fineWall = library.layer(WALL, vec2(p.y.mul(1.3).add(offset.x), across.sub(offset.y)), 0.13);
  const torn = tornEarth(p, which);
  const earthy = vec3(1.04, 0.98, 0.9).mul(luminance(wall.color).mul(0.55).add(luminance(fineWall.color).mul(0.45)));
  // Broad patches of browner and darker earth, without which a wall is one stone.
  const patches = mx_noise_float(vec3(p.x.mul(11), p.y.mul(23).add(which), p.z.mul(11)));
  // Holes in the colour itself, because a wall that faces the low sun is lit flat whatever its bumps say.
  const holes = smoothstep(0.02, 0.4, mx_noise_float(vec3(p.x.mul(48), p.y.mul(65), p.z.mul(48)).add(which)));
  const soily = earthy.mul(mix(vec3(1), vec3(1.25, 0.96, 0.68), patches.mul(1.6).clamp(0, 1))).mul(patches.mul(0.4).add(1)).mul(holes.mul(0.7).oneMinus());
  return { color: soily.mul(mix(float(0.33), float(0.14), smoothstep(0.1, 0.85, depth))).mul(torn.tone), earthy, torn };
}

export function rootFelt(across, height, which, depth) {
  const fibres = mx_noise_float(vec3(across.mul(300), height.mul(110), which.mul(3.1))).add(mx_noise_float(vec3(across.mul(90), height.mul(420), which)).mul(0.5));
  return smoothstep(0.11, 0.015, fibres.abs()).mul(smoothstep(0.2, 0.04, depth));
}
