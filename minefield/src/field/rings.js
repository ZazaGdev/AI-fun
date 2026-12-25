import { Vector4 } from 'three/webgpu';
import { float, int, mx_noise_float, positionWorld, smoothstep, uniformArray, vec3 } from 'three/tsl';
import { CELL, COLUMNS, HALF, ROWS, SQUARES } from './layout.js';

// The damp ring in the soil round a bare mine, a square each: its middle (x, z) and how much of it shows. In the soil's
// own shader, because a second sheet of earth laid over it would have to match its every grain at the rim.
export const rings = uniformArray(Array.from({ length: SQUARES }, () => new Vector4()), 'vec4');

export function ringHere() {
  const cell = positionWorld.xz.add(HALF).div(CELL);
  const square = int(cell.y.floor().clamp(0, ROWS - 1)).mul(COLUMNS).add(int(cell.x.floor().clamp(0, COLUMNS - 1)));
  const ring = rings.element(square);
  const ragged = mx_noise_float(vec3(positionWorld.x.mul(23), 5, positionWorld.z.mul(23))).mul(0.035).add(mx_noise_float(vec3(positionWorld.x.mul(80), 1, positionWorld.z.mul(80))).mul(0.012));
  return ring.z.mul(smoothstep(float(0.255), float(0.165), positionWorld.xz.sub(ring.xy).length().add(ragged)));
}
