import { LinearFilter, RGBAFormat, RepeatWrapping, Storage3DTexture, UnsignedByteType } from 'three/webgpu';
import { Fn, Loop, float, floor, fract, globalId, hash, int, ivec3, min, mix, mod, textureStore, uint, vec3, vec4 } from 'three/tsl';

export const BILLOW_SIZE = 128;
export const LOBES = [4, 10, 25];
export const BILLOW_MEAN = [0.68, 0.68, 0.68, 0.5];

export function createBillows(renderer) {
  const map = new Storage3DTexture(BILLOW_SIZE, BILLOW_SIZE, BILLOW_SIZE);
  Object.assign(map, {
    format: RGBAFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter,
    wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping, generateMipmaps: false,
  });

  const chance = (c, salt) => hash(uint(c.x).add(uint(c.y).mul(157)).add(uint(c.z).mul(24649)).add(uint(salt * 3869893)));

  const billows = (at, cells, salt) => {
    const p = at.mul(cells).toVar();
    const base = floor(p).toVar();
    const nearest = float(4).toVar();
    Loop(27, ({ i }) => {
      const near = base.add(vec3(float(i.mod(int(3))), float(i.div(int(3)).mod(int(3))), float(i.div(int(9)))).sub(1)).toVar();
      const own = mod(near.add(cells), float(cells)).toVar();
      const gap = near.add(vec3(chance(own, salt), chance(own, salt + 1), chance(own, salt + 2))).sub(p).toVar();
      nearest.assign(min(nearest, gap.dot(gap)));
    });
    return nearest.oneMinus().max(0);
  };

  const smooth = (at, cells, salt) => {
    const p = at.mul(cells).toVar();
    const base = floor(p).toVar();
    const f = fract(p).toVar();
    const k = f.mul(f).mul(float(3).sub(f.mul(2))).toVar();
    const value = (x, y, z) => chance(mod(base.add(vec3(x, y, z)), float(cells)), salt);
    const face = (z) => mix(mix(value(0, 0, z), value(1, 0, z), k.x), mix(value(0, 1, z), value(1, 1, z), k.x), k.y);
    return mix(face(0), face(1), k.z);
  };

  const bake = Fn(() => {
    const at = vec3(globalId).add(0.5).div(BILLOW_SIZE).toVar();
    const soft = smooth(at, 6, 11).mul(0.55).add(smooth(at, 13, 12).mul(0.3)).add(smooth(at, 29, 13).mul(0.15));
    textureStore(map, ivec3(globalId), vec4(billows(at, LOBES[0], 1), billows(at, LOBES[1], 4), billows(at, LOBES[2], 7), soft)).toWriteOnly();
  })().compute([BILLOW_SIZE / 4, BILLOW_SIZE / 4, BILLOW_SIZE / 4], [4, 4, 4]);

  return { map, bake: () => renderer.compute(bake) };
}
