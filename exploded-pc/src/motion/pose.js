import { PARTS, partOf } from '../build/parts.js';
import { cableDrawn, driftOf, hoseShift, placeOf, smooth } from './apart.js';
import { loose } from '../look/materials.js';

const topOf = (part) => (part.parent ? topOf(partOf(part.parent)) : part);

export function createPose({ groups, lamps, bend, draw }, studio, glare) {
  const strength = lamps.map((lamp) => lamp.intensity);
  const shine = glare.value;
  return function pose(share, seconds) {
    for (const part of PARTS) {
      const [x, y, z] = placeOf(part, share);
      const [dx, dy, dz] = driftOf(topOf(part), share, seconds);
      groups.get(part.id).position.set(x + dx, y + dy, z + dz);
    }
    bend(hoseShift(share));
    draw(cableDrawn(share));
    // In the air a part has to show its own colour, so the fans' lamps go out as the case empties.
    const out = 1 - 0.9 * smooth(0.1, 0.55, share);
    lamps.forEach((lamp, i) => { lamp.intensity = strength[i] * out; });
    studio(smooth(0.08, 0.6, share));
    loose.value = smooth(0.1, 0.3, share);
    glare.value = shine * (1 - 0.82 * loose.value);
  };
}
