import { cameraPosition, cameraViewMatrix, dot, float, length, mix, normalize, pow, saturate, screenSize, screenUV, smoothstep, uniform, vec2, vec3, vec4, viewportSharedTexture } from 'three/tsl';
import { sunWorld } from '../picture/frame.js';

export const inViewSpace = (way) => cameraViewMatrix.mul(vec4(way, 0)).xyz;

// Drawn from the picture behind it, because water has no colour of its own and a painted one reads as beads of paint.
export function createWater(sunColor) {
  const sun = uniform(sunColor.clone());
  // One for the drops and the ropes, so that the picture behind them is copied as seldom as possible.
  const behind = viewportSharedTexture(screenUV);

  return {
    seen(normal, lens, world) {
      const r = length(normal).min(1);
      const aspect = screenSize.x.div(screenSize.y);
      const uv = screenUV.sub(vec2(normal.x.div(aspect), normal.y.negate()).mul(lens)).clamp(0.001, 0.999);
      const back = behind.sample(uv).rgb;
      const sunHere = inViewSpace(sunWorld).xy;
      const towards = dot(normal.div(r.add(0.001)), sunHere.div(length(sunHere).add(0.001)));
      const view = normalize(world.sub(cameraPosition));
      const backlit = pow(saturate(dot(view, sunWorld)), float(3));
      const rim = smoothstep(0.4, 0.9, r).mul(smoothstep(1.05, 0.8, r));
      const bright = rim.mul(smoothstep(0.1, 1.0, towards)).mul(backlit.mul(0.5).add(0.14));
      const dark = smoothstep(0.45, 0.95, r).mul(smoothstep(0.6, -0.8, towards)).mul(0.65);
      // A little lighter inside, as the sky behind the eye is mirrored in every bulge.
      const body = smoothstep(0.0, 0.6, float(1).sub(r)).mul(0.02);
      return back.mul(1.12).add(body).mul(float(1).sub(dark))
        .add(mix(sun, vec3(0.7, 0.82, 1.0), 0.55).mul(bright))
        .add(vec3(0.3, 0.42, 0.55).mul(rim).mul(0.14));
    },
    // Too small to show a picture in it, a drop is a fleck of the light it gathers.
    fleck(world) {
      const view = normalize(world.sub(cameraPosition));
      const backlit = pow(saturate(dot(view, sunWorld)), float(3));
      return behind.sample(screenUV).rgb.mul(1.1).add(sun.mul(backlit.mul(0.9).add(0.12))).add(vec3(0.07, 0.1, 0.13));
    },
  };
}
