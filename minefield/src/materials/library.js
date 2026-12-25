import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';
import { int, texture, vec2 } from 'three/tsl';

const files = import.meta.glob('../assets/*_{diff,nor,arm}.jpg', { eager: true, query: '?url', import: 'default' });

// All sets sit in three texture arrays, because one shader may hold only 16 samplers.
export const LAYERS = ['sparse_grass', 'farm_soil', 'brown_mud_03', 'excavated_soil_wall', 'rusty_metal_02', 'weathered_planks'];
export const [MAT, CRUMB, MUD, WALL, RUST, PLANKS] = LAYERS.map((_, i) => i);
const SIZE = 1024;

async function pixels(name, kind) {
  const url = files[`../assets/${name}_${kind}.jpg`];
  if (!url) throw new Error(`The texture ${name}_${kind}.jpg is missing: it belongs in src/assets, docs/CREDITS.md names its source.`);
  const answer = await fetch(url);
  const image = await createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none' });
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, SIZE, SIZE);
  image.close();
  return context.getImageData(0, 0, SIZE, SIZE).data;
}

async function stack(kind, colorSpace) {
  const data = new Uint8Array(SIZE * SIZE * 4 * LAYERS.length);
  await Promise.all(LAYERS.map(async (name, i) => data.set(await pixels(name, kind), i * SIZE * SIZE * 4)));
  const made = new DataArrayTexture(data, SIZE, SIZE, LAYERS.length);
  Object.assign(made, { format: RGBAFormat, colorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return made;
}

export async function loadLibrary() {
  const [color, normal, arm] = await Promise.all([stack('diff', SRGBColorSpace), stack('nor', NoColorSpace), stack('arm', NoColorSpace)]);
  return {
    layer(index, uv, size) {
      const at = uv.div(size);
      const bump = texture(normal, at).depth(int(index)).xy.mul(2).sub(1);
      const surface = texture(arm, at).depth(int(index));
      return { color: texture(color, at).depth(int(index)).rgb, slope: vec2(bump.x, bump.y), ao: surface.r, rough: surface.g };
    },
  };
}
