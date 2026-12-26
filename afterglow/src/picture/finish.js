import { ShaderMaterial, Vector2, Vector3 } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { colourOf } from './build.js';
import { PALETTE } from './colours.js';
import { WARN } from './warnings.js';

const fragment = `
precision highp float;
uniform sampler2D tScene;
uniform float uExposure;
uniform float uCold;
uniform float uSide;
uniform vec2 uSize;
uniform float uPixel;
uniform int uRounds;
uniform vec3 uOrange;
uniform vec3 uMarkInk;
uniform vec3 uMarks[${WARN.most}];
uniform int uMarkCount;
varying vec2 vUv;

vec3 neutral(vec3 color) {
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < 0.8) return color;
  float d = 0.2;
  float newPeak = 1.0 - d * d / (peak + d - 0.8);
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / (0.12 * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), g);
}

// The rounds left, as ticks under the dot, a ring when the gun is empty, and nothing without a gun.
float ticks(vec2 p, out float rim) {
  float d = 1e5;
  if (uRounds == 0) d = abs(length(p - vec2(0.0, -15.0)) - 4.6) - 0.9;
  for (int i = 0; i < 4; i++) {
    if (i >= uRounds) break;
    vec2 q = abs(p - vec2((float(i) - float(uRounds - 1) * 0.5) * 5.6, -15.0)) - vec2(1.1, 4.0);
    d = min(d, max(q.x, q.y));
  }
  rim = 1.0 - smoothstep(0.6, 1.6, d);
  return 1.0 - smoothstep(-0.35, 0.35, d);
}

vec3 wedges(vec3 c, vec2 p) {
  vec2 inner = uSize * 0.5 / uPixel - 12.0;
  for (int i = 0; i < ${WARN.most}; i++) {
    if (i >= uMarkCount) break;
    vec2 way = uMarks[i].xy;
    float strength = uMarks[i].z;
    vec2 q = p - way * min(inner.x / max(abs(way.x), 1e-4), inner.y / max(abs(way.y), 1e-4));
    float u = dot(q, way);
    float v = abs(dot(q, vec2(-way.y, way.x)));
    float deep = 18.0 + 24.0 * strength;
    float wide = 18.0 + 30.0 * strength;
    float d = max(-u - deep, (v * deep + u * wide) / length(vec2(deep, wide)));
    c = mix(c, vec3(1.0), (1.0 - smoothstep(1.5, 3.0, d)) * (0.45 + 0.45 * strength));
    c = mix(c, uMarkInk, (1.0 - smoothstep(-0.6, 0.6, d)) * (0.55 + 0.45 * strength));
  }
  return c;
}

void main() {
  vec3 c = neutral(max(texture2D(tScene, vUv).rgb, 0.0) * uExposure);
  vec2 off = vUv - 0.5;
  c *= 1.0 - dot(off, off) * 0.14;

  if (uCold > 0.0) {
    float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, vec3(pow(grey, 1.15)) * vec3(0.94, 0.97, 1.02), smoothstep(0.15, 0.85, uCold) * 0.92);
    float flash = smoothstep(0.0, 0.14, uCold) * (1.0 - smoothstep(0.22, 0.75, uCold));
    float side = smoothstep(-0.75, 0.6, off.x * 2.0 * uSide);
    float amount = flash * mix(0.4, 0.93, side);
    c = mix(c, mix(uOrange, vec3(1.0, 0.82, 0.66), 0.28 - side * 0.2), amount);
  }

  c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  c += (a - 0.5) / 255.0;
  c = wedges(c, (gl_FragCoord.xy - uSize * 0.5) / uPixel);

  if (uRounds >= 0) {
    float rim;
    float ink = ticks((gl_FragCoord.xy - uSize * 0.5) / uPixel, rim);
    c = mix(c, vec3(1.0), rim * 0.75);
    c = mix(c, vec3(0.078, 0.09, 0.11), ink);
  }
  gl_FragColor = vec4(c, 1.0);
}
`;

export function createFinish() {
  const material = new ShaderMaterial({
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: fragment,
    uniforms: {
      tScene: { value: null }, uExposure: { value: 1 }, uCold: { value: 0 }, uSide: { value: 1 }, uSize: { value: new Vector2(1, 1) },
      uPixel: { value: 1 }, uRounds: { value: -1 }, uOrange: { value: colourOf(PALETTE.orange) },
      // Mixed in after the picture is turned into the screen's colour space, so it must be given in that one.
      uMarkInk: { value: colourOf(PALETTE.orange).clone().convertLinearToSRGB() },
      uMarks: { value: Array.from({ length: WARN.most }, () => new Vector3()) }, uMarkCount: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  return {
    uniforms: material.uniforms,
    warn(marks) {
      marks.forEach((mark, i) => material.uniforms.uMarks.value[i].set(mark.x, mark.y, mark.strength));
      material.uniforms.uMarkCount.value = marks.length;
    },
    render(renderer, texture) {
      material.uniforms.tScene.value = texture;
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
  };
}
