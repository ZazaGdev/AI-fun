import { IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardNodeMaterial, Quaternion, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraViewMatrix, float, int, normalize, positionWorld, step, varying, vec3, vec4 } from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from '../rules/random.js';
import { marked } from '../picture/frame.js';
import { SQUARES, THICK, centreOf } from './layout.js';
import { wave } from './noise.js';
import { HALF_SOD, warp } from './sod-shape.js';
import { gridDistance, groundAt, riseAt, soilHeight } from './soil-height.js';
import { earthAt } from './soil.js';
import { bent, poseNode, turned } from './sod-pose.js';

export function lump(detail, salt, rough = 0.34) {
  const base = new IcosahedronGeometry(1, detail);
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const geometry = mergeVertices(base, 1e-5);
  const at = geometry.getAttribute('position');
  const point = new Vector3();
  for (let i = 0; i < at.count; i++) {
    point.fromBufferAttribute(at, i);
    const k = 1 + wave(point.x * 1.7 + salt, point.y * 1.7 + point.z * 2.3, salt) * rough + wave(point.x * 4.1 - point.z * 3.3, point.y * 4.3 + salt, salt + 1) * rough * 0.55;
    at.setXYZ(i, point.x * k, point.y * k * 0.62, point.z * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function scatter(count, random, sizeOf, tintOf, sink) {
  const place = new Float32Array(count * 4);
  const turn = new Float32Array(count * 4);
  const tint = new Float32Array(count * 4);
  const q = new Quaternion();
  for (let i = 0; i < count; i++) {
    const square = Math.floor(random() * SQUARES);
    const [cx, cz] = centreOf(square);
    let x = cx + (random() - 0.5) * 0.59;
    let z = cz + (random() - 0.5) * 0.59;
    // Because loose earth rolls to the foot of a ridge, where an even scatter would look sown.
    if (random() < 0.22 && gridDistance(x, z) > 0.07) {
      const side = random() < 0.5 ? -1 : 1;
      if (random() < 0.5) x = cx + side * (0.255 + random() * 0.04);
      else z = cz + side * (0.255 + random() * 0.04);
    }
    const size = sizeOf(random);
    place.set([x, soilHeight(x, z) + size * sink, z, size], i * 4);
    q.set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();
    turn.set([q.x, q.y, q.z, q.w], i * 4);
    tint.set([...tintOf(random, groundAt(x, z, riseAt(x, z))), square], i * 4);
  }
  return { place, turn, tint };
}

function instanced(base, data) {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(base.index);
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setAttribute('normal', base.getAttribute('normal'));
  for (const [name, values] of Object.entries(data)) geometry.setAttribute(`c${name}`, new InstancedBufferAttribute(values, 4));
  geometry.instanceCount = data.place.length / 4;
  geometry.boundingSphere = new Sphere(new Vector3(), 10);
  return geometry;
}

const attributes = () => ({
  place: attribute('cplace', 'vec4'),
  turn: attribute('cturn', 'vec4'),
  tint: attribute('ctint', 'vec4'),
  local: attribute('position', 'vec3'),
  facing: attribute('normal', 'vec3'),
});

function finish(geometry, { position, before, normal, color, roughness, casts }) {
  const material = new MeshStandardNodeMaterial();
  material.positionNode = position;
  material.normalNode = normalize(normal);
  material.colorNode = color;
  material.roughnessNode = float(roughness);
  material.metalnessNode = float(0);
  material.mrtNode = marked(position, before, normal, float(1));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: casts, receiveShadow: true, frustumCulled: false });
  return mesh;
}

// A first tint below zero stands for "the soil's own colour", because the instances have no attribute left to say it.
function onSoil(base, data, poses, library, { roughness, casts }) {
  const { place, turn, tint, local, facing } = attributes();
  const shown = step(0.3, poseNode(poses.now, tint.w).at.w);
  const position = turned(local, turn).mul(place.w.mul(shown)).add(place.xyz);
  const world = varying(turned(facing, turn));
  const own = varying(tint.xyz);
  const damp = varying(tint.x.negate().sub(1));
  const earth = earthAt(library, positionWorld, normalize(world), vec3(damp.max(0), own.z, 1));
  const isEarth = own.x.lessThan(0);
  const color = isEarth.select(earth.color.mul(own.y).mul(1.05), own);
  const normal = cameraViewMatrix.mul(vec4(normalize(world).add(earth.bump.mul(isEarth.select(float(0.9), float(0.4)))), 0)).xyz;
  return finish(instanced(base, data), { position, before: position, normal, color, roughness, casts });
}

export function createCrumbs(poses, library) {
  const random = createRandom(6100);
  const earth = (next, ground) => [-1 - ground.damp, (0.75 + next() * 0.6) * ground.tone, ground.dry - ground.deep];
  const fine = (next) => 0.0013 + next() ** 2 * 0.0036;
  const coarse = (next) => 0.0042 + next() ** 3 * 0.0064;
  const meshes = [5, 6, 7].map((salt) => onSoil(lump(0, salt, 0.55), scatter(10500, random, fine, earth, 0.05), poses, library, { roughness: 0.95, casts: false }));
  meshes.push(...[8, 9].map((salt) => onSoil(lump(1, salt, 0.55), scatter(2400, random, coarse, earth, -0.05), poses, library, { roughness: 0.95, casts: true })));
  // Clods between the crumbs and the mesh's own bumps, without which the ground has no middle size.
  meshes.push(onSoil(lump(2, 12, 0.5), scatter(900, random, (next) => 0.008 + next() ** 2 * 0.012, earth, -0.15), poses, library, { roughness: 0.96, casts: true }));
  const stone = (next) => {
    const k = 0.4 + next() * 0.7;
    const warm = next();
    return [(0.065 + warm * 0.035) * k, (0.056 + warm * 0.02) * k, 0.046 * k];
  };
  meshes.push(onSoil(lump(1, 11, 0.38), scatter(1100, random, (next) => 0.0028 + next() ** 4 * 0.011, stone, -0.1), poses, library, { roughness: 0.82, casts: true }));
  return meshes;
}

// Earth that broke off in the landing lies round each sod on the heap, and shows only once that sod is there.
export function createHeapCrumbs(slots, taken) {
  const random = createRandom(6900);
  const each = 90;
  const place = new Float32Array(slots.length * each * 4);
  const turn = new Float32Array(slots.length * each * 4);
  const tint = new Float32Array(slots.length * each * 4);
  const q = new Quaternion();
  const out = new Vector3();
  slots.forEach((slot, index) => {
    for (let k = 0; k < each; k++) {
      const i = index * each + k;
      const angle = random() * Math.PI * 2;
      const far = HALF_SOD * (0.85 + random() ** 2 * 0.85);
      out.set(Math.cos(angle) * far, 0, Math.sin(angle) * far).add(slot.position);
      const size = 0.004 + random() ** 3 * 0.016;
      place.set([out.x, 0.004 + random() * 0.012, out.z, size], i * 4);
      q.set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      turn.set([q.x, q.y, q.z, q.w], i * 4);
      const tone = 0.6 + random() * 0.8;
      tint.set([0.07 * tone, 0.048 * tone, 0.03 * tone, index], i * 4);
    }
  });
  const nodes = attributes();
  const shown = step(1.5, taken.node.element(int(nodes.tint.w)));
  const position = turned(nodes.local, nodes.turn).mul(nodes.place.w.mul(shown)).add(nodes.place.xyz);
  const normal = cameraViewMatrix.mul(vec4(varying(turned(nodes.facing, nodes.turn)), 0)).xyz;
  return finish(instanced(lump(0, 15, 0.55), { place, turn, tint }), { position, before: position, normal, color: varying(nodes.tint.xyz), roughness: 0.95, casts: true });
}

// The walls of the pit around the field, which a smooth picture alone leaves looking like wood.
export function createWallCrumbs(half) {
  const random = createRandom(6700);
  const count = 4 * 1500;
  const place = new Float32Array(count * 4);
  const turn = new Float32Array(count * 4);
  const tint = new Float32Array(count * 4);
  const q = new Quaternion();
  for (let i = 0; i < count; i++) {
    const side = i % 4;
    const along = (random() - 0.5) * 2 * half;
    const depth = random() ** 1.4;
    const off = half + (random() - 0.6) * 0.012 - depth * 0.004;
    const x = [along, along, -off, off][side];
    const z = [-off, off, along, along][side];
    const size = 0.0025 + random() ** 3 * 0.009;
    place.set([x, -0.008 - depth * 0.104, z, size], i * 4);
    q.set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();
    turn.set([q.x, q.y, q.z, q.w], i * 4);
    const tone = 0.55 + random() * 0.8;
    tint.set([0.052 * tone, 0.037 * tone, 0.025 * tone, 0], i * 4);
  }
  const nodes = attributes();
  const position = turned(nodes.local, nodes.turn).mul(nodes.place.w).add(nodes.place.xyz);
  const normal = cameraViewMatrix.mul(vec4(varying(turned(nodes.facing, nodes.turn)), 0)).xyz;
  return finish(instanced(lump(0, 14, 0.55), { place, turn, tint }), { position, before: position, normal, color: varying(nodes.tint.xyz), roughness: 0.95, casts: false });
}

// Crumbs that hang on the cut walls of a sod and ride with it, so that a cut reads as earth and not as a black line.
export function createSodCrumbs(poses) {
  const random = createRandom(6400);
  const each = 110;
  const count = SQUARES * each;
  const place = new Float32Array(count * 4);
  const turn = new Float32Array(count * 4);
  const tint = new Float32Array(count * 4);
  const q = new Quaternion();
  for (let square = 0; square < SQUARES; square++) {
    for (let k = 0; k < each; k++) {
      const i = square * each + k;
      const side = Math.floor(random() * 4);
      const along = (random() - 0.5) * 2 * (HALF_SOD - 0.02);
      const edge = HALF_SOD - 0.002 + random() * 0.004;
      const [x, z] = warp(square, [edge, -edge, along, along][side], [along, along, edge, -edge][side]);
      const size = 0.0022 + random() ** 3 * 0.0065;
      place.set([x, THICK / 2 - 0.006 - random() ** 1.6 * 0.072, z, size], i * 4);
      q.set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      turn.set([q.x, q.y, q.z, q.w], i * 4);
      const tone = 0.55 + random() * 0.8;
      tint.set([0.052 * tone, 0.038 * tone, 0.026 * tone, square], i * 4);
    }
  }
  const nodes = attributes();
  const at = (buffer) => {
    const pose = poseNode(buffer, nodes.tint.w);
    const inSod = turned(nodes.local, nodes.turn).mul(nodes.place.w).add(nodes.place.xyz);
    return pose.at.xyz.add(turned(bent(inSod, pose.bend), pose.turn));
  };
  const own = poseNode(poses.now, nodes.tint.w).turn;
  const normal = cameraViewMatrix.mul(vec4(varying(turned(turned(nodes.facing, nodes.turn), own)), 0)).xyz;
  return finish(instanced(lump(0, 13, 0.55),{ place, turn, tint }), { position: at(poses.now), before: at(poses.before), normal, color: varying(nodes.tint.xyz), roughness: 0.95, casts: true });
}
