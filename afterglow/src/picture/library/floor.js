import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { hash } from '../hash.js';
import { openness, paint } from '../station/floor.js';

const SLAB = 1.2;
const JOINT = 0.01;
const BORDER = { from: 0.32, to: 0.56 };
const TINT = [169, 193, 221];
const SPECK = [[180, 187, 198], [232, 230, 224], [193, 187, 176]];

export function createFloor(level, env) {
  const { minX: x0, maxX: x1, minZ: z0, maxZ: z1 } = level.floor;
  const area = { x0, x1, z0, z1 };
  const colour = paint(1536, 1298, (x, z, column, row) => {
    const [i, j] = [Math.floor((x - x0) / SLAB), Math.floor((z - z0) / SLAB)];
    const off = Math.min((x - x0) % SLAB, (z - z0) % SLAB);
    const edge = Math.min(x - x0, x1 - x, z - z0, z1 - z);
    const lit = (hash(i, j) - 0.5) * 9 + (hash(column >> 2, row >> 2) - 0.5) * 7;
    let tone = [211 + lit, 208 + lit, 201 + lit];
    const speck = hash(column >> 1, row >> 1);
    if (speck > 0.975) tone = SPECK[Math.floor(hash(row >> 1, column >> 1) * SPECK.length)];
    if (edge > BORDER.from && edge < BORDER.to) tone = TINT.map((each) => each + (speck - 0.5) * 14);
    if (off < JOINT || Math.abs(edge - BORDER.from) < 0.008 || Math.abs(edge - BORDER.to) < 0.008) tone = tone.map((each) => each - 40);
    return tone;
  }, area);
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
