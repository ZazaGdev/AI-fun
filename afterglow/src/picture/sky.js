import { BackSide, BufferAttribute, BufferGeometry, Color, DoubleSide, Fog, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry } from 'three';
import { HAZE, PALETTE } from './colours.js';
import { hash } from './hash.js';
import { SUN } from './light.js';

const vertex = `
varying vec3 vWay;
void main() {
  vWay = position;
  vec4 at = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = at.xyww;
}
`;

// Cool and pale everywhere but close to the sun, because orange before a warm sky is weak.
const fragment = `
uniform vec3 uHaze;
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uWarm;
uniform vec3 uSun;
varying vec3 vWay;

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

void main() {
  vec3 way = normalize(vWay);
  float up = max(way.y, 0.0);
  vec3 colour = mix(uHaze, uMid, smoothstep(0.0, 0.22, up));
  colour = mix(colour, uTop, smoothstep(0.15, 0.75, up));
  float near = max(dot(normalize(way.xz), normalize(uSun.xz)), 0.0);
  colour = mix(colour, uWarm, pow(near, 3.0) * (1.0 - smoothstep(0.02, 0.5, up)) * 0.85);
  float toSun = max(dot(way, uSun), 0.0);
  colour += uWarm * (pow(toSun, 60.0) * 0.35 + pow(toSun, 900.0) * 1.2);
  colour += vec3(8.0, 6.6, 5.0) * smoothstep(0.99985, 0.99993, toSun);

  vec2 on = way.xz / (up + 0.18);
  float cloud = noise(on * vec2(0.9, 3.2)) * 0.62 + noise(on * vec2(2.4, 8.0) + 7.0) * 0.26 + noise(on * 19.0) * 0.12;
  cloud = smoothstep(0.62, 0.86, cloud) * smoothstep(0.03, 0.16, up) * (1.0 - smoothstep(0.45, 0.8, up));
  colour = mix(colour, mix(vec3(0.93, 0.95, 0.98), uWarm * 1.08, pow(near, 2.0)), cloud * 0.55);
  gl_FragColor = vec4(colour, 1.0);
}
`;

export function createSky(sun = SUN, warm = '#ffe0ba') {
  const material = new ShaderMaterial({
    uniforms: {
      uHaze: { value: new Color(HAZE) },
      uMid: { value: new Color('#b7d2f0') },
      uTop: { value: new Color('#79a9e4') },
      uWarm: { value: new Color(warm) },
      uSun: { value: sun },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    side: BackSide,
    depthWrite: false,
  });
  const mesh = new Mesh(new SphereGeometry(10, 48, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

export const createFog = () => new Fog(new Color(HAZE), 28, 250);

// The sky and a pale ground as a small map, for what mirrors: glass, rails, the train's paint.
export function createEnvironment(renderer) {
  const scene = new Scene();
  scene.add(createSky());
  const ground = new Mesh(new SphereGeometry(5, 32, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), new MeshBasicMaterial({ color: '#98999c', side: DoubleSide }));
  scene.add(ground);
  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.02);
  generator.dispose();
  return target.texture;
}

// A few birds far off, moved by world time, so that they hang when the bullets hang.
export function createBirds() {
  const COUNT = 9;
  const positions = new Float32Array(COUNT * 6 * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: PALETTE.dark, side: DoubleSide }));
  mesh.frustumCulled = false;

  return {
    mesh,
    update(time) {
      let k = 0;
      const put = (x, y, z) => {
        positions[k++] = x;
        positions[k++] = y;
        positions[k++] = z;
      };
      for (let i = 0; i < COUNT; i++) {
        const angle = time * 0.09 + (i % 3) * 0.05 + 2.2 + hash(i, 1) * 0.12;
        const radius = 55 + hash(i, 2) * 9;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius - 25;
        const y = 17 + hash(i, 3) * 4 + Math.sin(time * 0.7 + i) * 0.6;
        const flap = Math.sin(time * 9 + i * 1.7) * 0.22;
        const along = [-Math.sin(angle), Math.cos(angle)];
        const side = [Math.cos(angle), Math.sin(angle)];
        for (const s of [-1, 1]) {
          put(x + along[0] * 0.18, y, z + along[1] * 0.18);
          put(x + side[0] * s * 0.6, y + flap, z + side[1] * s * 0.6);
          put(x - along[0] * 0.14, y, z - along[1] * 0.14);
        }
      }
      geometry.attributes.position.needsUpdate = true;
    },
  };
}
