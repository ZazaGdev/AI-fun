import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { hash } from '../hash.js';
import { openness, paint } from '../station/floor.js';

const SLAB = 1.2;
const JOINT = 0.01;
const BORDER = { from: 0.32, to: 0.56 };
const TINT = [180, 192, 207];
const CHIPS = [[190, 195, 204], [228, 227, 222], [197, 192, 182], [181, 188, 198]];
const CELL = 0.055;
const SLAB_TONE = [211, 208, 201];

// Smooth between the knots, so that no square of tone shows underfoot.
function cloud(x, z) {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  let u = x - i;
  let v = z - j;
  u *= u * (3 - 2 * u);
  v *= v * (3 - 2 * v);
  const near = hash(i + 300, j + 300) * (1 - u) + hash(i + 301, j + 300) * u;
  const far = hash(i + 300, j + 301) * (1 - u) + hash(i + 301, j + 301) * u;
  return near * (1 - v) + far * v;
}

// Broken chips of stone, one at most in each cell, each longer one way than the other and with an uneven rim. Stamped one
// by one, as asking at every texel for the chips near it took over a second.
function strew(data, wide, high, { x0, z0 }, texel) {
  for (let a = 0; a * CELL < wide * texel; a++) {
    for (let b = 0; b * CELL < high * texel; b++) {
      const n = (a + 500) * 977 + b + 500;
      if (hash(n, 1) > 0.4) continue;
      const [cx, cz] = [(a + hash(n, 2)) * CELL, (b + hash(n, 3)) * CELL];
      const size = 0.006 + hash(n, 4) ** 2 * 0.018;
      const turn = hash(n, 5) * 6.283;
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      const colour = CHIPS[Math.floor(hash(n, 8) * CHIPS.length)];
      const [first, second] = [hash(n, 6) * 6, hash(n, 7) * 6];
      const reach = size * 1.5;
      for (let row = Math.max(0, Math.floor((cz - reach) / texel)); row < Math.min(high, (cz + reach) / texel); row++) {
        for (let column = Math.max(0, Math.floor((cx - reach) / texel)); column < Math.min(wide, (cx + reach) / texel); column++) {
          const [dx, dz] = [(column + 0.5) * texel - cx, (row + 0.5) * texel - cz];
          const [u, v] = [dx * cos + dz * sin, (dz * cos - dx * sin) * 1.5];
          const far = Math.sqrt(u * u + v * v);
          if (far > reach) continue;
          const angle = Math.atan2(v, u);
          const rim = size * (1 + 0.28 * Math.sin(angle * 3 + first) + 0.16 * Math.sin(angle * 5 + second));
          const cover = Math.min(1, Math.max(0, (rim - far) / texel + 0.5)) * 0.85;
          if (cover === 0) continue;
          const i = (row * wide + column) * 4;
          // As a difference from the slab, so that joints and the tinted border stay under the chips.
          for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, data[i + k] + (colour[k] - SLAB_TONE[k]) * cover);
        }
      }
    }
  }
}

export function createFloor(level, env) {
  const { minX: x0, maxX: x1, minZ: z0, maxZ: z1 } = level.floor;
  const area = { x0, x1, z0, z1 };
  const wide = 2048;
  const texel = (x1 - x0) / wide;
  const high = Math.round((z1 - z0) / texel);
  // Written into again for every texel: a new array for each of the three million costs half a second.
  const tone = [0, 0, 0];
  const colour = paint(wide, high, (x, z) => {
    const [i, j] = [Math.floor((x - x0) / SLAB), Math.floor((z - z0) / SLAB)];
    const off = Math.min((x - x0) % SLAB, (z - z0) % SLAB);
    const edge = Math.min(x - x0, x1 - x, z - z0, z1 - z);
    const lit = (hash(i, j) - 0.5) * 9 + (cloud(x * 9, z * 9) - 0.5) * 7 + (cloud(x * 2.5, z * 2.5) - 0.5) * 5;
    const border = edge > BORDER.from && edge < BORDER.to;
    const joint = off < JOINT || Math.abs(edge - BORDER.from) < 0.008 || Math.abs(edge - BORDER.to) < 0.008;
    const base = border ? TINT : SLAB_TONE;
    for (let k = 0; k < 3; k++) tone[k] = base[k] + lit - (joint ? 40 : 0);
    return tone;
  }, area);
  strew(colour.image.data, wide, high, area, texel);
  colour.colorSpace = SRGBColorSpace;
  const shade = paint(360, 304, (x, z) => {
    const value = 255 * openness(level.boxes, x, z);
    return [value, value, value];
  }, area);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0]), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(Array.from({ length: 6 }, () => [0, 1, 0]).flat()), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0]), 2));
  const material = new MeshStandardMaterial({ map: colour, aoMap: shade, roughness: 0.55, metalness: 0, envMap: env, envMapIntensity: 0.14 });
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'floor';
  return mesh;
}
