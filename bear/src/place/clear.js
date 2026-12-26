import { LENGTH, eyeAt, pointAt } from './path.js';

export const CLEAR = 0.6;
// The chest passes under the eyes: kept clear too, or flat root mats and low stones come up on the trail itself.
const CHEST = 0.58;

const eyes = [];
for (let s = 0; s <= LENGTH; s += 0.2) {
  const p = pointAt(s);
  eyes.push([p.x, p.y + eyeAt(s), p.z], [p.x, p.y + CHEST, p.z]);
}

// Nothing may come closer, otherwise it slides through the picture as a blurred shape.
export function nearEye([x, y, z], reach = 0, least = CLEAR) {
  const far = least + reach;
  return eyes.some(([a, b, c]) => (x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2 < far * far);
}
