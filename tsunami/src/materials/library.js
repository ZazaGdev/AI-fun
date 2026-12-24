import { DataArrayTexture, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';
import { Fn, int, mix, smoothstep, texture, vec2, vec3 } from 'three/tsl';

// All sets sit in three texture arrays, because one shader may hold only 16 samplers and the ground alone needs six sets.
export const LAYERS = ['coast_sand_01', 'damp_beach_sand', 'low_tide_rocks', 'worn_asphalt', 'concrete_pavement', 'plastered_wall', 'concrete_wall_004', 'brown_mud_02',
  'clay_roof_tiles_02', 'corrugated_iron_02', 'rusty_painted_metal', 'red_brick_plaster_patch_02', 'weathered_planks', 'damaged_plaster'];
export const [SAND, DAMP, ROCKS, ASPHALT, PAVING, PLASTER, CONCRETE, MUD, TILES, SHEET, RUST, BRICK, PLANKS, WORN] = LAYERS.map((_, i) => i);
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

async function stack(kind, colorSpace) {
  const data = new Uint8Array(SIZE * SIZE * 4 * LAYERS.length);
  await Promise.all(LAYERS.map(async (name, i) => data.set(await pixels(`/textures/${name}_${kind}.jpg`), i * SIZE * SIZE * 4)));
  const made = new DataArrayTexture(data, SIZE, SIZE, LAYERS.length);
  Object.assign(made, { format: RGBAFormat, colorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  made.userData.means = LAYERS.map((_, i) => {
    const sum = [0, 0, 0];
    for (let k = 0; k < SIZE * SIZE; k += 97) for (let c = 0; c < 3; c++) sum[c] += (data[(i * SIZE * SIZE + k) * 4 + c] / 255) ** 2.2;
    return sum.map((v) => (v * 97) / (SIZE * SIZE));
  });
  made.magFilter = 1006;
  return made;
}

export async function loadLibrary() {
  const [color, normal, arm] = await Promise.all([stack('diff', SRGBColorSpace), stack('nor', NoColorSpace), stack('arm', NoColorSpace)]);
  const layer = (index, uv, size) => {
    const at = uv.div(size);
    const bump = texture(normal, at).depth(int(index)).xy.mul(2).sub(1);
    const surface = texture(arm, at).depth(int(index));
    return { color: texture(color, at).depth(int(index)).rgb, slope: vec2(bump.x, bump.y.negate()).negate(), ao: surface.r, rough: surface.g };
  };
  return { layer, means: color.userData.means };
}

export const blend = (a, b, t) => ({ color: mix(a.color, b.color, t), slope: mix(a.slope, b.slope, t), ao: mix(a.ao, b.ao, t), rough: mix(a.rough, b.rough, t) });

/** The same surface twice, turned and in another size, so that the eye finds no repeat. */
export const broken = (library, index, uv, size, where) => {
  const turned = vec2(uv.x.mul(0.8).sub(uv.y.mul(0.6)), uv.x.mul(0.6).add(uv.y.mul(0.8))).add(17.3);
  const other = library.layer(index, turned, size * 1.7);
  other.slope = vec2(other.slope.x.mul(0.8).add(other.slope.y.mul(0.6)), other.slope.y.mul(0.8).sub(other.slope.x.mul(0.6)));
  return blend(library.layer(index, uv, size), other, where);
};

export const soak = Fn(([color, wet]) => mix(color, color.mul(color.mul(0.55).add(0.3)), wet));

export const MUD_COLOR = vec3(0.115, 0.088, 0.058);
