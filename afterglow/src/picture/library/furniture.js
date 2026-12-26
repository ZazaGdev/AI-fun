import { buildCabinet } from './cabinet.js';
import { buildDesk } from './desk.js';
import { buildGlobe } from './globe.js';
import { buildTable } from './table.js';
import { buildTrolley } from './trolley.js';

// Each keeps to its box of the fight where bullets can hit, so that none stops in what looks like air. What stands on top
// of one is kept low and thin, because bullets pass through it.
const FORMS = { desk: buildDesk, table: buildTable, cabinet: buildCabinet, trolley: buildTrolley, globe: buildGlobe };

export function buildFurniture(kit, shelving, level) {
  let tables = 0;
  for (const box of level.boxes) {
    FORMS[box.kind]?.(kit, box, { shelving, nth: box.kind === 'table' ? tables++ : 0 });
  }
}
