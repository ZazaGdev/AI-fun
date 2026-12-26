import { CylinderGeometry, TorusGeometry } from 'three';
import { createKit } from './build.js';
import { PALETTE } from './colours.js';

// The barrel lies along -z and the grip's middle is at the origin, where a hand closes round it.
export function gunGeometry() {
  const kit = createKit();
  const dark = '#2b323b';
  kit.box('gun', -0.018, 0.018, 0.022, 0.068, -0.155, 0.068, PALETTE.black, 0.009);
  kit.box('gun', -0.0165, 0.0165, 0.002, 0.024, -0.135, 0.055, dark, 0.005);
  kit.put('gun', new CylinderGeometry(0.0115, 0.0115, 0.03, 16), dark, { position: [0, 0.046, -0.166], rotation: [Math.PI / 2, 0, 0] });
  kit.put('gun', new CylinderGeometry(0.0065, 0.0065, 0.006, 12), '#05070a', { position: [0, 0.046, -0.182], rotation: [Math.PI / 2, 0, 0] });
  kit.slab('gun', [0, -0.036, 0.034], [0.03, 0.104, 0.046], PALETTE.black, [-0.26, 0, 0], 0.01);
  kit.slab('gun', [0, -0.034, 0.036], [0.033, 0.07, 0.032], dark, [-0.26, 0, 0], 0.006);
  kit.slab('gun', [0, -0.089, 0.049], [0.034, 0.014, 0.052], dark, [-0.26, 0, 0], 0.004);
  kit.put('gun', new TorusGeometry(0.022, 0.0032, 6, 18, Math.PI), dark, { position: [0, 0.002, -0.014], rotation: [0, Math.PI / 2, Math.PI] });
  kit.slab('gun', [0, -0.008, -0.012], [0.005, 0.022, 0.006], PALETTE.black, [0.35, 0, 0], 0.001);
  kit.box('gun', -0.0035, 0.0035, 0.066, 0.079, -0.145, -0.13, PALETTE.black, 0.001);
  for (const x of [-0.011, 0.006]) kit.box('gun', x, x + 0.005, 0.066, 0.079, 0.048, 0.062, PALETTE.black, 0.001);
  for (let i = 0; i < 4; i++) for (const x of [-0.0188, 0.0188]) kit.box('gun', x - 0.0012, x + 0.0012, 0.03, 0.062, 0.026 + i * 0.01, 0.031 + i * 0.01, dark, 0);
  return kit.geometry('gun');
}
