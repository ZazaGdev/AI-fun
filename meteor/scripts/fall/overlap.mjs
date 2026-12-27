// Depths are asked of the same engine that keeps the parts apart, or a count would disagree with what it lets through.
import RAPIER from '@dimforge/rapier3d-simd-compat';

await RAPIER.init();

export { RAPIER };
export const STILL = { x: 0, y: 0, z: 0, w: 1 };
export const xyz = ([x, y, z]) => ({ x, y, z });
export const xyzw = ([x, y, z, w]) => ({ x, y, z, w });
const CELL = 2;

export const shapeOf = (points) => RAPIER.ColliderDesc.convexHull(points)?.shape ?? null;

// Nearer than this to the line between two others, a point is no corner.
const ON_EDGE = 0.002;
const ASKEW = 0.001;

function onEdge(points, i, a, b) {
  const x = points[b] - points[a], y = points[b + 1] - points[a + 1], z = points[b + 2] - points[a + 2];
  const u = points[i] - points[a], v = points[i + 1] - points[a + 1], w = points[i + 2] - points[a + 2];
  const t = (x * u + y * v + z * w) / (x * x + y * y + z * z);
  return t > 0 && t < 1 && (u - x * t) ** 2 + (v - y * t) ** 2 + (w - z * t) ** 2 < ON_EDGE ** 2;
}

// The solver's contacts, unlike the measuring ones above, come out hundreds of metres deep between shapes with corners in
// a row or faces a hair out of true, and throw whatever has them. So it gets the corners alone, each moved a hair.
export function solidOf(points) {
  const kept = Array.from({ length: points.length / 3 }, (_, i) => 3 * i);
  for (let n = kept.length - 1; n >= 0; n--) {
    const i = kept[n];
    if (kept.some((a, m) => a !== i && kept.some((b, k) => k > m && b !== i && onEdge(points, i, a, b)))) kept.splice(n, 1);
  }
  const corners = Float32Array.from(kept.flatMap((i, n) => [0, 1, 2].map((k) => points[i + k] + ASKEW * Math.sin(n * 12.9898 + k * 78.233))));
  return RAPIER.ColliderDesc.convexHull(corners) ?? RAPIER.ColliderDesc.convexHull(points);
}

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
