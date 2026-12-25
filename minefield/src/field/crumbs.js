import { DodecahedronGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardNodeMaterial, OctahedronGeometry, Quaternion, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraViewMatrix, float, normalize, step, varying, vec4 } from 'three/tsl';
import { createRandom } from '../rules/random.js';
import { marked } from '../picture/frame.js';
import { SQUARES, centreOf } from './layout.js';
import { wave } from './noise.js';
import { dampAt, gridDistance, soilHeight } from './soil-height.js';
import { poseNode, turned } from './sod-pose.js';

function shape(base, salt) {
  const geometry = base.index ? base.toNonIndexed() : base;
  const at = geometry.getAttribute('position');
  const point = new Vector3();
  for (let i = 0; i < at.count; i++) {
    point.fromBufferAttribute(at, i);
    const k = 1 + wave(point.x * 2.3 + salt, point.y * 2.3 + point.z * 3.1, salt) * 0.42;
    at.setXYZ(i, point.x * k, point.y * k * 0.75, point.z * k);
  }
  geometry.deleteAttribute('uv');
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
    tint.set([...tintOf(random, dampAt(x, z)), square], i * 4);
  }
  return { place, turn, tint };
}

function heap(base, data, poses, roughness) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setAttribute('normal', base.getAttribute('normal'));
  for (const [name, values] of Object.entries(data)) geometry.setAttribute(`c${name}`, new InstancedBufferAttribute(values, 4));
  geometry.instanceCount = data.place.length / 4;
  geometry.boundingSphere = new Sphere(new Vector3(), 10);

  const place = attribute('cplace', 'vec4');
  const turn = attribute('cturn', 'vec4');
  const tint = attribute('ctint', 'vec4');
  const local = attribute('position', 'vec3');
  const shown = step(0.3, poseNode(poses.now, tint.w).at.w);
  const position = turned(local, turn).mul(place.w.mul(shown)).add(place.xyz);
  const normal = cameraViewMatrix.mul(vec4(varying(turned(attribute('normal', 'vec3'), turn)), 0)).xyz;

  const material = new MeshStandardNodeMaterial();
  material.positionNode = position;
  material.normalNode = normalize(normal);
  material.colorNode = varying(tint.xyz);
  material.roughnessNode = float(roughness);
  material.metalnessNode = float(0);
  material.mrtNode = marked(position, position, normal, float(1));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  return mesh;
}

export function createCrumbs(poses) {
  const random = createRandom(6100);
  const earth = (next, damp) => {
    const k = (0.75 + next() * 0.7) * (1.2 - damp * 0.6);
    return [0.12 * k, 0.085 * k, 0.058 * k];
  };
  const size = (next) => 0.0016 + next() ** 3 * 0.007;
  const meshes = [new IcosahedronGeometry(1, 0), new OctahedronGeometry(1, 0), new DodecahedronGeometry(1, 0)]
    .map((base, i) => heap(shape(base, i + 5), scatter(8600, random, size, earth, 0.15), poses, 0.95));
  const stone = (next) => {
    const k = 0.5 + next() * 0.8;
    const warm = next();
    return [(0.14 + warm * 0.06) * k, (0.118 + warm * 0.03) * k, 0.09 * k];
  };
  meshes.push(heap(shape(new IcosahedronGeometry(1, 1), 9), scatter(520, random, (next) => 0.004 + next() ** 4 * 0.014, stone, 0.1), poses, 0.8));
  return meshes;
}
