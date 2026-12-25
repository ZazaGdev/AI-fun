import { BufferAttribute, BufferGeometry, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardNodeMaterial, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, Vector4 } from 'three/webgpu';
import { attribute, cameraPosition, float, int, mix, positionLocal, mx_noise_float, normalize, normalWorldGeometry, positionWorld, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { ownSpeed } from '../picture/frame.js';
import { inView } from '../fur/strands.js';
import { PERIOD, groundHeight, mossAt } from './ground-height.js';
import { loopNoise } from './ground-height.js';

export const pawPrints = [uniform(new Vector4()), uniform(new Vector4())];

const rise = (p) => smoothstep(7, 24, cameraPosition.z.sub(p.z)).mul(mx_noise_float(vec3(p.x.mul(0.22), 0, p.z.mul(0.9))).mul(0.3).add(1.5));

export const contactShade = (position) => {
  let open = float(1);
  for (const print of pawPrints) {
    const dx = position.x.sub(print.x).div(0.118);
    const dz = position.z.sub(print.y.sub(0.09)).div(0.148);
    const near = dx.mul(dx).add(dz.mul(dz)).pow(1.6).negate().exp();
    open = open.mul(float(1).sub(near.mul(print.w).mul(0.72)));
  }
  return open;
};

const SETS = [
  { name: 'mud_forest', tiles: 3, depth: 0.03 },
  { name: 'brown_mud_leaves_01', tiles: 5, depth: 0.024 },
  { name: 'moss_wood', tiles: 7, depth: 0.014 },
  { name: 'river_small_rocks', tiles: 3, depth: 0.04 },
];
const SIZE = 2048;

async function pixels(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`The texture ${url} is missing (${answer.status}): it belongs in public/textures, docs/CREDITS.md names its source.`);
  const image = await createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none' });
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, SIZE, SIZE);
  image.close();
  return context.getImageData(0, 0, SIZE, SIZE).data;
}

// One array for each kind of map, because a shader may hold only 16 samplers.
async function stack(kind, colorSpace) {
  const data = new Uint8Array(SIZE * SIZE * 4 * SETS.length);
  await Promise.all(SETS.map(async (set, i) => data.set(await pixels(`./textures/${set.name}_${kind}.jpg`), i * SIZE * SIZE * 4)));
  const made = new DataArrayTexture(data, SIZE, SIZE, SETS.length);
  Object.assign(made, { format: RGBAFormat, colorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 16, needsUpdate: true });
  return made;
}

function heights(data) {
  return (u, v) => {
    const x = Math.floor((u - Math.floor(u)) * SIZE);
    const y = Math.floor((v - Math.floor(v)) * SIZE);
    return data[(y * SIZE + x) * 4] / 255 - 0.5;
  };
}

export function coverAt(x, z) {
  const smooth = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return {
    leaves: smooth(-0.15, 0.25, loopNoise(x, z, 13, 71) + loopNoise(x, z, 37, 72) * 0.4),
    stones: smooth(0.42, 0.62, loopNoise(x, z, 11, 73) + loopNoise(x, z, 41, 74) * 0.3),
    moss: mossAt(x, z),
  };
}

function lines(from, to, fine, step, edge) {
  const out = [];
  for (let k = fine[0]; k < fine[1]; k += step) out.push(k);
  let gap = step;
  for (let k = fine[1]; k < to; k += gap, gap = Math.min(edge, gap * 1.07)) out.push(k);
  gap = step * 1.07;
  for (let k = fine[0] - gap; k > from; k -= gap, gap = Math.min(edge, gap * 1.07)) out.unshift(k);
  return out;
}

