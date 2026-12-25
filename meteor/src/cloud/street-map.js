import { CRATER, baseAt, craterFinal } from '../blast/crater.js';
import { HIT, groundHeight } from '../ground/height.js';
import { clamp, mix, noise2, smooth } from '../ground/noise.js';

export const GRID = { cells: 256, cell: 2, x0: HIT.x - 256, z0: HIT.z - 256 };

// Metres from the hit and how much the settled dust covers there. Set by hand, because what the flat flow drops of itself does not fall off like this.
export const LAID = [[24, 0.86], [60, 0.8], [150, 0.5], [230, 0.2], [300, 0]];
export const laidAt = (r) => LAID.slice(1).reduce((v, [at, value], k) => mix(v, value, clamp((r - LAID[k][0]) / (at - LAID[k][0]), 0, 1)), LAID[0][1]);

// The flat flow hardly reaches past 150 m, so the fine dust that drifts down out of the haze over the whole town is added by time.
export const drizzleAt = (since) => 1.1 * smooth(22, 130, since);

// The street dust must end before the grid does, ragged by up to `ragged` metres, and never at the very border.
export const RIM = { gone: 3, full: 55, seen: 8 };
export const rimAt = (inside, ragged) => smooth(RIM.gone, RIM.full, inside + ragged) * smooth(0, RIM.seen, inside);

export const FEED = { inner: 24, outer: 36, until: 40 };

const AROUND = 256;
const FACE_POINTS = 8;
const AREA_POINTS = 4;

export const boxesOf = (buildings, far = []) => [
  ...buildings.map((b) => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, height: b.height })),
  ...far.map((h) => ({ x0: h.x - h.w / 2, x1: h.x + h.w / 2, z0: h.z - h.d / 2, z1: h.z + h.d / 2, height: h.floors * 3 + (h.flat ? 0 : h.w * 0.15) })),
];

function sorted(boxes) {
  const size = 16;
  const bins = new Map();
  for (const box of boxes) {
    for (let i = Math.floor(box.x0 / size); i <= Math.floor(box.x1 / size); i++) {
      for (let j = Math.floor(box.z0 / size); j <= Math.floor(box.z1 / size); j++) {
        const key = i * 4096 + j;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(box);
      }
    }
  }
  const none = [];
  return (x, z) => (bins.get(Math.floor(x / size) * 4096 + Math.floor(z / size)) ?? none).find((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
}

// Shares and not yes or no, because alleys and yards are narrower than a cell.
export function openShares(boxes, grid = GRID) {
  const { cells, cell, x0, z0 } = grid;
  const house = sorted(boxes);
  const data = new Float32Array(cells * cells * 4);
  const open = (x, z) => (house(x, z) ? 0 : 1);
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const [left, up] = [x0 + i * cell, z0 + j * cell];
      let [east, south, area, roof] = [0, 0, 0, 0];
      for (let k = 0; k < FACE_POINTS; k++) {
        const at = ((k + 0.5) / FACE_POINTS) * cell;
        east += open(left + cell, up + at) / FACE_POINTS;
        south += open(left + at, up + cell) / FACE_POINTS;
      }
      for (let b = 0; b < AREA_POINTS; b++) {
        for (let a = 0; a < AREA_POINTS; a++) {
          const found = house(left + ((a + 0.5) / AREA_POINTS) * cell, up + ((b + 0.5) / AREA_POINTS) * cell);
          if (found) roof = Math.max(roof, found.height);
          else area += 1 / AREA_POINTS ** 2;
        }
      }
      data.set([east, south, area, roof], (j * cells + i) * 4);
    }
  }
  return data;
}

// The sea is level for the dust, and the hole is there from the start because no dust moves before the hit.
export function floorAt(x, z) {
  return Math.hypot(x - HIT.x, z - HIT.z) < CRATER.reach ? baseAt(x, z) + craterFinal(x, z) : Math.max(0, groundHeight(x, z));
}

// Made once, so that the march asks one texel for its shafts of light.
export function landMap(boxes, sun, grid = GRID) {
  const { cells, cell, x0, z0 } = grid;
  const house = sorted(boxes);
  const flat = Math.hypot(sun.x, sun.z);
  const [sx, sz, climb] = [sun.x / flat, sun.z / flat, sun.y / flat];
  const roofAt = (x, z) => house(x, z)?.height ?? 0;
  const data = new Float32Array(cells * cells * 4);
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const [x, z] = [x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell];
      const floor = floorAt(x, z);
      let lit = floor;
      for (let d = 1.5; d < 120; d += 1.5) {
        const [fx, fz] = [x + sx * d, z + sz * d];
        const roof = roofAt(fx, fz);
        if (roof) lit = Math.max(lit, floorAt(fx, fz) + roof - d * climb);
      }
      data.set([floor, lit, roofAt(x, z), roughAt(x, z)], (j * cells + i) * 4);
    }
  }
  return data;
}

export function feedAt(since) {
  const burst = smooth(0.1, 0.45, since) * (1 - smooth(4, 5.2, since));
  const foot = smooth(4, 6, since) * (1 - smooth(26, FEED.until, since));
  return { burst, foot };
}

export const BURST = { thick: 15, speed: 24 };
export const FOOT = { thick: 4.5, speed: 7, load: 0.75 };

// Noise on a circle, because noise along the angle itself would leave a seam where the angle turns round.
const around = (angle, many, seed) => noise2(Math.cos(angle) * many + seed, Math.sin(angle) * many + seed * 1.7, seed);

// The beach and harbour have no houses to part the dust, so without patches of drag it spreads there as one round disc.
export function roughAt(x, z) {
  const open = smooth(64, 40, x);
  if (!open) return 0;
  const angle = Math.atan2(z - HIT.z, x - HIT.x);
  return open * smooth(-0.15, 0.25, around(angle, 3.2, 41) * 0.65 + noise2(x / 26, z / 26, 42) * 0.35);
}

export function feedShape(angle) {
  const uneven = 1 + 0.55 * around(angle, 1.7, 31) + 0.35 * around(angle, 5.5, 32);
  return { uneven: Math.min(1.45, Math.max(0.55, uneven)), phase: around(angle, 3, 33) * 7 };
}

export const surgeAt = (since, phase) => 1 + 0.3 * Math.sin(since * 5.2 + phase) + 0.12 * Math.sin(since * 11.3 + phase * 2.3);

export function feedTable(many = AROUND) {
  const data = new Float32Array(many * 4);
  for (let k = 0; k < many; k++) {
    const { uneven, phase } = feedShape(((k + 0.5) / many) * Math.PI * 2 - Math.PI);
    data.set([uneven, phase, 0, 0], k * 4);
  }
  return data;
}
