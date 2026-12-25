import { BufferAttribute, Matrix4, Mesh, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, mx_worley_noise_float, positionGeometry, smoothstep, transformNormalToView, normalGeometry, normalize, varying, vec3 } from 'three/tsl';
import { createFur } from '../fur/strands.js';
import { STRIDE } from '../fur/roots.js';
import { createPose } from './pose-uniforms.js';
import { surfaceNets } from './surface-nets.js';
import { ellipsoid, roundCone, smin } from './paw-shape.js';
import { randomFrom } from '../place/noise.js';
import { geometryOf } from './materials.js';

const NOSE = [0, -0.119, -0.214];

function nose(p) {
  let d = ellipsoid(p, NOSE, [0.031, 0.021, 0.022]);
  d = smin(d, ellipsoid(p, [0, -0.133, -0.223], [0.02, 0.022, 0.016]), 0.008);
  for (const side of [-1, 1]) d = -smin(-d, ellipsoid(p, [side * 0.019, -0.119, -0.229], [0.0075, 0.0062, 0.012]), 0.004);
  return d;
}

function snout(p) {
  let d = roundCone(p, [0, -0.192, -0.05], [0, -0.135, -0.186], 0.07, 0.028);
  d = smin(d, ellipsoid(p, [0, -0.149, -0.168], [0.044, 0.032, 0.045]), 0.02);
  return smin(d, nose(p) + 0.002, 0.004);
}

function fuzz(mesh, count) {
  const random = randomFrom(97);
  const { positions: P, normals: N, indices: I } = mesh;
  const data = [];
  const at = (from, i) => new Vector3(from[i * 3], from[i * 3 + 1], from[i * 3 + 2]);
  while (data.length < count * STRIDE) {
    const f = Math.floor(random() * (I.length / 3)) * 3;
    let u = random();
    let v = random();
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const mixed = (from) => at(from, I[f]).multiplyScalar(1 - u - v).addScaledVector(at(from, I[f + 1]), u).addScaledVector(at(from, I[f + 2]), v);
    const root = mixed(P);
    if (nose(root.toArray()) < 0.0035) continue;
    const n = mixed(N).normalize();
    const flow = new Vector3(n.x * 0.5, -0.15, 1).addScaledVector(n, -n.z - n.x * n.x * 0.5).normalize();
    const T0 = flow.clone().multiplyScalar(0.85).addScaledVector(n, 0.5).add(new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.4)).normalize();
    const length = (0.0035 + random() * 0.0045) * (1 + Math.max(0, root.z + 0.17) * 9);
    const bend = flow.clone().multiplyScalar(0.4);
    data.push(...root.toArray(), length, n.x, n.y, n.z, random(), T0.x, T0.y, T0.z, 1, ...bend.toArray(), 0.8 + random() * 0.4,
      0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, random() * 0.7, 1.05, random() * 6, 0);
  }
  return new Float32Array(data);
}

export function createMuzzle() {
  const mesh = surfaceNets(snout, [-0.09, -0.31, -0.25], [0.09, -0.085, 0.05], 0.0022);
  const count = mesh.positions.length / 3;
  const geometry = geometryOf({ ...mesh, bones: new Float32Array(count * 4), weights: new Float32Array(count * 4) });
  const skinAttribute = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const d = nose([mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]]);
    skinAttribute[i] = 1 - Math.min(1, Math.max(0, (d - 0.001) / 0.004));
  }
  geometry.setAttribute('wet', new BufferAttribute(skinAttribute, 1));
  const material = new MeshStandardNodeMaterial();
  const wet = varying(attribute('wet', 'float'));
  const grain = mx_worley_noise_float(positionGeometry.div(0.0022));
  const bumps = vec3(mx_noise_float(positionGeometry.div(0.0016)), mx_noise_float(positionGeometry.div(0.0016).add(7)), mx_noise_float(positionGeometry.div(0.0016).add(13)));
  material.colorNode = mix(vec3(0.02, 0.012, 0.008), vec3(0.013, 0.01, 0.009), wet);
  material.roughnessNode = mix(float(0.9), smoothstep(0.3, 0.9, grain).mul(0.3).add(0.3), wet);
  material.normalNode = normalize(transformNormalToView(varying(normalGeometry)).add(bumps.mul(wet.mul(0.22))));
  const skin = new Mesh(geometry, material);
  skin.matrixAutoUpdate = false;
  skin.frustumCulled = false;

  const pose = createPose();
  pose.ground.value = -100;
  const fur = createFur(fuzz(mesh, 26000), pose);
  fur.mesh.material.mrtNode = null;
  fur.mesh.material.receivedShadowPositionNode = null;
  fur.mesh.receiveShadow = false;

  const move = new Matrix4();
  return {
    meshes: [skin, fur.mesh],
    update(camera, nod) {
      camera.updateMatrixWorld();
      move.makeTranslation(0, nod, 0).premultiply(camera.matrixWorld);
      skin.matrix.copy(move);
      skin.matrixWorldNeedsUpdate = true;
      pose.now[0].copy(move);
      pose.before[0].copy(move);
    },
  };
}
