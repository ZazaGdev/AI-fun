import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three/webgpu';
import { cameraPosition, dot, float, max, mix, normalize, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { HIT } from '../ground/height.js';

export const LAMP_MAP = { x0: -20, z0: -212, wide: 440, deep: 424, texel: 0.4, high: 4.5 };
export const LAMP_COLOR = vec3(1.0, 0.56, 0.23);

export const lampUv = (xz) => xz.sub(vec2(LAMP_MAP.x0, LAMP_MAP.z0)).div(vec2(LAMP_MAP.wide, LAMP_MAP.deep));

export function createLampField({ data, width, height }) {
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = DataUtils.toHalfFloat(data[i]);
  const map = new DataTexture(half, width, height, RGBAFormat, HalfFloatType);
  Object.assign(map, { magFilter: LinearFilter, minFilter: LinearFilter, needsUpdate: true });
  const dark = uniform(0);
  const on = (xz) => step(dark, xz.sub(vec2(HIT.x, HIT.z)).length());
  const fill = (values) => {
    const held = map.image.data;
    for (let i = 0; i < values.length; i++) held[i] = values[i] ? DataUtils.toHalfFloat(values[i]) : 0;
    map.needsUpdate = true;
  };
  return { map, dark, on, fill };
}

export function lampLight({ lamps }, p, n) {
  // Read a little in front of a wall, because the texels inside a house hold nothing.
  const seen = texture(lamps.map, lampUv(p.xz.add(n.xz.mul(0.45))), 0).toVar();
  const flat = seen.yz.dot(seen.yz).toVar();
  const rise = seen.w.sub(p.y).toVar();
  const low = flat.add(LAMP_MAP.high ** 2);
  const near = flat.add(rise.mul(rise)).max(9);
  const toward = normalize(vec3(seen.y, rise, seen.z)).toVar();
  // A street lantern is hooded, so little of its light leaves it sideways.
  const hood = mix(float(0.12), float(1), smoothstep(0.25, 0.92, rise.div(near.sqrt())));
  const strength = seen.x.mul(low.div(near)).mul(hood).mul(smoothstep(-0.6, 0.5, rise)).mul(lamps.on(p.xz)).toVar();
  return { strength, toward, irradiance: LAMP_COLOR.mul(strength.mul(max(0, dot(n, toward)).add(0.06))) };
}

export function lampGlint(light, p, n, rough) {
  const eye = normalize(cameraPosition.sub(p));
  const half = normalize(eye.add(light.toward));
  const gloss = float(2).div(rough.mul(rough).mul(rough).mul(rough).add(0.002)).min(900);
  const sharp = max(0, dot(n, half)).pow(gloss).mul(gloss.add(2)).div(8);
  const grazing = float(1).sub(max(0, dot(eye, half))).pow(5).mul(0.96).add(0.04);
  return LAMP_COLOR.mul(light.strength.mul(sharp.min(40)).mul(grazing));
}
