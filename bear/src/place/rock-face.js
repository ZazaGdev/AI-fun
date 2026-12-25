import { BufferAttribute, BufferGeometry, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { float, mix, mx_noise_float, normalWorldGeometry, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { inView } from '../fur/strands.js';
import { ownSpeed } from '../picture/frame.js';
import { loadTexture } from './models.js';
import { clamp, hash2, noise2, smooth } from './noise.js';
import { A_FROM, A_TO, BED, POOL, lipAt } from './river-shape.js';
import { fromThreeSides } from './triplanar.js';

const TOP = BED - 0.01;
const DEEP = POOL - 0.55;

function block(a, y, long, tall, seed) {
  const course = y / tall + noise2(a * 0.8, seed, 71) * 0.45;
  const row = Math.floor(course);
  const along = a / long + hash2(row, 0, seed) * 7 + noise2(a * 1.7, row, 72) * 0.35;
  const piece = Math.floor(along);
  const edge = (f) => smooth(0, 0.1, f) * smooth(0, 0.1, 1 - f);
  return { out: hash2(piece, row, seed + 1), edge: edge(course - row) * edge(along - piece) };
}

export function faceOut(a, y) {
  const down = clamp((TOP - y) / (TOP - DEEP), 0, 1);
  const big = block(a, y, 0.85, 0.52, 5);
  const small = block(a, y, 0.26, 0.17, 9);
  const step = smooth(0.52, 0.62, down + noise2(a * 0.9, 2, 73) * 0.16) * (0.16 + noise2(a * 1.3, 5, 74) * 0.18);
  return 0.01 + 0.2 * down + step + (big.out - 0.45) * 0.26 * big.edge * smooth(0, 0.18, down) + (small.out - 0.5) * 0.09 * small.edge * smooth(0, 0.08, down)
    + noise2(a * 9, y * 9, 75) * 0.014 + noise2(a * 3, y * 4, 76) * 0.035 * smooth(0, 0.2, down);
}

export function faceGeometry() {
  const across = [];
  for (let a = A_FROM; a < A_TO; a += Math.abs(a) < 2.4 ? 0.03 : 0.055) across.push(a);
  across.push(A_TO);
  const rows = [[-0.45, TOP - 0.05], [-0.22, TOP - 0.004], [-0.08, TOP]];
  const falls = 74;
  for (let j = 0; j <= falls; j++) rows.push([null, TOP - 0.03 - (TOP - 0.03 - DEEP) * (j / falls) ** 1.1]);
  const positions = new Float32Array(across.length * rows.length * 3);
  across.forEach((a, i) => {
    const lip = lipAt(a);
    const rough = noise2(a * 5.5, 1, 77) * 0.028 + noise2(a * 17, 4, 78) * 0.009;
    rows.forEach(([n, y], j) => {
      const out = n ?? faceOut(a, y);
      positions.set([lip.x + lip.nx * out, y + (j > 0 && j < 6 ? rough : 0), -(lip.u + lip.nu * out)], (i * rows.length + j) * 3);
    });
  });
  const index = new Uint32Array((across.length - 1) * (rows.length - 1) * 6);
  let k = 0;
  for (let i = 0; i < across.length - 1; i++) {
    for (let j = 0; j < rows.length - 1; j++) {
      const a = i * rows.length + j;
      index.set([a, a + rows.length, a + 1, a + 1, a + rows.length, a + rows.length + 1], k);
      k += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export async function loadRock() {
  const [colors, normals] = await Promise.all([
    loadTexture('./textures/mossy_rock_diff.webp'),
    loadTexture('./textures/mossy_rock_nor.webp', ''),
  ]);
  for (const map of [colors, normals]) map.wrapS = map.wrapT = 1000;
  return { colors, normals };
}

export function createFace(geometry, rock) {
  const seen = fromThreeSides(rock.colors, rock.normals, 1.15, 1.5);
  const patch = mx_noise_float(positionWorld.mul(2.3)).add(mx_noise_float(positionWorld.mul(11)).mul(0.45));
  const moss = smoothstep(0.28, 0.62, normalWorldGeometry.y.mul(0.75).add(patch.mul(0.6)));
  const grain = mx_noise_float(positionWorld.mul(90)).mul(0.6).add(1);
  const green = mix(vec3(0.016, 0.042, 0.004), vec3(0.09, 0.16, 0.012), smoothstep(-0.4, 0.5, patch.add(mx_noise_float(positionWorld.mul(34))))).mul(grain);
  const dark = seen.color.mul(vec3(0.3, 0.3, 0.28));
  const material = new MeshStandardNodeMaterial();
  material.colorNode = mix(dark, green, moss);
  material.roughnessNode = mix(float(0.2), float(0.85), moss);
  material.normalNode = inView(seen.normal);
  material.mrtNode = ownSpeed(positionWorld, positionWorld);
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { receiveShadow: true, castShadow: true, frustumCulled: false });
  return mesh;
}
