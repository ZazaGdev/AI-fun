import { PLAYER } from './feel.js';
import { segmentBox } from './geometry.js';

export const box = (kind, x0, x1, z0, z1, y0, y1) => ({ kind, min: [x0, y0, z0], max: [x1, y1, z1] });

const once = (work) => {
  const kept = [new WeakMap(), new WeakMap()];
  return (level, open = false) => {
    const map = kept[open ? 1 : 0];
    if (!map.has(level)) map.set(level, work(level, open));
    return map.get(level);
  };
};

export const solidsOf = once((level, open) => {
  const { turn } = level;
  const standing = turn.there ? level.moving(open ? turn.glide : 0) : [];
  const shut = open ? [] : turn.shut ?? [];
  return [...level.boxes, ...standing, ...level.barriers, ...shut].filter((each) => each.min[1] < PLAYER.height && each.max[1] > 0.1);
});

// Kept, because the made-up player asks for thousands of ways in each step and building the wide boxes anew took minutes.
const widened = new WeakMap();

function wideSolids(level, clearance, open) {
  const solids = solidsOf(level, open);
  if (!widened.has(solids)) widened.set(solids, new Map());
  const kept = widened.get(solids);
  if (!kept.has(clearance)) {
    kept.set(clearance, solids.map(({ min, max }) => ({ min: [min[0] - clearance, -1, min[2] - clearance], max: [max[0] + clearance, 5, max[2] + clearance] })));
  }
  return kept.get(clearance);
}

export function freeWay(level, a, b, clearance = 0.32, open = false) {
  const from = [a[0], 1, a[1]];
  const to = [b[0], 1, b[1]];
  return wideSolids(level, clearance, open).every((wide) => segmentBox(from, to, wide) === null);
}

export const linksOf = once((level, open) => Object.fromEntries(Object.entries(level.places).map(([name, at]) => [
  name,
  Object.keys(level.places).filter((other) => other !== name && freeWay(level, at, level.places[other], 0.32, open)),
])));

export function isFree(level, x, z, margin = PLAYER.wallRadius, open = false) {
  const { floor } = level;
  if (x < floor.minX + margin || x > floor.maxX - margin || z < floor.minZ + margin || z > floor.maxZ - margin) return false;
  // The first four tests only spare the root for boxes that are far off.
  return solidsOf(level, open).every(({ min, max }) => min[0] - x > margin || x - max[0] > margin || min[2] - z > margin || z - max[2] > margin
    || Math.hypot(x - Math.max(min[0], Math.min(max[0], x)), z - Math.max(min[2], Math.min(max[2], z))) >= margin - 1e-9);
}

export function nearestFree(level, x, z, open = false) {
  const { floor } = level;
  const margin = PLAYER.wallRadius + 0.01;
  const inX = Math.max(floor.minX + margin, Math.min(floor.maxX - margin, x));
  const inZ = Math.max(floor.minZ + margin, Math.min(floor.maxZ - margin, z));
  const free = (px, pz) => isFree(level, px, pz, PLAYER.wallRadius, open);
  if (free(inX, inZ)) return [inX, inZ];
  for (let ring = 1; ring <= 80; ring++) {
    let best = null;
    for (let k = 0; k < 32; k++) {
      const angle = (k / 32) * Math.PI * 2;
      const [px, pz] = [inX + Math.cos(angle) * ring * 0.1, inZ + Math.sin(angle) * ring * 0.1];
      if (!free(px, pz)) continue;
      const far = Math.hypot(px - x, pz - z);
      if (!best || far < best.far) best = { at: [px, pz], far };
    }
    if (best) return best.at;
  }
  return [level.start.x, level.start.z];
}
