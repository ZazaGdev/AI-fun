import { clamp, randomFrom } from '../ground/noise.js';
import { PITCH, SPILL } from './rubble.js';

const DENSITY = { heap: 0.34, torn: 0.22 };
const LEAST_DEEP = 0.03;
const TILE = [[0.3, 0.095, 0.055], [0.24, 0.08, 0.05], [0.36, 0.15, 0.08]];
const STUFF = {
  brick: [[0.34, 0.135, 0.075], [0.41, 0.185, 0.105], [0.27, 0.11, 0.072], [0.46, 0.38, 0.29]],
  concrete: [[0.37, 0.355, 0.315], [0.3, 0.29, 0.265], [0.43, 0.4, 0.34]],
  timber: [[0.36, 0.25, 0.135], [0.27, 0.175, 0.095], [0.44, 0.33, 0.19], [0.21, 0.15, 0.1]],
};
export const LOOKS = { brick: 0, concrete: 1, timber: 2 };
export const materialFor = (b) => (b.family === 'timber' || b.family === 'kiosk' ? 'timber' : b.family === 'block' ? 'concrete' : 'brick');
export const coreColor = (b) => STUFF[materialFor(b)][0];

const MIX = {
  brick: [
    { share: 0.19, shape: 'slab', size: [[0.8, 2.7], [0.2, 0.24], [0.6, 1.7]], lies: 'flat', face: true },
    { share: 0.21, shape: 'lump', size: [[0.3, 1], [0.2, 0.6], [0.25, 0.8]] },
    { share: 0.18, shape: 'wedge', size: [[0.14, 0.45], [0.1, 0.28], [0.12, 0.38]] },
    { share: 0.15, shape: 'brick', size: [[0.23, 0.25], [0.07, 0.08], [0.11, 0.12]], lies: 'flat', clump: [3, 8] },
    { share: 0.09, shape: 'board', size: [[1.2, 3.6], [0.09, 0.19], [0.07, 0.14]], lies: 'out', wood: true },
    { share: 0.14, shape: 'tile', size: [[0.26, 0.44], [0.02, 0.03], [0.18, 0.3]], lies: 'flat', tile: true, clump: [1, 4] },
    { share: 0.04, shape: 'brick', size: [[0.9, 1.9], [0.14, 0.22], [0.18, 0.24]], lies: 'flat', stone: true },
  ],
  concrete: [
    { share: 0.08, shape: 'slab', size: [[1.5, 3.4], [0.17, 0.22], [1, 2.3]], lies: 'flat' },
    { share: 0.1, shape: 'slab', size: [[0.6, 1.8], [0.2, 0.24], [0.5, 1.2]], lies: 'flat', face: true },
    { share: 0.26, shape: 'lump', size: [[0.3, 1], [0.2, 0.55], [0.25, 0.8]] },
    { share: 0.33, shape: 'wedge', size: [[0.15, 0.45], [0.1, 0.28], [0.12, 0.38]] },
    { share: 0.1, shape: 'brick', size: [[0.23, 0.25], [0.07, 0.08], [0.11, 0.12]], lies: 'flat', clump: [2, 6], red: true },
    { share: 0.08, shape: 'brick', size: [[1.3, 3.2], [0.18, 0.3], [0.2, 0.3]], lies: 'out' },
    { share: 0.05, shape: 'board', size: [[0.9, 2.2], [0.03, 0.05], [0.1, 0.18]], lies: 'out', wood: true },
  ],
  timber: [
    { share: 0.34, shape: 'board', size: [[0.8, 2.8], [0.028, 0.04], [0.13, 0.22]], lies: 'out', face: true },
    { share: 0.14, shape: 'board', size: [[1.4, 3.6], [0.08, 0.16], [0.06, 0.12]], lies: 'out' },
    { share: 0.07, shape: 'slab', size: [[0.8, 2], [0.07, 0.11], [0.6, 1.4]], lies: 'flat', face: true },
    { share: 0.2, shape: 'wedge', size: [[0.14, 0.42], [0.07, 0.2], [0.1, 0.3]] },
    { share: 0.19, shape: 'tile', size: [[0.26, 0.44], [0.02, 0.03], [0.18, 0.3]], lies: 'flat', tile: true, clump: [1, 4] },
    { share: 0.06, shape: 'brick', size: [[0.23, 0.25], [0.07, 0.08], [0.11, 0.12]], lies: 'flat', clump: [3, 9], red: true },
  ],
};

