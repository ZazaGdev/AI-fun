import { WRIST } from '../body/gait.js';

const unit = (v) => {
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
};
const off = (target, direction, far) => unit(direction).map((v, i) => target[i] + v * far);

export const PLANTED = 0.9;

export function closeView(name, paw, sun) {
  const [x, y, z] = paw.state.at;
  const ground = y - WRIST[1];
  const middle = [x, ground + 0.06, z - 0.13];
  if (name === 'close') return { from: off(middle, [0.2, 0.75, -0.65], 0.52), to: middle, fov: 47 };
  if (name === 'side') return { from: [x + 0.62, ground + 0.07, middle[2]], to: [x, ground + 0.08, middle[2] + 0.04], fov: 36 };
  if (name === 'against') return { from: off(middle, [-sun.x, 0.16, -sun.z], 0.5), to: middle, fov: 36 };
  if (name === 'forearm') {
    const target = [0, 1, 2].map((i) => paw.state.at[i] * 0.45 + paw.state.elbow[i] * 0.55);
    return { from: off(target, [0.8, 0.45, -0.35], 0.36), to: target, fov: 42 };
  }
  if (name === 'claws') {
    const toes = [x, ground + 0.035, z - 0.27];
    return { from: off(toes, [0.5, 0.55, -0.66], 0.31), to: toes, fov: 42 };
  }
  if (name === 'bare-front') return { from: off(middle, [0.05, 0.6, -0.8], 0.62), to: [x, ground + 0.07, z - 0.06], fov: 36 };
  if (name === 'bare-side') return { from: off(middle, [1, 0.2, 0], 0.75), to: [x, ground + 0.1, z + 0.01], fov: 40 };
  throw new Error(`There is no view called ${name}: use bear, close, side, against, forearm, claws, bare-front or bare-side.`);
}
