// The town as the page builds it, with the corners of every part that will fall, so that the bake can give each its real
// shape. The order of building is that of city/city.js, or the ids would not be those of the page.
import { writeBuildings } from '../../src/city/city.js';
import { createLayout } from '../../src/city/layout.js';
import { createPieces } from '../../src/city/pieces.js';
import { LUMP_STRIDE } from '../../src/damage/pouring.js';
import { rubbleData } from '../../src/damage/rubble-mesh.js';
import { isRuin } from '../../src/damage/rubble.js';
import { ROW, SHAPES } from '../../src/damage/shapes.js';

const SIGNS = { names: ['shop'], posters: Array(8).fill(0), corners: () => Array(4).fill([0, 0, 0, 0]) };
// Below this a lump can pass as gravel, and as a body of its own it would cost what a wall part does.
export const BLOCK_FROM = 0.4;

export function buildTown(choose = null) {
  const pieces = createPieces();
  const buildings = createLayout();
  const { made, work } = writeBuildings(pieces, buildings, SIGNS);
  for (const one of work) one();
  const ruins = buildings.filter(isRuin);
  const chosen = choose ? choose(ruins, buildings) : ruins;
  if (!chosen.length) throw new Error(`No ruined house was chosen: give --house one of ${ruins.slice(0, 8).map((b) => b.id).join(', ')} ... or a wider --near=x,z,r.`);
  const wanted = new Set(chosen.map((b) => b.id));
  const parts = pieces.list.filter((p) => p.falls !== undefined && p.box && wanted.has(p.building));
  return { pieces, buildings, ruins, chosen, parts, geometry: geometryOf(made, pieces, parts) };
}

function geometryOf(made, pieces, parts) {
  const wanted = new Set(parts.map((p) => p.id));
  const found = new Map(parts.map((p) => [p.id, { at: [], color: [] }]));
  for (const { kit } of made) {
    // Not the panes of the windows: the glass bursts, and what is left of the piece is its frame.
    for (const writer of [kit.core, kit.trim, kit.printed]) {
      if (!writer.corners) continue;
      const { position, piece, look, index } = writer.raw;
      for (let t = 0; t < index.used; t += 3) {
        const i = index.data[t];
        const id = piece.data[i];
        if (!wanted.has(id)) continue;
        const own = found.get(id);
        for (let c = 0; c < 3; c++) {
          const k = index.data[t + c] * 3;
          own.at.push(position.data[k], position.data[k + 1], position.data[k + 2]);
        }
        own.color.push(look.data[i * 4], look.data[i * 4 + 1], look.data[i * 4 + 2]);
      }
    }
  }
  return new Map([...found].map(([id, { at, color }]) => [id, { at: Float32Array.from(at), color: Uint8Array.from(color) }]));
}

export function lumpsOfTown(buildings, chosen) {
  const wanted = new Set(chosen.map((b) => b.id));
  const out = [];
  for (const { slab, data, houses, count } of rubbleData(buildings).blocks) {
    for (let n = 0; n < count; n++) {
      if (!wanted.has(houses[n])) continue;
      const k = n * LUMP_STRIDE;
      const size = [data[k + 8], data[k + 9], data[k + 10]];
      if (Math.max(...size) <= BLOCK_FROM) continue;
      const row = Math.round(data[k + 3] / ROW);
      out.push({ house: houses[n], slab, index: n, row, size, look: data[k + 11], color: [data[k + 12], data[k + 13], data[k + 14]], paint: [data[k + 16], data[k + 17], data[k + 18]] });
    }
  }
  return out;
}

export const shapePoints = ({ row, size }) => SHAPES[row].points.map((p) => [p[0] * size[0], p[1] * size[1], p[2] * size[2]]);
