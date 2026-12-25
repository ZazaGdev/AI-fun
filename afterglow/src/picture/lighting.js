import { Vector3, Vector4 } from 'three';
import { SHADOW_GLSL } from './shadow.js';
import { MOST_LINES, PIECES } from './trails.js';

export const MOST_POINTS = 14;
export const LINE_GAIN = 0.42;

const vectors = (count) => Array.from({ length: count }, () => new Vector3());

export function createLightUniforms() {
  return {
    uLineCount: { value: 0 },
    uLineA: { value: vectors(MOST_LINES) },
    uLineB: { value: vectors(MOST_LINES) },
    uLineColour: { value: vectors(MOST_LINES * PIECES) },
    uPointCount: { value: 0 },
    uPointAt: { value: Array.from({ length: MOST_POINTS }, () => new Vector4()) },
    uPointColour: { value: vectors(MOST_POINTS) },
    uLineGain: { value: LINE_GAIN },
  };
}

export function setLines(uniforms, lines) {
  uniforms.uLineCount.value = lines.length;
  lines.forEach((line, i) => {
    uniforms.uLineA.value[i].fromArray(line.a);
    uniforms.uLineB.value[i].fromArray(line.b);
    line.pieces.forEach((colour, k) => uniforms.uLineColour.value[i * PIECES + k].fromArray(colour));
  });
}

// A point's `size` is the width of its own body, which keeps the falloff from a spike.
export function setPoints(uniforms, points) {
  const sorted = [...points].sort((a, b) => strength(b) - strength(a)).slice(0, MOST_POINTS);
  uniforms.uPointCount.value = sorted.length;
  sorted.forEach((point, i) => {
    uniforms.uPointAt.value[i].set(point.at[0], point.at[1], point.at[2], point.size ?? 0.2);
    uniforms.uPointColour.value[i].fromArray(point.colour);
  });
}

const strength = ({ colour }) => colour[0] + colour[1] + colour[2];

export const LIGHT_GLSL = `
${SHADOW_GLSL}
uniform int uLineCount;
uniform vec3 uLineA[${MOST_LINES}];
uniform vec3 uLineB[${MOST_LINES}];
uniform vec3 uLineColour[${MOST_LINES * PIECES}];
uniform int uPointCount;
uniform vec4 uPointAt[${MOST_POINTS}];
uniform vec3 uPointColour[${MOST_POINTS}];
uniform float uLineGain;

vec3 gather(vec3 p, vec3 n, float wrap) {
  vec3 sum = vec3(0.0);
  vec3 from = p + n * 0.012;
  for (int i = 0; i < uLineCount; i++) {
    vec3 a = uLineA[i];
    vec3 step_ = (uLineB[i] - a) / ${PIECES}.0;
    float long_ = length(step_);
    vec3 u = step_ / max(long_, 1e-4);
    for (int k = 0; k < ${PIECES}; k++) {
      vec3 start = a + step_ * float(k);
      vec3 w = p - start;
      float t = dot(w, u);
      vec3 off = w - u * t;
      float h = sqrt(dot(off, off) + 0.05);
      float amount = (atan((long_ - t) / h) + atan(t / h)) / h;
      // Steeper than real light, so that the room stays dark between the trails.
      amount /= 1.0 + h * h * 0.3;
      vec3 q = start + u * clamp(t, 0.12 * long_, 0.88 * long_);
      vec3 to = normalize(q - p);
      float facing = max((dot(n, to) + wrap) / (1.0 + wrap), 0.0);
      vec3 light = uLineColour[i * ${PIECES} + k] * amount * facing * uLineGain;
      if (light.r + light.g + light.b < 0.0015) continue;
      sum += light * seen(from, q);
    }
  }
  for (int i = 0; i < uPointCount; i++) {
    vec3 way = uPointAt[i].xyz - p;
    float far2 = dot(way, way);
    float size = uPointAt[i].w;
    float facing = max((dot(n, way * inversesqrt(far2 + 1e-4)) + wrap) / (1.0 + wrap), 0.0);
    vec3 light = uPointColour[i] * facing / ((far2 + size * size) * (1.0 + far2 * 0.12));
    if (light.r + light.g + light.b < 0.0015) continue;
    sum += light * seen(from, uPointAt[i].xyz);
  }
  return sum;
}

vec3 mirrored(vec3 p, vec3 n, vec3 ray, float rough) {
  vec3 sum = vec3(0.0);
  vec3 from = p + n * 0.012;
  for (int i = 0; i < uLineCount; i++) {
    vec3 a = uLineA[i];
    vec3 d = uLineB[i] - a;
    vec3 w = a - p;
    float dd = max(dot(d, d), 1e-5);
    float rd = dot(ray, d);
    float denom = dd - rd * rd;
    float k = denom > 1e-5 ? clamp((rd * dot(ray, w) - dot(d, w)) / denom, 0.0, 1.0) : 0.5;
    vec3 q = a + d * k;
    float s = dot(q - p, ray);
    if (s <= 0.0) continue;
    k = clamp(dot(p + ray * s - a, d) / dd, 0.0, 1.0);
    q = a + d * k;
    float miss = length(p + ray * s - q);
    float wide = 0.025 + rough * s;
    float soft = 1.0 / (1.0 + pow(miss / wide, 2.0));
    float shine = soft * soft * (0.05 / wide);
    if (shine < 0.004) continue;
    int piece = int(min(k * ${PIECES}.0, ${PIECES - 1}.0));
    sum += uLineColour[i * ${PIECES} + piece] * shine * seen(from, q);
  }
  for (int i = 0; i < uPointCount; i++) {
    vec3 q = uPointAt[i].xyz;
    float s = dot(q - p, ray);
    if (s <= 0.0) continue;
    float miss = length(p + ray * s - q);
    float wide = 0.03 + rough * s;
    float soft = 1.0 / (1.0 + pow(miss / wide, 2.0));
    float shine = soft * soft * (0.02 / wide);
    if (shine < 0.004) continue;
    sum += uPointColour[i] * shine * seen(from, q);
  }
  return sum;
}
`;
