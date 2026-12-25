import { DataTexture, DataUtils, HalfFloatType, LinearFilter, NearestFilter, RGBAFormat, RedFormat, UnsignedByteType } from 'three/webgpu';
import { cameraPosition, dot, float, floor, fract, max, mix, normalize, select, sin, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { GONE_REACH } from '../blast/strike.js';
import { HIT } from '../ground/height.js';
import { hash2 } from '../ground/noise.js';

export const LAMP_MAP = { x0: -20, z0: -212, wide: 440, deep: 424, texel: 0.4, high: 4.5 };
export const LAMP_COLOR = vec3(1.0, 0.56, 0.23);

export const lampUv = (xz) => xz.sub(vec2(LAMP_MAP.x0, LAMP_MAP.z0)).div(vec2(LAMP_MAP.wide, LAMP_MAP.deep));

const HOUSE_TEXEL = 2;
// Lamps further out stay lit, because the front is too weak there to break them.
export const DARK_REACH = 330;
// One speed for every place, because the shader has no table of arrivals and the front is near this where lamps still flicker.
const PASSING = 360;

// Which house stands at each place, so that all windows of one house flicker and go out together.
export function houseLots(buildings) {
  const [width, height] = [Math.ceil(LAMP_MAP.wide / HOUSE_TEXEL), Math.ceil(LAMP_MAP.deep / HOUSE_TEXEL)];
  const data = new Uint8Array(width * height);
  const margin = 1.4;
  for (const b of buildings) {
    const lot = 1 + Math.floor(hash2(b.id, 7) * 254);
    const [i0, i1] = [b.x0 - margin, b.x1 + margin].map((x) => Math.floor((x - LAMP_MAP.x0) / HOUSE_TEXEL));
    const [j0, j1] = [b.z0 - margin, b.z1 + margin].map((z) => Math.floor((z - LAMP_MAP.z0) / HOUSE_TEXEL));
    for (let j = Math.max(0, j0); j <= Math.min(height - 1, j1); j++) {
      for (let i = Math.max(0, i0); i <= Math.min(width - 1, i1); i++) data[j * width + i] = lot;
    }
  }
  return { data, width, height };
}

export function createLampField({ data, width, height }, strike, buildings = []) {
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = DataUtils.toHalfFloat(data[i]);
  const map = new DataTexture(half, width, height, RGBAFormat, HalfFloatType);
  Object.assign(map, { magFilter: LinearFilter, minFilter: LinearFilter, needsUpdate: true });
  const lots = houseLots(buildings);
  const houses = new DataTexture(lots.data, lots.width, lots.height, RedFormat, UnsignedByteType);
  Object.assign(houses, { magFilter: NearestFilter, minFilter: NearestFilter, needsUpdate: true });

  const on = (at) => {
    const away = at.sub(vec2(HIT.x, HIT.z)).length();
    const house = texture(houses, lampUv(at), 0).r;
    // Outside every footprint the place itself decides, because a street lamp belongs to no house.
    const loose = fract(sin(at.div(8).floor().dot(vec2(12.9898, 78.233))).mul(43758.5453));
    const lot = select(house.greaterThan(0), house, loose);
    // No flicker near the hit, because a lamp that is thrown away must not leave a blinking pool.
    const long = step(lot, 0.333).mul(fract(lot.mul(37.7)).mul(0.4).add(0.1)).mul(step(GONE_REACH + 12, away));
    const passed = strike.front.sub(away).div(PASSING);
    // By the time and not by the picture, so that it is the same at every pace.
    const beat = step(0.45, fract(sin(floor(strike.since.mul(22).add(lot.mul(91))).mul(12.9898)).mul(43758.5453)));
    const reached = step(away, strike.front.min(DARK_REACH));
    return float(1).sub(reached).add(reached.mul(step(passed, long)).mul(beat));
  };
  const fill = (values) => {
    const held = map.image.data;
    for (let i = 0; i < values.length; i++) held[i] = values[i] ? DataUtils.toHalfFloat(values[i]) : 0;
    map.needsUpdate = true;
  };
  return { map, on, fill };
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
  // At the lamp's place and not at the surface, so that a pool goes out with its lamp.
  const strength = seen.x.mul(low.div(near)).mul(hood).mul(smoothstep(-0.6, 0.5, rise)).mul(lamps.on(p.xz.add(seen.yz))).toVar();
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
