import { IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardNodeMaterial, Quaternion, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraViewMatrix, float, int, mix, normalize, positionWorld, smoothstep, step, varying, vec3, vec4 } from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from '../rules/random.js';
import { EMPTIED } from '../blast/crater.js';
import { clockNow, marked } from '../picture/frame.js';
import { SQUARES, THICK, centreOf } from './layout.js';
import { wave } from './noise.js';
import { HALF_SOD, underDrop, wallAt, warp } from './sod-shape.js';
import { gridDistance, groundAt, riseAt, soilHeight } from './soil-height.js';
import { EVER, craterHere, earthAt } from './soil.js';
import { bent, poseNode, turned } from './sod-pose.js';

// Low on purpose: on so few points a rough lump grows thorns.
export function lump(detail, salt, rough = 0.15) {
  const base = new IcosahedronGeometry(1, detail);
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const geometry = mergeVertices(base, 1e-5);
  const at = geometry.getAttribute('position');
  const point = new Vector3();
  for (let i = 0; i < at.count; i++) {
    point.fromBufferAttribute(at, i);
    const k = 1 + wave(point.x * 2.7 + salt, point.y * 2.7 + point.z * 3.4, salt) * rough + wave(point.x * 6.1 - point.z * 5.3, point.y * 6.4 + salt, salt + 1) * rough * 0.6;
    at.setXYZ(i, point.x * k, point.y * k * 0.62, point.z * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const UP = new Vector3(0, 1, 0);

// A lump settles on its flat side, so it is turned freely about the upright and only tipped a little.
function settled(q, tip, random) {
  q.setFromAxisAngle(UP, random() * Math.PI * 2);
  return q.multiply(tip.set((random() - 0.5) * 0.6, 0, (random() - 0.5) * 0.6, 1).normalize());
}

function anywhere(random) {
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
  return { square, x, z };
}

// Where a cut between two sods runs out, the loose earth of it has rolled into the open corner.
function inCorners(random, i) {
  const square = Math.floor(i / (4 * PER_CORNER));
  const corner = Math.floor(i / PER_CORNER) % 4;
  const [cx, cz] = centreOf(square);
  return { square, x: cx + (corner & 1 ? 1 : -1) * (0.3 - random() ** 1.6 * 0.13), z: cz + (corner & 2 ? 1 : -1) * (0.3 - random() ** 1.6 * 0.13) };
}

const PER_CORNER = 20;
// One colour, because the crumbs of the pit's wall and of the sods' walls must read as the same earth.
const SOD_EARTH = [0.036, 0.029, 0.022];

function scatter(count, random, sizeOf, tintOf, sink, spot = anywhere) {
  const place = new Float32Array(count * 4);
  const turn = new Float32Array(count * 4);
  const tint = new Float32Array(count * 4);
  const q = new Quaternion();
  const tip = new Quaternion();
  for (let i = 0; i < count; i++) {
    const { square, x, z } = spot(random, i);
    const size = sizeOf(random);
    place.set([x, soilHeight(x, z) + size * sink, z, size], i * 4);
    settled(q, tip, random);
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

export function finish(geometry, { position, before, normal, color, roughness, casts, occlusion }) {
  const material = new MeshStandardNodeMaterial();
  if (occlusion) material.aoNode = occlusion;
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
  const made = craterHere(place.xz, clockNow, float(EVER));
  const crater = varying(made);
  const shown = step(0.3, poseNode(poses.now, tint.w).at.w).mul(step(EMPTIED, made.x));
  const position = turned(local, turn).mul(place.w.mul(shown)).add(place.xyz).add(vec3(0, made.x, 0));
  const world = varying(turned(facing, turn));
  const own = varying(tint.xyz);
  const damp = varying(tint.x.negate().sub(1));
  const earth = earthAt(library, positionWorld, normalize(world), vec3(damp.max(0), own.z, 1));
  const isEarth = own.x.lessThan(0);
  const color = isEarth.select(earth.color.mul(own.y).mul(1.05), own).mul(crater.z.mul(-0.25).add(1)).mul(crater.y.mul(-0.75).add(1));
  const normal = cameraViewMatrix.mul(vec4(normalize(world).add(earth.bump.mul(isEarth.select(float(1.7), float(0.6)))), 0)).xyz;
  const under = smoothstep(-0.35, 0.4, varying(local.y));
  return finish(instanced(base, data), { position, before: position, normal, color, roughness, casts, occlusion: mix(float(0.4), float(1), under) });
}

export function createCrumbs(poses, library) {
  const random = createRandom(6100);
  const earth = (next, ground) => [-1 - ground.damp, (0.75 + next() * 0.6) * ground.tone, ground.dry - ground.deep];
  const fine = (next) => 0.0009 + next() ** 2 * 0.0022;
  const coarse = (next) => 0.0034 + next() ** 3 * 0.0038;
  const meshes = [5, 6, 7].map((salt) => onSoil(lump(0, salt), scatter(14000, random, fine, earth, 0.2), poses, library, { roughness: 0.95, casts: false }));
  meshes.push(...[8, 9].map((salt) => onSoil(lump(1, salt), scatter(1700, random, coarse, earth, 0.18), poses, library, { roughness: 0.95, casts: true })));
  // Clods between the crumbs and the mesh's own bumps, without which the ground has no middle size.
  meshes.push(onSoil(lump(2, 12), scatter(320, random, (next) => 0.0075 + next() ** 2 * 0.0075, earth, 0.15), poses, library, { roughness: 0.96, casts: true }));
  meshes.push(onSoil(lump(1, 16), scatter(SQUARES * 4 * PER_CORNER, random, (next) => 0.0018 + next() ** 3 * 0.0065, earth, 0.2, inCorners), poses, library, { roughness: 0.96, casts: true }));
  const stone = (next) => {
    const k = 0.4 + next() * 0.7;
    const warm = next();
    return [(0.065 + warm * 0.035) * k, (0.056 + warm * 0.02) * k, 0.046 * k];
  };
  meshes.push(onSoil(lump(1, 11), scatter(600, random, (next) => 0.0024 + next() ** 4 * 0.008, stone, 0.12), poses, library, { roughness: 0.82, casts: true }));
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
  return finish(instanced(lump(0, 15),{ place, turn, tint }), { position, before: position, normal, color: varying(nodes.tint.xyz), roughness: 0.95, casts: true });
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
    tint.set([...SOD_EARTH.map((c) => c * tone), 0], i * 4);
  }
  const nodes = attributes();
  const position = turned(nodes.local, nodes.turn).mul(nodes.place.w).add(nodes.place.xyz);
  const normal = cameraViewMatrix.mul(vec4(varying(turned(nodes.facing, nodes.turn)), 0)).xyz;
  return finish(instanced(lump(0, 14),{ place, turn, tint }), { position, before: position, normal, color: varying(nodes.tint.xyz), roughness: 0.95, casts: false });
}

// Crumbs stuck in the walls and the underside of a sod and riding with it, so that a cut reads as earth and not as a black line.
export function createSodCrumbs(poses) {
  const random = createRandom(6400);
  const each = 135;
  const walls = 90;
  const count = SQUARES * each;
  const place = new Float32Array(count * 4);
  const turn = new Float32Array(count * 4);
  const tint = new Float32Array(count * 4);
  const q = new Quaternion();
  for (let square = 0; square < SQUARES; square++) {
    for (let k = 0; k < each; k++) {
      const i = square * each + k;
      const size = 0.0022 + random() ** 3 * 0.0065;
      if (k < walls) {
        const side = Math.floor(random() * 4);
        const along = (random() - 0.5) * 2 * (HALF_SOD - 0.02);
        const y = THICK / 2 - 0.008 - random() ** 1.4 * 0.08;
        const edge = HALF_SOD + 0.0008;
        const [x, z] = wallAt(square, [edge, -edge, along, along][side], [along, along, edge, -edge][side], y);
        place.set([x, y, z, size], i * 4);
      } else {
        const u = (random() - 0.5) * 0.47;
        const v = (random() - 0.5) * 0.47;
        const [x, z] = warp(square, u, v);
        place.set([x, -THICK / 2 + underDrop(square, u, v), z, size * 1.25], i * 4);
      }
      q.set(random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      turn.set([q.x, q.y, q.z, q.w], i * 4);
      const tone = 0.55 + random() * 0.85;
      tint.set([...SOD_EARTH.map((c) => c * tone), square], i * 4);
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
  return finish(instanced(lump(0, 13), { place, turn, tint }),{ position: at(poses.now), before: at(poses.before), normal, color: varying(nodes.tint.xyz), roughness: 0.95, casts: true });
}