const boxFaces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];

function corners(random, shake) {
  const jitter = () => (random() - 0.5) * 2;
  return Array.from({ length: 8 }, (_, i) => [i & 4, i & 2, i & 1].map((bit, k) => (bit ? 0.5 : -0.5) + jitter() * shake[k]));
}

function prism(outline) {
  const count = outline.length;
  const points = [...outline.map(([x, z, t]) => [x, 0.5 * t, z]), ...outline.map(([x, z]) => [x * 0.92, -0.5, z * 0.92])];
  const top = outline.map((_, i) => i);
  const faces = [top, top.map((i) => i + count)];
  for (let i = 0; i < count; i++) faces.push([i, (i + 1) % count, ((i + 1) % count) + count, i + count]);
  return { points, faces };
}

function makeShapes() {
  const random = randomFrom(5477);
  const out = { lump: [], wedge: [], slab: [], brick: [], board: [], tile: [] };
  for (let v = 0; v < 4; v++) {
    out.lump.push({ points: corners(random, [0.36, 0.34, 0.36]), faces: boxFaces });
    const points = [[-0.5, -0.5, -0.4], [0.5, -0.5, -0.3], [0, -0.5, 0.5], [-0.35, 0.3, -0.2], [0.3, 0.55, -0.15], [0.05, 0.25, 0.3]].map((p) => p.map((c) => c + (random() - 0.5) * 0.3));
    out.wedge.push({ points, faces: [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]] });
    out.slab.push(prism(Array.from({ length: 6 }, (_, i) => {
      const angle = ((i + (random() - 0.5) * 0.85) / 6) * Math.PI * 2;
      const far = 0.3 + random() * 0.44;
      return [clamp(Math.cos(angle) * far * 1.25, -0.55, 0.55), clamp(Math.sin(angle) * far * 1.25, -0.55, 0.55), 0.8 + random() * 0.3];
    })));
    out.brick.push({ points: corners(random, [0.05, 0.09, 0.07]), faces: boxFaces });
    // Both ends slant and fray, because a board does not break square.
    out.board.push({ points: corners(random, [0.14, 0.1, 0.16]), faces: boxFaces });
  }
  out.tile.push({ points: corners(random, [0.12, 0.05, 0.12]), faces: boxFaces });
  return out;
}

export const SHAPES = makeShapes();

const times = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz,
];
const about = ([x, y, z], angle) => {
  const s = Math.sin(angle / 2) / (Math.hypot(x, y, z) || 1);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
};
export function turned([x, y, z, w], [a, b, c]) {
  const [tx, ty, tz] = [y * c - z * b + w * a, z * a - x * c + w * b, x * b - y * a + w * c];
  return [a + 2 * (y * tz - z * ty), b + 2 * (z * tx - x * tz), c + 2 * (x * ty - y * tx)];
}

export const cornersOf = ({ shape, variant, size, turn, at }) => SHAPES[shape][variant].points.map((p) => turned(turn, [p[0] * size[0], p[1] * size[1], p[2] * size[2]]).map((v, k) => v + at[k]));

