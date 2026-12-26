import { clamp, randomFrom } from '../ground/noise.js';

// materials/rubble.js reads the table by these two: ROW vec4 to a shape, its corners first and from CORNERS on a normal for
// each of its faces.
export const ROW = 20;
export const CORNERS = 12;

// Has to agree with box(): bit 4 of a corner's number is its side along x, 2 along y, 1 along z.
const BOX = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
const PRISM = [[5, 4, 3, 2, 1, 0], [6, 7, 8, 9, 10, 11], ...Array.from({ length: 6 }, (_, i) => [i, (i + 1) % 6, ((i + 1) % 6) + 6, i + 6])];

const jitter = (random, by) => (random() - 0.5) * 2 * by;
const box = (random, shake) => Array.from({ length: 8 }, (_, i) => [i & 4, i & 2, i & 1].map((bit, k) => (bit ? 0.5 : -0.5) + jitter(random, shake[k])));

function wedge(random) {
  const points = [[-0.5, -0.5, -0.4], [0.5, -0.5, -0.3], [0, -0.5, 0.5], [-0.35, 0.3, -0.2], [0.3, 0.55, -0.15], [0.05, 0.25, 0.3]].map((p) => p.map((c) => c + jitter(random, 0.18)));
  return [0, 2, 3, 5, 1, 2, 4, 5].map((i) => points[i]);
}

function prism(random) {
  const outline = Array.from({ length: 6 }, (_, i) => {
    const angle = ((i + (random() - 0.5) * 0.85) / 6) * Math.PI * 2;
    const far = 0.34 + random() * 0.4;
    return [clamp(Math.cos(angle) * far * 1.25, -0.55, 0.55), clamp(Math.sin(angle) * far * 1.25, -0.55, 0.55), 0.8 + random() * 0.3];
  });
  return [...outline.map(([x, z, t]) => [x, 0.5 * t, z]), ...outline.map(([x, z]) => [x * 0.9 + jitter(random, 0.05), -0.5, z * 0.9 + jitter(random, 0.05)])];
}

const KINDS = [
  { name: 'lump', count: 6, faces: BOX, make: (random) => box(random, [0.4, 0.36, 0.4]) },
  { name: 'wedge', count: 6, faces: BOX, make: wedge },
  { name: 'brick', count: 4, faces: BOX, make: (random) => box(random, [0.06, 0.09, 0.07]) },
  // Both ends slant and fray, because a board does not break square.
  { name: 'board', count: 4, faces: BOX, make: (random) => box(random, [0.16, 0.1, 0.18]) },
  { name: 'tile', count: 2, faces: BOX, make: (random) => box(random, [0.16, 0.05, 0.16]) },
  { name: 'slab', count: 6, faces: PRISM, make: prism },
];

function normalOf(points, face, middle) {
  const ring = face.map((i) => points[i]);
  let [nx, ny, nz] = [0, 0, 0];
  for (let i = 0; i < ring.length; i++) {
    const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
    nx += (p[1] - q[1]) * (p[2] + q[2]);
    ny += (p[2] - q[2]) * (p[0] + q[0]);
    nz += (p[0] - q[0]) * (p[1] + q[1]);
  }
  const long = Math.hypot(nx, ny, nz);
  if (long < 1e-6) return [0, 1, 0];
  const out = (ring[0][0] - middle[0]) * nx + (ring[0][1] - middle[1]) * ny + (ring[0][2] - middle[2]) * nz;
  const sign = out < 0 ? -1 : 1;
  return [(sign * nx) / long, (sign * ny) / long, (sign * nz) / long];
}

function makeShapes() {
  const random = randomFrom(5477);
  const rows = [];
  const kinds = {};
  for (const kind of KINDS) {
    kinds[kind.name] = { from: rows.length, count: kind.count };
    for (let v = 0; v < kind.count; v++) {
      const points = kind.make(random);
      const middle = points.reduce((sum, p) => sum.map((c, k) => c + p[k] / points.length), [0, 0, 0]);
      rows.push({ points, normals: kind.faces.map((face) => normalOf(points, face, middle)) });
    }
  }
  return { rows, kinds };
}

export const { rows: SHAPES, kinds: SHAPE } = makeShapes();

export function shapeTable() {
  const out = new Float32Array(SHAPES.length * ROW * 4);
  SHAPES.forEach(({ points, normals }, row) => {
    points.forEach((p, i) => out.set(p, (row * ROW + i) * 4));
    normals.forEach((n, i) => out.set(n, (row * ROW + CORNERS + i) * 4));
  });
  return out;
}

// materials/rubble.js reads position as no place: corner of the shape, face, and whether the face was the outside of a wall.
function unitOf(faces, outer) {
  const [position, index] = [[], []];
  faces.forEach((face, which) => {
    const first = position.length / 3;
    for (const corner of face) position.push(corner, which, outer.includes(which) ? 1 : 0);
    for (let i = 1; i < face.length - 1; i++) index.push(first, first + i, first + i + 1);
  });
  return { position: new Float32Array(position), index: new Uint16Array(index) };
}

export const UNIT_BOX = unitOf(BOX, [2, 3]);
export const UNIT_SLAB = unitOf(PRISM, [0]);

export function turned([x, y, z, w], [a, b, c]) {
  const [tx, ty, tz] = [y * c - z * b + w * a, z * a - x * c + w * b, x * b - y * a + w * c];
  return [a + 2 * (y * tz - z * ty), b + 2 * (z * tx - x * tz), c + 2 * (x * ty - y * tx)];
}

export const cornersOf = ({ row, size, turn, at }) => SHAPES[row].points.map((p) => turned(turn, [p[0] * size[0], p[1] * size[1], p[2] * size[2]]).map((v, k) => v + at[k]));
