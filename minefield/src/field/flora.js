import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraViewMatrix, cos, float, int, max, mix, normalize, positionGeometry, sin, smoothstep, step, varying, vec3, vec4 } from 'three/tsl';
import { createRandom } from '../rules/random.js';
import { clockBefore, clockNow, marked, sunWorld } from '../picture/frame.js';
import { trodden } from '../things/board-place.js';
import { windNode } from './blades.js';
import { clover, daisy, dandelion, deadLeaf, dryStalk, puff, seedHead } from './flora-shapes.js';
import { LeafMaterial } from './leaf-light.js';
import { PIT } from './layout.js';
import { noise } from './noise.js';

const REACH = 4.5;
const outside = (x, z) => Math.hypot(Math.max(Math.abs(x) - PIT, 0), Math.max(Math.abs(z) - PIT, 0));

// Kinds come in patches, as they do in a meadow, where an even sowing reads as confetti.
const KINDS = [
  { shape: clover, count: 5200, patch: [1.5, 91, 0.6], clear: 0.07, size: [0.8, 1.5], sway: 0.1, lift: 0.004 },
  { shape: daisy, count: 260, patch: [1.1, 92, 0.58], clear: 0.14, size: [0.8, 1.2], sway: 0.14, lift: 0 },
  { shape: dandelion, count: 110, patch: [0.9, 93, 0.55], clear: 0.16, size: [0.85, 1.25], sway: 0.14, lift: 0 },
  { shape: puff, count: 40, patch: [0.9, 93, 0.55], clear: 0.2, size: [0.8, 1.1], sway: 0.18, lift: 0 },
  { shape: () => seedHead(51), count: 800, patch: [1.3, 94, 0.55], clear: 0.3, size: [0.65, 1.2], sway: 0.35, lift: 0, low: true },
  { shape: () => seedHead(52), count: 800, patch: [1.7, 95, 0.55], clear: 0.3, size: [0.65, 1.2], sway: 0.35, lift: 0, low: true },
  { shape: dryStalk, count: 700, patch: [1.9, 96, 0.45], clear: 0.14, size: [0.5, 1.3], sway: 0.12, lift: 0, low: true },
  { shape: deadLeaf, count: 320, patch: [0.8, 97, 0.4], clear: 0.04, size: [0.6, 1.3], sway: 0, lift: 0.012 },
];

function scatter(kind, seed, slotUnder) {
  const random = createRandom(seed);
  const place = [];
  const spin = [];
  const [scale, salt, least] = kind.patch;
  const half = PIT + REACH;
  for (let tries = 0; place.length / 4 < kind.count && tries < kind.count * 60; tries++) {
    const x = (random() - 0.5) * 2 * half;
    const z = (random() - 0.5) * 2 * half;
    const away = outside(x, z);
    if (away < kind.clear) continue;
    if (noise(x * scale, z * scale, salt) < least && random() < 0.97) continue;
    // Because a tall head just before the field would stand in front of the nearest row of squares.
    if (kind.low && z > PIT && z < PIT + 1.6 && Math.abs(x) < PIT + 0.4) continue;
    if (kind.low && trodden(x, z) < 0.9) continue;
    const size = kind.size[0] + random() * (kind.size[1] - kind.size[0]);
    place.push(x, kind.lift * random() - 0.004, z, size);
    spin.push(random() * Math.PI * 2, random(), slotUnder(x, z), 0.72 + random() * 0.56);
  }
  return { place: new Float32Array(place), spin: new Float32Array(spin) };
}

function plants(kind, seed, slotUnder, taken) {
  const base = kind.shape();
  const data = scatter(kind, seed, slotUnder);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(base.index);
  for (const name of ['position', 'normal', 'aColour']) geometry.setAttribute(name, base.getAttribute(name));
  geometry.setAttribute('aPlace', new InstancedBufferAttribute(data.place, 4));
  geometry.setAttribute('aSpin', new InstancedBufferAttribute(data.spin, 4));
  geometry.instanceCount = data.place.length / 4;
  geometry.boundingSphere = new Sphere(new Vector3(), PIT + REACH + 1);

  const placed = attribute('aPlace', 'vec4');
  const spin = attribute('aSpin', 'vec4');
  const c = cos(spin.x);
  const s = sin(spin.x);
  const turned = (v) => vec3(v.x.mul(c).sub(v.z.mul(s)), v.y, v.x.mul(s).add(v.z.mul(c)));
  const local = turned(positionGeometry).mul(placed.w);
  const flat = taken.node.element(int(spin.z.max(0))).min(1).mul(step(0, spin.z));
  const rest = vec3(local.x, local.y.mul(float(1).sub(flat.mul(0.93))), local.z);
  const up = positionGeometry.y.div(0.1).min(2);
  const shape = (now) => {
    const wind = windNode(placed.x, placed.z, now);
    const flutter = sin(now.mul(9).add(spin.y.mul(31))).mul(0.06).mul(wind.gust.add(0.25));
    const bend = vec3(wind.x.sub(wind.z.mul(flutter)), 0, wind.z.add(wind.x.mul(flutter))).mul(kind.sway * 0.1);
    return placed.xyz.add(rest).add(bend.mul(up.mul(up)).mul(float(1).sub(flat)));
  };
  const position = shape(clockNow);

  const normal = cameraViewMatrix.mul(vec4(varying(turned(attribute('normal', 'vec3'))), 0)).xyz;
  const color = varying(attribute('aColour', 'vec3').mul(spin.w));
  const shade = varying(mix(float(0.45), float(1), smoothstep(0, 0.045, max(local.y, 0))));
  const material = new LeafMaterial({ color, shade, normal });
  material.positionNode = position;
  material.normalNode = normalize(normal);
  material.mrtNode = marked(position, shape(clockBefore), normal, float(0.35));
  material.receivedShadowPositionNode = varying(position.add(sunWorld.mul(0.008)));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return mesh;
}

export const createFlora = (slotUnder, taken) => KINDS.map((kind, i) => plants(kind, 7100 + i, slotUnder, taken));
