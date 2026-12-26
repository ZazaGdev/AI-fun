import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RGBAFormat, SRGBColorSpace } from 'three';
import { PALETTE } from '../colours.js';
import { hash } from '../hash.js';

const AREA = { x0: -13, x1: 13, z0: -4, z1: 4.25 };
const SLAB = 1.3;
const JOINT = 0.012;
const STRIP = { from: -3.66, to: -3.36 };

const smooth = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export function paint(width, height, shade, area = AREA) {
  const data = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    const z = area.z0 + ((row + 0.5) / height) * (area.z1 - area.z0);
    for (let column = 0; column < width; column++) {
      const x = area.x0 + ((column + 0.5) / width) * (area.x1 - area.x0);
      const i = (row * width + column) * 4;
      const [r, g, b] = shade(x, z, column, row);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 16;
  texture.needsUpdate = true;
  return texture;
}

export function openness(boxes, x, z) {
  let open = 1;
  for (const { min, max, kind } of boxes) {
    if (min[1] > 0.3 || max[1] < 0.2 || kind === 'floor' || kind === 'trackbed' || kind === 'lowwall') continue;
    const dx = Math.max(min[0] - x, 0, x - max[0]);
    const dz = Math.max(min[2] - z, 0, z - max[2]);
    const far = Math.hypot(dx, dz);
    const tall = Math.min(1, max[1] / 1.5);
    if (far < 2.5) open *= (1 - 0.5 * Math.exp(-far / 0.11) * tall) * (1 - 0.22 * Math.exp(-far / 0.6) * tall);
  }
  return open;
}

export function createFloor(level, env) {
  const slabNumber = (x, z) => [Math.floor((x - AREA.x0) / SLAB), Math.floor((z + 3.36) / SLAB + 8)];
  const colour = paint(2048, 660, (x, z, column, row) => {
    const [i, j] = slabNumber(x, z);
    let value = 213 + (hash(i, j) - 0.5) * 11 + (hash(column, row) - 0.5) * 9 + (hash(column >> 3, row >> 3) - 0.5) * 5;
    let cool = 0;
    const off = Math.min((x - AREA.x0) % SLAB, (((z + 3.36) % SLAB) + SLAB) % SLAB);
    if (off < JOINT) value -= 52;
    else if (off < JOINT * 2.2) value += 9;
    if (z > STRIP.from && z < STRIP.to) {
      value = 164 + (hash(column >> 1, row >> 1) - 0.5) * 10;
      cool = 5;
      const u = (((x % 0.075) + 0.075) % 0.075) - 0.0375;
      const v = ((((z - STRIP.from) % 0.075) + 0.075) % 0.075) - 0.0375;
      const dot = Math.hypot(u, v);
      if (dot < 0.024) value += v < 0 ? 62 : 34;
      else if (dot < 0.031) value -= 34;
    } else if (z <= STRIP.from) {
      value = z < -3.86 ? 238 : 186 + (hash(column, row) - 0.5) * 10;
      if (Math.abs(z + 3.86) < 0.012) value = 120;
    } else if (z < STRIP.to + 0.012) value = 130;
    value *= 0.86 + 0.14 * openness(level.boxes, x, z);
    return [value - cool * 0.5, value - 1, value - 4 + cool * 2.5];
  });
  colour.colorSpace = SRGBColorSpace;
  const shade = paint(520, 168, (x, z) => {
    const open = openness(level.boxes, x, z);
    const value = 255 * open * (0.94 + 0.06 * smooth(2.4, 4, Math.abs(z)));
    return [value, value, value];
  });

  const geometry = new BufferGeometry();
  const { x0, x1, z0, z1 } = AREA;
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0]), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(Array.from({ length: 6 }, () => [0, 1, 0]).flat()), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0]), 2));
  const material = new MeshStandardMaterial({ map: colour, aoMap: shade, roughness: 0.62, metalness: 0, envMap: env, envMapIntensity: 0.12 });
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'floor';
  return mesh;
}

export function buildEdges(kit) {
  kit.box('paint', -13, 13, -0.09, -0.004, -4.07, -3.98, PALETTE.white, 0.02);
  kit.box('paint', -13, 13, -0.2, -0.09, -4.02, -3.96, PALETTE.dark, 0.008);
  kit.box('paint', -13, 13, -1.6, -0.2, -3.96, -3.8, PALETTE.grey, 0.01);
  for (let x = -12; x <= 12; x += 2) kit.box('paint', x - 0.1, x + 0.1, -1.1, -0.2, -4, -3.96, PALETTE.cool, 0.01);
  kit.box('paint', -13.3, 13.3, -1.7, -1.6, -7.8, 4.5, PALETTE.cool, 0.03);
  for (const x of [-12, -6, 0, 6, 12]) {
    for (const z of [-6.6, -1.5, 3.4]) kit.box('paint', x - 0.45, x + 0.45, -9, -1.7, z - 0.45, z + 0.45, PALETTE.wall, 0.08);
    kit.box('paint', x - 0.55, x + 0.55, -2.1, -1.7, -7.6, 4.2, PALETTE.cool, 0.05);
  }
}
