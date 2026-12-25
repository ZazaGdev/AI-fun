import { exp, float, fract, mix, mx_noise_float, screenUV, smoothstep, uniform, vec2, vec3 } from 'three/tsl';

export const lids = uniform(0);
export const mist = uniform(0);
export const mistAge = uniform(0);

// Screen space, because the lids turn with the head.
export function throughLids(color) {
  const x = screenUV.x.sub(0.5);
  const y = screenUV.y;
  const bow = x.mul(x).mul(4);
  // Lids meet at the corners first, so the opening stays an almond while it shuts.
  const arch = float(1).sub(lids).mul(0.2).add(0.07);
  const top = mix(float(-0.46), float(0.54), lids).add(bow.mul(arch));
  const low = mix(float(1.38), float(0.53), lids.pow(1.2)).sub(bow.mul(arch.mul(0.75)));
  // No lashes, because at this size they read as scratches on the picture.
  const upper = smoothstep(top.add(0.16), top.sub(0.12), y);
  const lower = smoothstep(low.sub(0.14), low.add(0.12), y);
  // Never black, because light comes through the skin of a lid.
  const flesh = vec3(0.022, 0.006, 0.003).mul(mx_noise_float(screenUV.mul(vec2(7, 11))).mul(0.3).add(1)).mul(float(1).sub(lids.mul(0.55)));
  const lidded = mix(color, flesh, upper.max(lower));
  return mix(lidded, flesh, smoothstep(0.93, 1, lids));
}

export function breathMist(color) {
  const at = screenUV.sub(vec2(0.5, float(0.9).sub(mistAge.mul(0.3))));
  const wide = mistAge.mul(0.2).add(0.09);
  const cloud = exp(at.x.mul(at.x).div(wide.mul(wide)).add(at.y.mul(at.y).div(wide.mul(wide).mul(0.45))).negate());
  const p = vec2(screenUV.x.mul(1.78), screenUV.y.add(mistAge.mul(0.2)));
  const curl = mx_noise_float(p.mul(9)).mul(0.6).add(mx_noise_float(p.mul(23).add(fract(mistAge))).mul(0.35)).add(0.55).clamp(0, 1.4);
  const amount = cloud.mul(curl).mul(mist).mul(float(1).sub(mistAge.mul(0.55))).mul(0.3);
  return mix(color, vec3(0.6, 0.66, 0.72), amount);
}
