import { BufferAttribute, BufferGeometry, SphereGeometry } from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash, noise } from '../field/noise.js';
import { createRandom } from '../rules/random.js';
import { BELL_HUNG, BOARD, CASE, DRUM, FEET, POST as FOOT, WINDOW, postLean, windowAt } from './board-place.js';

export const PLANK = 0;
export const POST = 1;
export const BATTEN = 2;

const HIGH = [0.135, 0.128, 0.137, 0.131];
const GAPS = [0.006, 0.009, 0.004];
const BOTTOMS = HIGH.map((_, i) => HIGH.slice(0, i).reduce((sum, h) => sum + h, 0) + GAPS.slice(0, i).reduce((sum, g) => sum + g, 0));
export const PLANK_MIDDLES = HIGH.map((h, i) => BOTTOMS[i] + h / 2);
export const NAILS_U = [0.2, 1.075];

const sign = (v) => (v < 0 ? -1 : 1);

function section(wide, deep, radius, across) {
  const points = [];
  const corner = (cx, cy, from) => {
    for (let k = 0; k <= 4; k++) {
      const a = from + (k / 4) * (Math.PI / 2);
      points.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
    }
  };
  const [w, d] = [wide / 2 - radius, deep / 2 - radius];
  corner(w, d, 0);
  for (let k = 1; k < across; k++) points.push([w - (k / across) * 2 * w, deep / 2]);
  corner(-w, d, Math.PI / 2);
  corner(-w, -d, Math.PI);
  for (let k = 1; k < 3; k++) points.push([-w + (k / 3) * 2 * w, -deep / 2]);
  corner(w, -d, Math.PI * 1.5);
  return points;
}

// Not noise along the whole cut, because that reads as a row of teeth: wood breaks along its grain, in one long sliver.
function sawnEnd(a, wide, salt, side) {
  const own = Math.round(salt * 10);
  const t = a / wide;
  const from = (hash(own, side + 2, 67) - 0.5) * 0.6;
  const step = Math.min(1, Math.max(0, (t - from) / 0.06)) * (hash(own, side + 2, 68) - 0.5) * 0.017;
  return (hash(own, side + 2, 66) - 0.5) * 0.012 * t + step + (noise(a * 55 + salt, side * 7, 61) - 0.5) * 0.004;
}

