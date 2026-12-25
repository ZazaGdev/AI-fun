import { HalfFloatType } from 'three/webgpu';
import { float, mix, rtt, smoothstep, uniform, vec4 } from 'three/tsl';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';

// Near things go soft more slowly than far ones, because the paw has to keep its hair when the eye looks past it.
const FAR = 0.6;
const NEAR = 0.1;

// Two smooth blurs and not the addon's depth of field, whose scattered samples crack moss and rock into a mosaic.
export function createFocus(color, viewZ) {
  const distance = uniform(1);
  const strength = uniform(1);
  const away = viewZ.negate().max(0.05);
  const off = float(1).div(distance).sub(float(1).div(away));
  const soft = off.mul(FAR).max(off.mul(-NEAR)).mul(strength).clamp(0, 1);

  // Weighed by its own blur, so that what is sharp does not bleed into what is soft behind it.
  const weight = soft.mul(3).clamp(0.03, 1);
  const weighed = rtt(vec4(color.rgb.max(0).mul(weight), weight), null, null, { type: HalfFloatType });
  weighed.setResolutionScale(0.5);
  const half = gaussianBlur(weighed, null, 2);
  const quarter = gaussianBlur(half.getTextureNode(), null, 3, { resolutionScale: 0.5 });
  const of = (blurred) => blurred.rgb.div(blurred.a.max(0.0001));
  const little = mix(color.rgb, of(half), smoothstep(0, 0.45, soft));

  return {
    node: vec4(mix(little, of(quarter), smoothstep(0.45, 1, soft)), 1),
    set({ distance: far, strength: much }) {
      distance.value = far;
      strength.value = much;
    },
  };
}
