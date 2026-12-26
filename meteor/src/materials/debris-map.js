import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping } from 'three/webgpu';
import { pixels } from './library.js';

export const DEBRIS_WIDE = 3.2;
export const [KINDS, SLOPES, HEIGHTS] = [0, 1, 2];
const NAMES = ['debris_kind', 'debris_slope', 'debris_height'];
const SIZE = 1024;

// One array for the three, because a shader may hold only 16 samplers.
export async function loadDebris() {
  const data = new Uint8Array(SIZE * SIZE * 4 * NAMES.length);
  await Promise.all(NAMES.map(async (name, i) => data.set(await pixels(`./textures/${name}.avif`), i * SIZE * SIZE * 4)));
  const made = new DataArrayTexture(data, SIZE, SIZE, NAMES.length);
  Object.assign(made, { format: RGBAFormat, colorSpace: NoColorSpace, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return made;
}
