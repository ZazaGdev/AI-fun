import { BufferAttribute, BufferGeometry, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardNodeMaterial, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, Vector4 } from 'three/webgpu';
import { attribute, float, int, max, mix, mx_noise_float, normalize, normalWorldGeometry, positionWorld, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { ownSpeed } from '../picture/frame.js';
import { inView } from '../fur/strands.js';
import { fromThreeSides } from './triplanar.js';
import { wetAt } from './wet.js';
import { WATER } from './river-shape.js';
import { BED, groundHeight, mossAt, riverAt, trailAt } from './ground-height.js';
import { KINDS } from './layout.js';
import { noise2, smooth } from './noise.js';
import { END_U, offWay } from './path.js';

export const pawPrints = [uniform(new Vector4()), uniform(new Vector4())];

// One vector each because shaders take them whole: x, far z, near z, strength.
export const furrows = [uniform(new Vector4()), uniform(new Vector4())];

export function furrowAt(position) {
  let cut = float(0);
  for (const f of furrows) {
    const ragged = mx_noise_float(position.mul(31)).mul(0.008).add(mx_noise_float(position.mul(97)).mul(0.004));
    const across = position.x.sub(f.x).add(position.z.mul(17).sin().mul(0.006)).add(ragged);
    // This spacing and width, because it must match the claws of a spread paw.
    const torn = smoothstep(-0.55, 0.1, mx_noise_float(position.mul(vec3(19, 0, 8)))).mul(0.5).add(0.5);
    const lines = smoothstep(0.3, 0.98, across.mul((Math.PI * 2) / 0.056).cos()).mul(torn);
    const wide = smoothstep(0.145, 0.13, across.abs());
    const long = smoothstep(f.y.sub(0.03), f.y.add(0.05), position.z).mul(smoothstep(f.z.add(0.02), f.z.sub(0.04), position.z));
    cut = max(cut, lines.mul(wide).mul(long).mul(f.w));
  }
  return cut;
}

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

const SETS = ['mud_forest', 'forrest_ground_03', 'moss_wood', 'river_small_rocks', 'forest_ground_06'];
const METRES = [1.7, 1.25, 0.9, 1.9, 1.35];
const DEPTH = [0.022, 0.018, 0.014, 0.05, 0.018];
const SIZE = 1024;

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
  await Promise.all(SETS.map(async (set, i) => data.set(await pixels(`./textures/${set}_${kind}.webp`), i * SIZE * SIZE * 4)));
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

const bedUnder = (z, y) => (-z > END_U - 2.6 ? smooth(WATER + 0.12, WATER + 0.03, y) : 0);

export function coverAt(x, z, y = groundHeight(x, z)) {
  const trail = trailAt(x, z);
  const river = Math.max(riverAt(x, z), bedUnder(z, y));
  return {
    needles: smooth(-0.2, 0.25, noise2(x * 0.8, z * 0.8, 71) + noise2(x * 2.6, z * 2.6, 72) * 0.45) * (1 - bedUnder(z, y)),
    // None in the cave or before its mouth, because seen this low the scan's stones smear into a pale pattern.
    stones: Math.max(river, smooth(0.55, 0.75, noise2(x * 0.9, z * 0.9, 73) + noise2(x * 3.1, z * 3.1, 74) * 0.3) * (1 - trail) * 0.7 * smooth(6.5, 8.5, -z)),
    moss: mossAt(x, z) * (1 - river),
    trail: trail * (1 - river),
  };
}

function lines(from, to, fine, step, edge) {
  const out = [];
  for (let k = fine[0]; k < fine[1]; k += step) out.push(k);
  let gap = step;
  for (let k = fine[1]; k < to; k += gap, gap = Math.min(edge, gap * 1.06)) out.push(k);
  gap = step * 1.06;
  for (let k = fine[0] - gap; k > from; k -= gap, gap = Math.min(edge, gap * 1.06)) out.unshift(k);
  out.push(to);
  return out;
}

// Baked, because a screen pass cannot know what the crowns above keep from the sky.
function openness(x, z, shades) {
  let open = 1;
  for (const s of shades.get(`${Math.floor(x / 2)},${Math.floor(z / 2)}`) ?? []) {
    const far = Math.hypot(x - s.x, z - s.z) / s.reach;
    if (far < 1) open *= 1 - s.dark * (1 - smooth(0.35, 1, far));
  }
  return open;
}

function shadeMap(wood, things) {
  const map = new Map();
  const add = (x, z, reach, dark) => {
    for (let i = Math.floor((x - reach) / 2); i <= Math.floor((x + reach) / 2); i++) {
      for (let j = Math.floor((z - reach) / 2); j <= Math.floor((z + reach) / 2); j++) {
        const key = `${i},${j}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push({ x, z, reach, dark });
      }
    }
  };
  for (const tree of [...wood.near, ...wood.far, ...wood.young]) {
    add(tree.x, tree.z, tree.radius * 2.3, 0.75);
    add(tree.x, tree.z, 1 + 2.6 * tree.size, 0.3);
  }
  for (const pole of wood.poles) add(pole.x, pole.z, pole.radius * 2.5, 0.6);
  for (const thing of things) {
    const k = KINDS[thing.kind];
    if (thing.kind === 'cone' || thing.kind === 'grass') continue;
    add(thing.x, thing.z, k.reach * thing.size * (k.soft ? 0.7 : 0.85), k.soft ? 0.35 : 0.6);
  }
  return map;
}

export async function createGround(wood, things, rock) {
  const [colors, normals, arms, ...disps] = await Promise.all([
    stack('diff', SRGBColorSpace), stack('nor', NoColorSpace), stack('arm', NoColorSpace),
    ...SETS.map((set) => pixels(`./textures/${set}_disp.webp`)),
  ]);
  const maps = disps.map(heights);
  const shades = shadeMap(wood, things);

  const xs = lines(-75, 75, [-2, 2], 0.022, 1.3);
  const zs = lines(-150, 16, [-20.5, 1.4], 0.022, 1.3);
  const [nx, nz] = [xs.length, zs.length];
  const positions = new Float32Array(nx * nz * 3);
  const cover = new Float32Array(nx * nz * 4);
  const sky = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const [x, z] = [xs[i], zs[j]];
      const n = j * nx + i;
      const close = offWay(x, z) < 6;
      const height = groundHeight(x, z);
      const c = close ? coverAt(x, z, height) : { needles: smooth(-0.2, 0.3, noise2(x * 0.4, z * 0.4, 71)), stones: Math.max(riverAt(x, z), bedUnder(z, height)), moss: smooth(-0.2, 0.5, noise2(x * 0.5, z * 0.5, 75)), trail: 0 };
      let relief = 0;
      if (close) {
        const lift = (k) => maps[k](x / METRES[k], -z / METRES[k]) * DEPTH[k];
        relief = lift(0) * (1 - c.needles) + lift(1) * c.needles;
        relief += (lift(2) - relief) * c.moss;
        relief += (lift(3) - relief) * c.stones;
        relief += (lift(4) - relief) * c.trail;
      }
      positions.set([x, height + relief - 0.006, z], n * 3);
      cover.set([c.needles, c.moss, c.stones, c.trail], n * 4);
      sky[n] = openness(x, z, shades);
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
  geometry.setAttribute('cover', new BufferAttribute(cover, 4));
  geometry.setAttribute('open', new BufferAttribute(sky, 1));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();

  const has = attribute('cover', 'vec4');
  const layers = SETS.map((set, i) => {
    const turn = i * 1.3;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const flat = vec2(positionWorld.x, positionWorld.z.negate());
    const at = vec2(flat.x.mul(c).sub(flat.y.mul(s)), flat.x.mul(s).add(flat.y.mul(c))).div(METRES[i]);
    const map = texture(normals, at).depth(int(i)).xy.mul(2).sub(1);
    const bump = vec2(map.x.mul(c).add(map.y.mul(s)), map.y.mul(c).sub(map.x.mul(s)));
    const arm = texture(arms, at).depth(int(i));
    return { color: texture(colors, at).depth(int(i)).rgb, bump: vec2(bump.x, bump.y.negate()), ao: arm.r, rough: arm.g };
  });
  const join = (a, b, t) => ({ color: mix(a.color, b.color, t), bump: mix(a.bump, b.bump, t), ao: mix(a.ao, b.ao, t), rough: mix(a.rough, b.rough, t) });
  const fine = texture(colors, vec2(positionWorld.x, positionWorld.z).mul(5.3)).depth(int(2)).rgb;
  const clumps = mx_noise_float(positionWorld.mul(55)).mul(0.45).add(mx_noise_float(positionWorld.mul(17)).mul(0.35)).add(1);
  const pale = mix(vec3(0.028, 0.06, 0.012), vec3(0.078, 0.102, 0.016), smoothstep(-0.3, 0.4, mx_noise_float(positionWorld.mul(5.5))));
  const green = mix(pale, vec3(0.012, 0.026, 0.009), smoothstep(-0.05, 0.4, mx_noise_float(positionWorld.mul(13).add(7))));
  // Needles, earth and bare patches, so that no smooth green surface is left.
  const strewnOn = smoothstep(0.02, 0.45, mx_noise_float(positionWorld.mul(9).add(31)).add(mx_noise_float(positionWorld.mul(37)).mul(0.5)));
  const earth = smoothstep(0.2, 0.5, mx_noise_float(positionWorld.mul(2.6).add(53)).add(mx_noise_float(positionWorld.mul(11)).mul(0.4)));
  const speckle = mx_noise_float(positionWorld.mul(170)).mul(0.9).add(1).max(0.2);
  // Closed round the bed, because blotches of earth a hand from the eye read as stains.
  const bed = smoothstep(1.7, 0.9, positionWorld.xz.sub(vec2(BED.x, BED.z)).length().add(mx_noise_float(positionWorld.mul(3.3)).mul(0.3)));
  const carpet = mix(green.mul(clumps).mul(speckle).mul(fine.g.mul(3).add(0.55)), layers[1].color.mul(vec3(0.5, 0.38, 0.23)), strewnOn.mul(float(1).sub(bed.mul(0.93))));
  const cushion = vec2(mx_noise_float(positionWorld.mul(19)), mx_noise_float(positionWorld.mul(19).add(41))).add(vec2(mx_noise_float(positionWorld.mul(61)), mx_noise_float(positionWorld.mul(61).add(5))).mul(0.6));
  const mossy = { ...layers[2], color: mix(carpet, layers[0].color.mul(0.75), earth.mul(float(1).sub(bed))), bump: cushion.mul(0.75), rough: float(1) };
  const needles = { ...layers[1], color: layers[1].color.mul(vec3(0.27, 0.215, 0.15)) };
  const litter = { ...layers[0], color: layers[0].color.mul(vec3(0.98, 0.98, 1.04)) };
  const trodden = { ...layers[4], color: layers[4].color.mul(vec3(0.82, 0.76, 0.72)).add(layers[1].color.mul(vec3(0.075, 0.05, 0.032))), rough: layers[4].rough.mul(0.8) };
  const ragged = mx_noise_float(positionWorld.mul(38)).mul(0.35).add(mx_noise_float(positionWorld.mul(9)).mul(0.25));
  let surface = join(litter, needles, smoothstep(0.15, 0.85, has.x.add(ragged)));
  surface = join(surface, mossy, smoothstep(0.1, 0.9, has.y.add(ragged.mul(1.2))));
  surface = join(surface, { ...layers[3], color: layers[3].color.mul(0.6) }, smoothstep(0.3, 0.7, has.z.add(ragged)));
  surface = join(surface, trodden, smoothstep(0.2, 0.9, has.w.add(ragged.mul(0.8))));

  const material = new MeshStandardNodeMaterial();
  const contact = contactShade(positionWorld);
  const open = attribute('open', 'float');
  const patches = mx_noise_float(positionWorld.mul(1.7)).mul(0.3).add(mx_noise_float(positionWorld.mul(0.43)).mul(0.25)).add(0.95);
  const wet = wetAt();
  const grown = surface.color.mul(patches).mul(contact.mul(0.45).add(0.55)).mul(open.mul(0.45).add(0.55)).mul(float(1).sub(wet.mul(0.5)));
  // Torn open to the wet soil, because a shade of green alone is not seen as a furrow.
  const soil = vec3(0.026, 0.015, 0.007).mul(mx_noise_float(positionWorld.mul(140)).mul(0.9).add(1));
  // Steep ground by the river is rock, because bare earth would not stand over falling water.
  const stone = fromThreeSides(rock.colors, rock.normals, 1.6, 1.4);
  const beside = smoothstep(END_U - 2, END_U, positionWorld.z.negate()).mul(smoothstep(19, 13, positionWorld.x.abs())).mul(smoothstep(END_U + 70, END_U + 45, positionWorld.z.negate()));
  const steep = smoothstep(0.93, 0.7, normalWorldGeometry.y.add(mx_noise_float(positionWorld.mul(1.7)).mul(0.12))).mul(smoothstep(WATER, WATER + 0.12, positionWorld.y));
  // Below the lip everything is rock, because pebbles heaped up the bank stood there as grey cones.
  const under = smoothstep(-0.56, -0.8, positionWorld.y);
  const rocky = max(steep, under).mul(beside);
  const mossed = smoothstep(0.05, 0.5, mx_noise_float(positionWorld.mul(1.3)).add(mx_noise_float(positionWorld.mul(7)).mul(0.5)));
  const stony = mix(stone.color.mul(vec3(0.27, 0.27, 0.24)), vec3(0.028, 0.044, 0.014).mul(speckle), mossed.mul(0.75)).mul(float(1).sub(wet.mul(0.3)));
  material.colorNode = mix(mix(grown, soil, furrowAt(positionWorld).mul(0.92)), stony, rocky);
  material.roughnessNode = mix(surface.rough.mul(0.5).add(0.5).mul(float(1).sub(wet.mul(0.45))), mix(float(0.3), float(0.85), mossed), rocky);
  material.aoNode = surface.ao.mul(contact).mul(open.mul(0.45).add(0.55));
  material.normalNode = inView(normalize(mix(normalize(normalWorldGeometry.add(vec3(surface.bump.x, 0, surface.bump.y.negate()).mul(0.9))), stone.normal, rocky)));
  material.mrtNode = ownSpeed(positionWorld, positionWorld);

  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { receiveShadow: true, castShadow: true, frustumCulled: false });
  return mesh;
}