export async function createGround() {
  const [colors, normals, arms, ...disps] = await Promise.all([
    stack('diff', SRGBColorSpace), stack('nor', NoColorSpace), stack('arm', NoColorSpace),
    ...SETS.map((set) => pixels(`./textures/${set.name}_disp.jpg`)),
  ]);
  const maps = SETS.map((set, i) => ({ ...set, height: heights(disps[i]), size: PERIOD / set.tiles }));

  const xs = lines(-22, 22, [-1.2, 1.2], 0.011, 0.9);
  const zs = lines(-48, 5, [-(PERIOD + 3), 1.2], 0.011, 0.6);
  const [nx, nz] = [xs.length, zs.length];
  const positions = new Float32Array(nx * nz * 3);
  const cover = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const [x, z] = [xs[i], zs[j]];
      const c = coverAt(x, z);
      const lift = (k) => maps[k].height(x / maps[k].size, -z / maps[k].size) * maps[k].depth;

      let relief = lift(0) * (1 - c.leaves) + lift(1) * c.leaves;
      relief = relief * (1 - c.moss) + lift(2) * c.moss;
      relief = relief * (1 - c.stones) + lift(3) * c.stones;
      positions.set([x, groundHeight(x, z) + relief - 0.006, z], (j * nx + i) * 3);
      cover.set([c.leaves, c.moss, c.stones], (j * nx + i) * 3);
    }
  }
  const indices = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let n = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      indices.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], n);
      n += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('cover', new BufferAttribute(cover, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  const has = attribute('cover', 'vec3');
  const layers = maps.map((set, i) => {
    const at = vec2(positionWorld.x.div(set.size), positionWorld.z.negate().div(set.size));
    const bump = texture(normals, at).depth(int(i)).xy.mul(2).sub(1);
    const arm = texture(arms, at).depth(int(i));
    return { color: texture(colors, at).depth(int(i)).rgb, bump: vec2(bump.x, bump.y.negate()), ao: arm.r, rough: arm.g };
  });
  const join = (a, b, t) => ({ color: mix(a.color, b.color, t), bump: mix(a.bump, b.bump, t), ao: mix(a.ao, b.ao, t), rough: mix(a.rough, b.rough, t) });
  const fine = texture(colors, vec2(positionWorld.x, positionWorld.z).mul(5.3)).depth(int(2)).rgb;
  const clumps = mx_noise_float(positionWorld.mul(55)).mul(0.45).add(mx_noise_float(positionWorld.mul(17)).mul(0.35)).add(1);
  const mossy = { ...layers[0], color: mix(mix(vec3(0.03, 0.055, 0.008), vec3(0.085, 0.11, 0.016), mx_noise_float(positionWorld.mul(7)).add(0.5)), vec3(0.06, 0.042, 0.016), smoothstep(0.05, 0.6, mx_noise_float(positionWorld.mul(12.5).add(31)))).mul(clumps).mul(fine.g.mul(3).add(0.55)), rough: float(1) };
  const ragged = mx_noise_float(positionWorld.mul(38)).mul(0.35);
  let surface = join(layers[0], layers[1], has.x);
  surface = join(surface, mossy, smoothstep(0.02, 1.1, has.y.add(ragged.mul(1.3))));
  surface = join(surface, layers[3], smoothstep(0.3, 0.7, has.z.add(ragged)));

  const material = new MeshStandardNodeMaterial();
  const contact = contactShade(positionWorld);
  const dark = mx_noise_float(positionWorld.mul(2.6)).mul(0.22).add(0.92);
  material.colorNode = surface.color.mul(dark).mul(contact.mul(0.45).add(0.55));
  material.roughnessNode = surface.rough.mul(0.5).add(0.5);
  material.aoNode = surface.ao.mul(contact);
  material.normalNode = inView(normalize(normalWorldGeometry.add(vec3(surface.bump.x, 0, surface.bump.y.negate()).mul(0.75))));
  material.positionNode = positionLocal.add(vec3(0, rise(positionLocal), 0));
  material.mrtNode = ownSpeed(positionWorld, positionWorld);

  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { receiveShadow: true, castShadow: true, frustumCulled: false });
  return mesh;
}
