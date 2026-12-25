import { uniform } from 'three/tsl';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';

// A pipeline of its own uses this, because the walk must not pay for it.
export function createFocus(color, viewZ) {
  const distance = uniform(1);
  const range = uniform(1);
  const bokeh = uniform(1);
  return {
    node: dof(color, viewZ, distance, range, bokeh),
    set({ distance: far, strength }) {
      distance.value = far;
      range.value = 0.18 + far * far * 0.22;
      bokeh.value = 1.9 * strength;
    },
  };
}