function beam({ length, wide, deep, radius, stations, kind, column, salt, rough, ragged, sawn = false, place }) {
  const around = section(wide, deep, radius, sawn ? 16 : 6);
  const ring = around.length;
  const position = [];
  const wood = [];
  const ends = [];
  const caps = [];
  const endOf = (k, side) => {
    const [a, o] = around[k];
    if (sawn) return length / 2 + sawnEnd(a, wide, salt, side);
    return length / 2 + (noise(a * 22 + salt, o * 40 + side * 7, 61) - 0.5) * ragged + (noise(a * 70, side * 3 + salt, 62) - 0.5) * ragged * 0.25;
  };
  const push = (along, k, cap) => {
    let [a, o] = around[k];
    const over = sawn ? (a + o) * 40 : k * 0.9;
    const nibble = (noise(along * 23 + salt, over, 63) - 0.5) * rough + (noise(along * 90, over * 2.3 + salt, 64) - 0.5) * rough * 0.5;
    a += sign(a) * nibble * Math.abs(a / wide);
    o += sign(o) * nibble * 0.6;
    position.push(...place(along, a, o));
    wood.push(along, a + o, column, kind);
    ends.push(Math.min(along + endOf(k, -1), endOf(k, 1) - along));
    caps.push(cap);
  };
  const index = [];
  for (let s = 0; s <= stations; s++) {
    const t = s / stations;
    const eased = t + Math.sin(2 * Math.PI * t) * -0.09;
    for (let k = 0; k < ring; k++) push(-endOf(k, -1) + eased * (endOf(k, -1) + endOf(k, 1)), k, 0);
  }
  for (let s = 0; s < stations; s++) {
    for (let k = 0; k < ring; k++) {
      const a = s * ring + k;
      const b = s * ring + ((k + 1) % ring);
      index.push(a, b, a + ring, b, b + ring, a + ring);
    }
  }
  for (const side of [-1, 1]) {
    const first = position.length / 3;
    for (let k = 0; k < ring; k++) push(side * endOf(k, side), k, 1);
    for (let k = 1; k < ring - 1; k++) index.push(...(side > 0 ? [first, first + k, first + k + 1] : [first, first + k + 1, first + k]));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('aWood', new BufferAttribute(new Float32Array(wood), 4));
  geometry.setAttribute('aEnd', new BufferAttribute(new Float32Array(ends), 1));
  geometry.setAttribute('aCap', new BufferAttribute(new Float32Array(caps), 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function moundGeometry() {
  const position = [];
  const index = [];
  const random = createRandom(8100);
  const RINGS = 9;
  const AROUND = 30;
  const push = (x, y, z) => position.push(x, y, z) / 3 - 1;
  for (const [fx, fz] of FEET) {
    const ids = [];
    for (let r = 0; r <= RINGS; r++) {
      for (let k = 0; k < AROUND; k++) {
        const angle = (k / AROUND) * Math.PI * 2;
        const share = r / RINGS;
        const reach = 0.135 * (0.8 + noise(Math.cos(angle) * 2 + fx * 9, Math.sin(angle) * 2, 90) * 0.5);
        const x = Math.cos(angle) * reach * share;
        const z = Math.sin(angle) * reach * share;
        const lumpy = 0.55 + noise(x * 45 + fx, z * 45, 91) * 0.7 + noise(x * 130, z * 130, 92) * 0.4;
        // Its rim runs under the ground, or it shows as a sheet lying on it.
        ids.push(push(fx + x, 0.035 * (1 - share ** 2) * lumpy - 0.012 * share ** 2, fz + z));
      }
    }
    for (let r = 0; r < RINGS; r++) {
      for (let k = 0; k < AROUND; k++) {
        const next = (k + 1) % AROUND;
        const [a, b, c, d] = [ids[r * AROUND + k], ids[r * AROUND + next], ids[(r + 1) * AROUND + next], ids[(r + 1) * AROUND + k]];
        index.push(a, b, c, a, c, d);
      }
    }
    for (let k = 0; k < 40; k++) {
      const angle = random() * Math.PI * 2;
      const reach = 0.05 + random() ** 1.6 * 0.13;
      const size = 0.003 + random() ** 3 * 0.012;
      const x = Math.cos(angle) * reach;
      const z = Math.sin(angle) * reach;
      const y = Math.max(0.001, 0.035 * (1 - (reach / 0.135) ** 2)) + size * 0.2;
      const corners = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([a, b, c]) => {
        const own = size * (0.65 + random() * 0.7);
        return push(fx + x + a * own, y + b * own * 0.7, fz + z + c * own);
      });
      for (const [a, b, c] of [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]]) index.push(corners[a], corners[b], corners[c]);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function stood(geometry) {
  const local = geometry.attributes.position.array.slice();
  geometry.setAttribute('aLocal', new BufferAttribute(local, 3));
  geometry.rotateX(-BOARD.lean).translate(0, BOARD.low, BOARD.z);
  return geometry;
}

export function woodGeometry() {
  const parts = HIGH.map((high, i) => beam({
    length: BOARD.wide + (hash(i, 1, 20) - 0.5) * 0.09,
    wide: high, deep: BOARD.thick, radius: 0.007, stations: 150, kind: PLANK, column: [2, 5, 0, 6][i], salt: i * 13.7, rough: 0.007, sawn: true,
    place: (along, across, out) => {
      const shift = (hash(i, 2, 21) - 0.5) * 0.04;
      const warp = Math.sin(along * 1.7 + i * 2.2) * 0.004 + Math.sin(along * 4.6 + i) * 0.0018;
      const sag = Math.sin(along * 1.1 + i * 4.1) * 0.0025 + (hash(i, 3, 22) - 0.5) * 0.008 * along;
      return [along + shift, PLANK_MIDDLES[i] + across + sag, out - BOARD.thick / 2 + warp];
    },
  }));
  for (const [side, column] of [[-1, 3], [1, 7]]) {
    const lean = postLean(side);
    parts.push(beam({
      length: 0.96, wide: 0.095, deep: 0.085, radius: 0.026, stations: 90, kind: POST, column, salt: side * 31, rough: 0.026, ragged: 0.05,
      place: (along, across, out) => [side * FOOT.u + across + lean * along, 0.085 + along, FOOT.w + out],
    }));
  }
  for (const [side, column] of [[-1, 1], [1, 4]]) {
    parts.push(beam({
      length: 0.5, wide: 0.07, deep: 0.024, radius: 0.005, stations: 20, kind: BATTEN, column, salt: side * 47, rough: 0.006, ragged: 0.012,
      place: (along, across, out) => [side * 0.2 + across, 0.27 + along, -BOARD.thick - 0.013 + out],
    }));
  }
  return stood(mergeGeometries(parts));
}

function box(width, height, depth, u, v, w, radius = 0.004, kind = 0, tilt = 0) {
  const geometry = new RoundedBoxGeometry(width, height, depth, 2, Math.min(radius, width / 2.2, height / 2.2, depth / 2.2));
  const normal = geometry.attributes.normal;
  const edge = new Float32Array(normal.count);
  for (let i = 0; i < normal.count; i++) edge[i] = (1 - Math.max(Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i)))) * 2.4;
  geometry.setAttribute('aEdge', new BufferAttribute(edge, 1));
  geometry.setAttribute('aKind', new BufferAttribute(new Float32Array(normal.count).fill(kind), 1));
  geometry.deleteAttribute('uv');
  if (tilt) geometry.rotateX(tilt);
  return geometry.translate(u, v, w);
}

export function dome(radius, u, v, w, flat = 0.5, kind = 1) {
  const geometry = new SphereGeometry(radius, 10, 8).scale(1, 1, flat).translate(u, v, w);
  geometry.deleteAttribute('uv');
  const count = geometry.attributes.position.count;
  geometry.setAttribute('aEdge', new BufferAttribute(new Float32Array(count), 1));
  geometry.setAttribute('aKind', new BufferAttribute(new Float32Array(count).fill(kind), 1));
  return geometry.toNonIndexed();
}

function caseParts(u) {
  const { wide, high, deep, v } = CASE;
  const opening = 2 * WINDOW.apart + WINDOW.wide;
  const side = (wide - opening) / 2;
  const rim = (high - WINDOW.high) / 2;
  const parts = [
    box(wide, rim, deep, u, v + (high - rim) / 2, deep / 2, 0.009),
    box(wide, rim, deep, u, v - (high - rim) / 2, deep / 2, 0.009),
    box(side, WINDOW.high + 0.012, deep, u - (wide - side) / 2, v, deep / 2, 0.008),
    box(side, WINDOW.high + 0.012, deep, u + (wide - side) / 2, v, deep / 2, 0.008),
    box(wide, high, 0.006, u, v, 0.003, 0.002, 2),
    box(wide + 0.03, 0.007, deep + 0.026, u, v + high / 2 + 0.005, deep / 2 + 0.012, 0.0025, 0, 0.09),
  ];
  for (const k of [-0.5, 0.5]) parts.push(box(WINDOW.apart - WINDOW.wide, WINDOW.high + 0.012, 0.012, u + k * WINDOW.apart, v, deep - 0.006, 0.003));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) parts.push(dome(0.0095, u + sx * (wide / 2 - side / 2), v + sy * (high / 2 - rim / 2), deep));
  return parts;
}

function bracket() {
  const { v, w } = BELL_HUNG;
  const brace = Math.hypot(w - 0.04, 0.085);
  return [
    box(0.055, 0.13, 0.008, 0, v - 0.025, 0.004, 0.0025),
    box(0.02, 0.014, w + 0.02, 0, v + 0.014, w / 2, 0.003),
    box(0.012, 0.012, brace, 0, v - 0.033, (w - 0.04) / 2 + 0.008, 0.003, 0, -Math.atan2(0.085, w - 0.04)),
    dome(0.011, 0, v + 0.022, w, 1),
    dome(0.007, -0.016, v + 0.025, 0.008),
    dome(0.007, 0.016, v - 0.07, 0.008),
  ];
}

// Where the nails are, for their heads here and for the rust that runs down from them in the wood's shader.
export const NAILS = NAILS_U.flatMap((u) => [-1, 1].flatMap((side) => PLANK_MIDDLES.flatMap((v, i) => {
  if (u < 1 && i > 0 && i < 3) return [];
  const own = (salt) => hash(i + side * 7, Math.round(u * 10), salt) - 0.5;
  return [[side * u + own(31) * 0.016, v + own(32) * 0.03]];
})));

const nails = () => NAILS.map(([u, v]) => dome(0.009, u, v, 0.001, 0.55, 3));

export function ironGeometry() {
  const parts = [...caseParts(-CASE.u), ...caseParts(CASE.u), ...bracket(), ...nails()].map((part) => (part.index ? part.toNonIndexed() : part));
  return stood(mergeGeometries(parts));
}

export function drumGeometry() {
  const position = [];
  const normal = [];
  const drum = [];
  const index = [];
  const rows = 40;
  for (let k = 0; k < 6; k++) {
    const u = windowAt(Math.floor(k / 3), k % 3);
    const first = position.length / 3;
    for (let j = 0; j <= rows; j++) {
      const turn = -DRUM.turn + (j / rows) * 2 * DRUM.turn;
      for (const x of [-DRUM.wide / 2, DRUM.wide / 2]) {
        position.push(u + x, CASE.v + DRUM.radius * Math.sin(turn), DRUM.front - DRUM.radius * (1 - Math.cos(turn)));
        normal.push(0, Math.sin(turn), Math.cos(turn));
        drum.push(x, DRUM.radius * turn, k);
      }
      if (j < rows) {
        const a = first + j * 2;
        index.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('aDrum', new BufferAttribute(new Float32Array(drum), 3));
  geometry.setIndex(index);
  geometry.rotateX(-BOARD.lean).translate(0, BOARD.low, BOARD.z);
  return geometry;
}
