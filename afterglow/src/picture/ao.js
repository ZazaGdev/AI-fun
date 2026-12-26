import { CustomBlending, HalfFloatType, Matrix4, NearestFilter, ShaderMaterial, SrcColorFactor, Vector2, WebGLRenderTarget, ZeroFactor } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Screen-space occlusion at half size. three 0.188 ships none for its WebGL renderer, so it is written here.
const STRENGTH = 0.55;
const REACH = 0.55;

const vertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const gather = `
uniform sampler2D tDepth;
uniform mat4 uProjection;
uniform mat4 uInverse;
uniform vec2 uTexel;
uniform float uStrength;
varying vec2 vUv;

vec3 viewAt(vec2 uv) {
  float depth = textureLod(tDepth, uv, 0.0).x;
  vec4 p = uInverse * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}

void main() {
  float depth = texture2D(tDepth, vUv).x;
  vec3 at = viewAt(vUv);
  float far = -at.z;
  if (depth >= 0.99999 || far > 45.0) {
    gl_FragColor = vec4(1.0, far, 0.0, 1.0);
    return;
  }
  // The nearer neighbour on each axis, so that an edge does not bend the normal.
  vec3 r = viewAt(vUv + vec2(uTexel.x, 0.0)) - at;
  vec3 l = at - viewAt(vUv - vec2(uTexel.x, 0.0));
  vec3 u = viewAt(vUv + vec2(0.0, uTexel.y)) - at;
  vec3 d = at - viewAt(vUv - vec2(0.0, uTexel.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));

  float radius = min(${REACH.toFixed(2)} * uProjection[1][1] * 0.5 / far, 0.12);
  float noise = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  float sum = 0.0;
  for (int i = 0; i < 14; i++) {
    float share = (float(i) + 0.5) / 14.0;
    float angle = float(i) * 2.399963 + noise * 6.2831853;
    vec2 off = vec2(cos(angle) * uProjection[0][0] / uProjection[1][1], sin(angle)) * radius * sqrt(share);
    vec3 way = viewAt(vUv + off) - at;
    float len2 = dot(way, way);
    float over = dot(way, n) * inversesqrt(len2 + 1e-4) - 0.12;
    float fall = clamp(1.0 - len2 / ${(REACH * REACH * 2.5).toFixed(3)}, 0.0, 1.0);
    sum += max(over, 0.0) * fall;
  }
  float open = 1.0 - clamp(sum / 14.0 * 2.6, 0.0, 1.0);
  float ao = mix(1.0, pow(open, 1.5), uStrength * (1.0 - smoothstep(30.0, 45.0, far)));
  gl_FragColor = vec4(ao, far, 0.0, 1.0);
}
`;

const blur = `
uniform sampler2D tAo;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec2 middle = texture2D(tAo, vUv).xy;
  float sum = middle.x;
  float weights = 1.0;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec2 each = textureLod(tAo, vUv + uStep * float(i), 0.0).xy;
    float w = exp(-abs(each.y - middle.y) / (0.03 + middle.y * 0.015)) * (1.0 - abs(float(i)) * 0.2);
    sum += each.x * w;
    weights += w;
  }
  gl_FragColor = vec4(sum / weights, middle.y, 0.0, 1.0);
}
`;

const lay = `
uniform sampler2D tAo;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(vec3(texture2D(tAo, vUv).x), 1.0);
}
`;

export function createOcclusion() {
  const options = { type: HalfFloatType, depthBuffer: false, magFilter: NearestFilter, minFilter: NearestFilter };
  const first = new WebGLRenderTarget(1, 1, options);
  const second = new WebGLRenderTarget(1, 1, options);
  const quad = new FullScreenQuad();
  const material = (fragmentShader, uniforms, more = {}) => new ShaderMaterial({ vertexShader: vertex, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...more });
  const gathering = material(gather, {
    tDepth: { value: null }, uProjection: { value: new Matrix4() }, uInverse: { value: new Matrix4() }, uTexel: { value: new Vector2() }, uStrength: { value: STRENGTH },
  });
  const blurring = material(blur, { tAo: { value: null }, uStep: { value: new Vector2() } });
  // Multiplied into the picture, so that what is drawn afterwards, the hand, takes none of it.
  const laying = material(lay, { tAo: { value: null } }, { transparent: true, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor });
  const size = new Vector2(1, 1);

  const draw = (renderer, how, target) => {
    quad.material = how;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  };

  return {
    setSize(width, height) {
      size.set(Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2)));
      first.setSize(size.x, size.y);
      second.setSize(size.x, size.y);
      gathering.uniforms.uTexel.value.set(1 / width, 1 / height);
    },
    render(renderer, scene, camera) {
      gathering.uniforms.tDepth.value = scene.depthTexture;
      gathering.uniforms.uProjection.value.copy(camera.projectionMatrix);
      gathering.uniforms.uInverse.value.copy(camera.projectionMatrixInverse);
      draw(renderer, gathering, first);
      blurring.uniforms.tAo.value = first.texture;
      blurring.uniforms.uStep.value.set(1 / size.x, 0);
      draw(renderer, blurring, second);
      blurring.uniforms.tAo.value = second.texture;
      blurring.uniforms.uStep.value.set(0, 1 / size.y);
      draw(renderer, blurring, first);
      laying.uniforms.tAo.value = first.texture;
      draw(renderer, laying, scene);
    },
  };
}
