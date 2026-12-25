import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import { float, mix, smoothstep, texture, vec2, vec3 } from 'three/tsl';

export const DUST = { x0: 40, z0: -256, size: 512, width: 512 };
export const DUST_COLOR = vec3(0.2, 0.17, 0.135);
const SCORCH_COLOR = vec3(0.018, 0.015, 0.013);

export function createDustMap() {
  const data = new Uint8Array(DUST.width * DUST.width * 4);
  const map = new DataTexture(data, DUST.width, DUST.width, RGBAFormat, UnsignedByteType);
  Object.assign(map, { magFilter: LinearFilter, minFilter: LinearFilter, needsUpdate: true });
  return { map, data };
}

export const dustUv = (xz) => xz.sub(vec2(DUST.x0, DUST.z0)).div(DUST.size);

// One function for ground, walls, cars and leaves, so that their dust meets at the same place.
export function dusted({ dust }, { p, n, color, rough, hold = 1 }) {
  const marks = texture(dust.map, dustUv(p.xz), 0).toVar();
  const lying = smoothstep(0.1, 0.9, n.y).mul(0.75).add(0.25);
  const dirt = marks.r.mul(lying).mul(hold).saturate().toVar();
  const burnt = marks.g.mul(hold).saturate().toVar();
  return {
    dirt, burnt,
    color: mix(mix(color, DUST_COLOR, dirt), SCORCH_COLOR, burnt.mul(0.85)),
    rough: mix(mix(rough, float(0.95), dirt), float(0.8), burnt.mul(0.6)),
  };
}
