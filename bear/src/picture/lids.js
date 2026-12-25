import { exp, float, fract, mix, mx_noise_float, screenUV, smoothstep, uniform, vec2, vec3 } from 'three/tsl';

export const lids = uniform(0);
export const mist = uniform(0);
export const mistAge = uniform(0);

// Screen space, because the lids turn with the head.
export function throughLids(color) {
  const x = screenUV.x.sub(0.5);
  const y = screenUV.y;
  const bow = x.mul(x).mul(4);
  const ragged = mx_noise_float(vec2(x.mul(9), 1)).mul(0.012);
  // Lids meet at the corners first, so the opening stays an almond while it shuts.
  const arch = float(1).sub(lids).mul(0.2).add(0.07);
  const top = mix(float(-0.46), float(0.54), lids).add(bow.mul(arch)).add(ragged);
  const low = mix(float(1.38), float(0.53), lids.pow(1.2)).sub(bow.mul(arch.mul(0.75))).sub(ragged);
  const upper = smoothstep(top.add(0.11), top.sub(0.07), y);
  const lower = smoothstep(low.sub(0.09), low.add(0.07), y);
  // Leaning and curled, because straight upright hairs read as a bar code.
  const down = y.sub(top).max(0);
  const lean = x.sub(down.mul(x.mul(2.2))).sub(down.mul(down).mul(x.sign()).mul(2.5));
  const stroke = mx_noise_float(vec2(lean.mul(150), down.mul(7).add(2))).mul(0.8).add(mx_noise_float(vec2(lean.mul(61), down.mul(3))).mul(0.6));
  const reach = mx_noise_float(vec2(x.mul(43), 7)).mul(0.05).add(0.09);
  const lash = smoothstep(0.08, 0.6, stroke).mul(smoothstep(reach, reach.mul(0.2), y.sub(top))).mul(0.55).mul(smoothstep(0.02, 0.2, lids));
  const shut = upper.max(lower);
  // Never black, because light comes through the skin of a lid.
  const flesh = vec3(0.022, 0.006, 0.003).mul(mx_noise_float(screenUV.mul(vec2(7, 11))).mul(0.3).add(1)).mul(float(1).sub(lids.mul(0.55)));
  const lidded = mix(color.mul(float(1).sub(lash)), flesh, shut);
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
