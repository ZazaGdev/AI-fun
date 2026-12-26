import { BoxGeometry, BufferAttribute, Group, Mesh, ShaderMaterial } from 'three';
import { FIRST_TRAIN } from '../sim/levels/first-train.js';
import { LIGHT_GLSL } from './lighting.js';

const KINDS = { floor: 0, roof: 1, column: 3, kiosk: 3, lift: 3 };
const HALF = { x: FIRST_TRAIN.floor.maxX, z: FIRST_TRAIN.floor.maxZ };

const vertex = `
attribute vec3 boxMin;
attribute vec3 boxMax;
attribute float kind;
varying vec3 vAt;
varying vec3 vNormal;
varying vec3 vMin;
varying vec3 vMax;
varying float vKind;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vAt = world.xyz;
  vNormal = normal;
  vMin = boxMin;
  vMax = boxMax;
  vKind = kind;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const fragment = `
precision highp float;
uniform float uProbe;
varying vec3 vAt;
varying vec3 vNormal;
varying vec3 vMin;
varying vec3 vMax;
varying float vKind;
${LIGHT_GLSL}

float hash(vec2 p) {
  p = fract(p * vec2(233.34, 851.73));
  p += dot(p, p + 23.45);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float grain(vec2 p) {
  return noise(p * 1.3) * 0.5 + noise(p * 4.7) * 0.3 + noise(p * 19.0) * 0.2;
}
// Never narrower than a picture point, or the joints would flicker.
float joint(float at, float every) {
  float d = abs(fract(at / every + 0.5) - 0.5) * every;
  float w = max(fwidth(at), 0.006);
  return 1.0 - smoothstep(0.0, w * 1.5, d);
}

void main() {
  vec3 n = normalize(vNormal);
  int kind = int(vKind + 0.5);
  vec3 an = abs(n);
  vec2 flat_ = an.y > 0.5 ? vAt.xz : (an.x > 0.5 ? vAt.zy : vAt.xy);
  float g = grain(flat_);
  float patches = noise(flat_ * 0.55 + float(kind) * 7.0);
  // Fine pores and runs of old water, for walls that are a step away.
  float pores = noise(flat_ * 46.0) * 0.6 + noise(flat_ * 130.0) * 0.4;
  float runs = an.y > 0.5 ? 0.5 : noise(vec2(flat_.x * 9.0, flat_.y * 0.7));
  float albedo = (0.34 + 0.4 * g) * (0.65 + 0.7 * patches) * (0.72 + 0.56 * pores) * (0.85 + 0.3 * runs);
  float seam = 0.0;
  float gloss = 0.0;
  float rough = 0.0;
  if (kind == 0) {
    seam = max(joint(vAt.x + 1.0, 2.0), joint(vAt.z, 2.0));
    float wet = smoothstep(0.35, 0.75, noise(vAt.xz * 0.7 + 11.0));
    gloss = 0.55 + 0.45 * wet;
    rough = mix(0.05, 0.016, wet) + 0.012 * noise(vAt.xz * 14.0);
    albedo *= 0.55;
  } else if (kind == 1) {
    albedo *= 0.45;
  } else {
    seam = max(joint(flat_.x + 0.6, 1.2), joint(flat_.y, 1.6));
    vec2 hole = (fract(flat_ / vec2(0.6, 0.8)) - 0.5) * vec2(0.6, 0.8);
    float tie = 1.0 - smoothstep(0.008, 0.02, length(hole));
    albedo *= 1.0 - 0.4 * tie;
    gloss = 0.1;
    rough = 0.09 + 0.05 * g;
  }
  albedo *= 1.0 - 0.55 * seam;

  float shade = 1.0;
  if (an.y < 0.5) shade *= mix(0.45, 1.0, smoothstep(0.0, 0.35, vAt.y));
  if (kind == 0) {
    for (int i = 0; i < BOX_COUNT; i++) {
      vec2 out_ = max(max(BOX_MIN[i].xz - vAt.xz, vAt.xz - BOX_MAX[i].xz), 0.0);
      shade *= mix(0.35, 1.0, smoothstep(0.0, 0.3, length(out_)));
    }
  }

  vec3 light = gather(vAt, n, 0.0);
  if (uProbe > 0.5) {
    gl_FragColor = vec4(light * 40.0, 1.0);
    return;
  }

  vec3 view = normalize(vAt - cameraPosition);
  vec3 colour = light * albedo * shade * vec3(0.92, 0.95, 1.0) * 0.55;
  if (gloss > 0.0) {
    float fresnel = 0.16 + 0.84 * pow(1.0 - max(dot(-view, n), 0.0), 4.0);
    colour += mirrored(vAt, n, reflect(view, n), rough) * gloss * fresnel * (1.0 - 0.7 * seam) * 1.5;
  }

  float far = length(vAt - cameraPosition);
  // Without this the room cannot be found before the first shot.
  // Sides that face different ways differ, or a dark pillar reads as glass.
  float face = 0.55 + 0.9 * an.x + 0.35 * an.y + 0.25 * max(n.x, 0.0) + 0.3 * max(n.z, 0.0);
  colour += vec3(0.0022, 0.0034, 0.0095) * albedo * shade * face * (1.0 + 0.8 * pow(1.0 - abs(dot(view, n)), 3.0));

  vec3 near_ = min(abs(vAt - vMin), abs(vMax - vAt));
  float low = min(near_.x, min(near_.y, near_.z));
  float high = max(near_.x, max(near_.y, near_.z));
  float edge = near_.x + near_.y + near_.z - low - high;
  if (kind == 0) edge = min(abs(abs(vAt.x) - ${HALF.x.toFixed(1)}), abs(abs(vAt.z) - ${HALF.z.toFixed(1)}));
  if (kind == 1) edge = 1.0;
  float width = 0.004 + far * 0.0007;
  float line = exp(-edge * edge / (width * width));
  // The trace is for the dark only; on a lit face it would look like the edge of glass.
  float dim = 1.0 / (1.0 + dot(light, vec3(0.33)) * 30.0);
  colour += vec3(0.006, 0.009, 0.028) * line * dim * (kind == 3 ? 1.0 : 0.55) / (1.0 + far * 0.08);
  colour += light * line * 0.03;

  gl_FragColor = vec4(colour, 1.0);
}
`;

export function createRoomView(uniforms) {
  const material = new ShaderMaterial({ uniforms: { ...uniforms, uProbe: { value: 0 } }, vertexShader: vertex, fragmentShader: fragment });
  const room = new Group();
  let ceiling = null;
  for (const box of FIRST_TRAIN.boxes) {
    const size = box.max.map((value, axis) => value - box.min[axis]);
    const geometry = new BoxGeometry(...size);
    geometry.translate(...box.min.map((value, axis) => value + size[axis] / 2));
    const count = geometry.attributes.position.count;
    for (const [name, value] of [['boxMin', box.min], ['boxMax', box.max]]) {
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(Array.from({ length: count }, () => value).flat()), 3));
    }
    geometry.setAttribute('kind', new BufferAttribute(new Float32Array(count).fill(KINDS[box.kind] ?? 2), 1));
    const mesh = new Mesh(geometry, material);
    if (box.kind === 'roof') ceiling = mesh;
    room.add(mesh);
  }
  return { group: room, material, ceiling };
}
