import { PLAYER } from './feel.js';
import { segmentBox } from './geometry.js';

export const box = (kind, x0, x1, z0, z1, y0, y1) => ({ kind, min: [x0, y0, z0], max: [x1, y1, z1] });

const once = (work) => {
  const kept = new WeakMap();
  return (level) => {
    if (!kept.has(level)) kept.set(level, work(level));
    return kept.get(level);
  };
};

export const solidsOf = once((level) => [...level.boxes, ...level.barriers].filter((each) => each.min[1] < PLAYER.height && each.max[1] > 0.1));

export function freeWay(level, a, b, clearance = 0.32) {
  return solidsOf(level).every((each) => {
    const wide = { min: [each.min[0] - clearance, -1, each.min[2] - clearance], max: [each.max[0] + clearance, 5, each.max[2] + clearance] };
    return segmentBox([a[0], 1, a[1]], [b[0], 1, b[1]], wide) === null;
  });
}

export const linksOf = once((level) => Object.fromEntries(Object.entries(level.places).map(([name, at]) => [
  name,
  Object.keys(level.places).filter((other) => other !== name && freeWay(level, at, level.places[other])),
])));

export function isFree(level, x, z, margin = PLAYER.wallRadius) {
  const { floor } = level;
  if (x < floor.minX + margin || x > floor.maxX - margin || z < floor.minZ + margin || z > floor.maxZ - margin) return false;
  return solidsOf(level).every(({ min, max }) => Math.hypot(x - Math.max(min[0], Math.min(max[0], x)), z - Math.max(min[2], Math.min(max[2], z))) >= margin - 1e-9);
}

export function nearestFree(level, x, z) {
  const { floor } = level;
  const margin = PLAYER.wallRadius + 0.01;
  const inX = Math.max(floor.minX + margin, Math.min(floor.maxX - margin, x));
  const inZ = Math.max(floor.minZ + margin, Math.min(floor.maxZ - margin, z));
  if (isFree(level, inX, inZ)) return [inX, inZ];
  for (let ring = 1; ring <= 80; ring++) {
    let best = null;
    for (let k = 0; k < 32; k++) {
      const angle = (k / 32) * Math.PI * 2;
      const [px, pz] = [inX + Math.cos(angle) * ring * 0.1, inZ + Math.sin(angle) * ring * 0.1];
      if (!isFree(level, px, pz)) continue;
      const far = Math.hypot(px - x, pz - z);
      if (!best || far < best.far) best = { at: [px, pz], far };
    }
    if (best) return best.at;
  }
  return [level.start.x, level.start.z];
}
