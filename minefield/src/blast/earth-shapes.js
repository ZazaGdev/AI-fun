import { BoxGeometry, BufferAttribute, BufferGeometry, IcosahedronGeometry, Vector3 } from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { lump } from '../field/crumbs.js';
import { wave } from '../field/noise.js';
import { createRandom } from '../rules/random.js';

export const crumbShape = () => whole(edged(lump(0, 41, 0.35)));

const BREAKS = [[0.8, 0.35, 0.49, 0.74], [-0.55, -0.1, 0.83, 0.77], [-0.3, 0.75, -0.59, 0.72], [0.2, -0.85, -0.49, 0.7]];

function whole(geometry) {
  geometry.setAttribute('aBroken', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count), 1));
  return geometry;
}

// Round with lumps and a few break faces, because a few facets or a deep noise make a flint or a star of it.
export function clodShape() {
  const base = new IcosahedronGeometry(1, 4);
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const geometry = mergeVertices(base, 1e-5);
  const at = geometry.getAttribute('position');
  const broken = new Float32Array(at.count);
  const point = new Vector3();
  const face = new Vector3();
  for (let i = 0; i < at.count; i++) {
    point.fromBufferAttribute(at, i);
    const { x, y, z } = point;
    const swell = wave(x * 1.7 + 2.1, y * 1.9 + z * 1.3, 43) * 0.14 + wave(x * 3.9 - z * 2.8, y * 4.1 + 7, 44) * 0.09 + wave(x * 7.3 + z * 6.1, y * 7.9 - x * 3, 45) * 0.11;
    point.multiplyScalar(1 + swell);
    point.y *= 0.82;
    for (const [nx, ny, nz, far] of BREAKS) {
      face.set(nx, ny, nz).normalize();
      const past = point.dot(face) - far;
      if (past <= 0) continue;
      point.addScaledVector(face, -past * 0.92);
      broken[i] = Math.max(broken[i], Math.min(1, past * 14));
    }
    at.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  geometry.setAttribute('aBroken', new BufferAttribute(broken, 1));
  return geometry;
}

// Half way between flat faces and smooth, because smooth reads as a pebble and flat as a broken stone.
function edged(rounded) {
  const geometry = rounded.toNonIndexed();
  const smooth = geometry.getAttribute('normal').clone();
  geometry.computeVertexNormals();
  const flat = geometry.getAttribute('normal');
  const n = new Vector3();
  const other = new Vector3();
  for (let i = 0; i < flat.count; i++) {
    n.fromBufferAttribute(flat, i).add(other.fromBufferAttribute(smooth, i)).normalize();
    flat.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

export function steelShape() {
  const box = new BoxGeometry(2, 0.22, 1.1, 5, 1, 2).toNonIndexed();
  const at = box.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i);
    const z = at.getZ(i);
    const bend = x * x * 0.45 + Math.max(0, x) * z * 0.35;
    const torn = x > 0.9 ? Math.sin(z * 9) * 0.18 : x < -0.9 ? Math.cos(z * 7) * 0.12 : 0;
    at.setXYZ(i, x + torn, at.getY(i) + bend, z * (1 - 0.2 * x * x));
  }
  box.computeVertexNormals();
  return box;
}

const BLADES = 11;
const THREADS = 9;

// Grass and roots in one shape, because a shape of its own for each would be one more draw and pipeline.
export function tuftShape() {
  const random = createRandom(4700);
  const position = [];
  const part = [];
  const strip = (kind, pieces, base, direction, side, length, wide, sag) => {
    const point = (s) => [base[0] + direction[0] * length * s, base[1] + direction[1] * length * s - sag * s * s, base[2] + direction[2] * length * s];
    const own = random();
    for (let k = 0; k < pieces; k++) {
      const ends = [k, k + 1].map((j) => {
        const p = point(j / pieces);
        const half = (wide * (1 - (j / pieces) * 0.85)) / 2;
        return [[p[0] - side[0] * half, p[1], p[2] - side[1] * half], [p[0] + side[0] * half, p[1], p[2] + side[1] * half]];
      });
      for (const corner of [ends[0][0], ends[0][1], ends[1][1], ends[0][0], ends[1][1], ends[1][0]]) {
        position.push(...corner);
        part.push(kind, own);
      }
    }
  };
  for (let i = 0; i < BLADES + THREADS; i++) {
    const grass = i < BLADES;
    const angle = random() * Math.PI * 2;
    const out = grass ? 0.2 + random() * 0.7 : 0.4 + random() * 0.8;
    const length = grass ? 0.03 + random() * 0.035 : 0.025 + random() * 0.05;
    const up = grass ? 1 : -0.7;
    const direction = [Math.cos(angle) * out, up, Math.sin(angle) * out];
    const long = Math.hypot(...direction);
    const base = [Math.cos(angle) * random() * 0.014, grass ? 0 : -0.004, Math.sin(angle) * random() * 0.014];
    strip(grass ? 1 : 0, 3, base, direction.map((value) => value / long), [-Math.sin(angle), Math.cos(angle)], length, grass ? 0.0055 : 0.0024, grass ? length * 0.35 : length * 0.2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('aPart', new BufferAttribute(new Float32Array(part), 2));
  geometry.computeVertexNormals();
  return geometry;
}