export function lumpsOf(rubble, index, surface, paint) {
  const b = rubble.houses[index];
  const material = materialFor(b);
  const random = randomFrom(b.id * 613 + 29);
  const spots = [];
  let total = 0;
  const { x0, z0, nx, high, owner } = rubble;
  const step = PITCH;
  const [i0, i1] = [Math.max(0, Math.floor((b.x0 - SPILL - x0) / step)), Math.min(nx - 1, Math.ceil((b.x1 + SPILL - x0) / step))];
  for (let j = Math.max(0, Math.floor((b.z0 - SPILL - z0) / step)); j <= Math.min(rubble.nz - 1, Math.ceil((b.z1 + SPILL - z0) / step)); j++) {
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i;
      if (owner[k] !== index || high[k] < 0.06) continue;
      total += 0.25 + Math.min(1, high[k]);
      spots.push([x0 + i * step, z0 + j * step, total]);
    }
  }
  if (!spots.length) return [];
  const spot = () => {
    const at = random() * total;
    let [low, up] = [0, spots.length - 1];
    while (low < up) {
      const mid = (low + up) >> 1;
      if (spots[mid][2] < at) low = mid + 1;
      else up = mid;
    }
    return [spots[low][0] + (random() - 0.5) * step, spots[low][1] + (random() - 0.5) * step];
  };
  const pick = (list) => list[Math.floor(random() * list.length)];
  const between = ([a, c]) => a + (c - a) * random();
  const table = MIX[material];
  const out = [];
  const count = Math.round(spots.length * step * step * DENSITY[b.fate.ring]);

  for (let n = 0; n < count; n++) {
    let roll = random() * table.reduce((sum, one) => sum + one.share, 0);
    const kind = table.find((one) => (roll -= one.share) <= 0) ?? table.at(-1);
    const [x, z] = spot();
    const many = kind.clump ? Math.round(between(kind.clump)) : 1;
    const own = kind.tile ? pick(TILE) : kind.wood ? pick(STUFF.timber) : kind.red ? pick(STUFF.brick.slice(0, 3)) : kind.stone ? pick(STUFF.concrete) : pick(STUFF[material]);
    for (let m = 0; m < many; m++) {
      const [cx, cz] = m ? [x + (random() - 0.5) * 0.55, z + (random() - 0.5) * 0.55] : [x, z];
      const size = kind.size.map(between);
      const variant = Math.floor(random() * SHAPES[kind.shape].length);
      const e = 0.6;
      const slope = [(surface.top(cx + e, cz) - surface.top(cx - e, cz)) / (2 * e), (surface.top(cx, cz + e) - surface.top(cx, cz - e)) / (2 * e)];
      const steep = Math.atan(Math.hypot(...slope));
      // About the level line across the slope, which leans the upright the way the ground falls.
      const lean = about([-slope[1], 0, slope[0]], steep);
      const yaw = about([0, 1, 0], random() * Math.PI * 2);
      const tilt = kind.lies === 'flat' ? 0.55 : kind.lies === 'out' ? 0 : Math.PI;
      let turn = times(yaw, about([random() - 0.5, 0, random() - 0.5], (random() - 0.5) * 2 * tilt));
      if (kind.lies === 'flat') turn = times(lean, turn);
      if (kind.lies === 'out') turn = times(yaw, times(about([0, 0, 1], random() ** 1.7 * 1.05), about([1, 0, 0], (random() - 0.5) * 1.4)));
      const lump = { house: b.id, shape: kind.shape, variant, size, turn, at: [cx, 0, cz] };
      const points = cornersOf(lump);
      let [least, top, bottom] = [Infinity, -Infinity, Infinity];
      for (const p of points) {
        least = Math.min(least, p[1] - surface.top(p[0], p[2]));
        top = Math.max(top, p[1]);
        bottom = Math.min(bottom, p[1]);
      }
      const extent = top - bottom;
      const deep = Math.max(LEAST_DEEP, extent * (kind.lies === 'out' ? 0.18 + random() * 0.22 : 0.25 + random() * 0.3));
      let y = -least - deep;
      // A flat piece that only touched with one corner would hang over the slope.
      if (kind.lies === 'flat') y = Math.min(y, surface.top(cx, cz) + Math.max(size[1] * 0.35, extent * 0.18));
      lump.at = [cx, y, cz];
      lump.color = own.map((v) => v * (0.8 + random() * 0.4));
      lump.paint = kind.face ? paint : null;
      lump.look = kind.wood ? LOOKS.timber : kind.red || kind.tile ? LOOKS.brick : LOOKS[material];
      lump.big = Math.max(...size) > 0.55;
      out.push(lump);
    }
  }
  return out;
}
