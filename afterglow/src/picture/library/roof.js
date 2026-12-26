import { ROOM } from './colours.js';

// Slim ribs between the beams of the fight, for the picture alone: the beams by themselves throw too wide a net to be read.
const RIBS_ALONG_Z = [-7.875, -6.75, -5.625, -3.375, -2.25, -1.125, 1.125, 2.25, 3.375, 5.625, 6.75, 7.875];
const RIBS_ALONG_X = [-7, -3, 1, 5];

export function buildRoof(kit, level) {
  const { minX, maxX, minZ, maxZ } = level.floor;
  let top = 0;
  for (const { kind, min, max } of level.boxes) {
    if (kind === 'beam') kit.box('satin', min[0], max[0], min[1], max[1], min[2], max[2], ROOM.lacquer, 0.012);
    if (kind === 'glass') {
      top = min[1];
      kit.box('pane', min[0], max[0], min[1], max[1], min[2], max[2], '#d8e8f6', 0);
    }
  }
  for (const x of RIBS_ALONG_Z) kit.box('satin', x - 0.035, x + 0.035, top - 0.09, top, minZ, maxZ, ROOM.lacquer, 0.008);
  for (const z of RIBS_ALONG_X) kit.box('satin', minX, maxX, top - 0.08, top, z - 0.035, z + 0.035, ROOM.lacquer, 0.008);
  // The ring the roof lies on.
  for (const [x0, x1, z0, z1] of [[minX, maxX, minZ, minZ + 0.14], [minX, maxX, maxZ - 0.14, maxZ], [minX, minX + 0.14, minZ, maxZ], [maxX - 0.14, maxX, minZ, maxZ]]) {
    kit.box('satin', x0, x1, top - 0.26, top, z0, z1, ROOM.lacquer, 0.02);
  }
}
