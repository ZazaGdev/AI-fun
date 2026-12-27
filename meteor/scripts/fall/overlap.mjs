// Depths are asked of the same engine that keeps the parts apart, or a count would disagree with what it lets through.
import RAPIER from '@dimforge/rapier3d-simd-compat';

await RAPIER.init();

export { RAPIER };
export const STILL = { x: 0, y: 0, z: 0, w: 1 };
export const xyz = ([x, y, z]) => ({ x, y, z });
export const xyzw = ([x, y, z, w]) => ({ x, y, z, w });
const CELL = 2;

export const shapeOf = (points) => RAPIER.ColliderDesc.convexHull(points)?.shape ?? null;

export function nearPairs(items, each) {
  const cells = new Map();
  items.forEach(({ low, high }, i) => {
    for (let x = Math.floor(low[0] / CELL); x <= Math.floor(high[0] / CELL); x++) {
      for (let y = Math.floor(low[1] / CELL); y <= Math.floor(high[1] / CELL); y++) {
        for (let z = Math.floor(low[2] / CELL); z <= Math.floor(high[2] / CELL); z++) {
          const key = (x * 8192 + z) * 512 + y;
          const cell = cells.get(key);
          if (!cell) cells.set(key, [i]);
          else {
            for (const j of cell) {
              const other = items[j];
              let meet = true;
              for (let k = 0; k < 3; k++) if (low[k] > other.high[k] || other.low[k] > high[k]) meet = false;
              // In one cell only, the lowest that both boxes reach, so that no pair is asked twice.
              if (meet && x === Math.floor(Math.max(low[0], other.low[0]) / CELL) && y === Math.floor(Math.max(low[1], other.low[1]) / CELL) && z === Math.floor(Math.max(low[2], other.low[2]) / CELL)) each(j, i);
            }
            cell.push(i);
          }
        }
      }
    }
  });
}

export function deepest(a, b) {
  let out = null;
  for (let m = 0; m < a.shapes.length; m++) {
    for (let n = 0; n < b.shapes.length; n++) {
      const contact = a.shapes[m].contactShape(a.pos, a.rot, b.shapes[n], b.pos, b.rot, 0);
      if (contact && contact.distance < (out ? -out.depth : 0)) out = { depth: -contact.distance, normal: contact.normal1, m, n };
    }
  }
  return out;
}
