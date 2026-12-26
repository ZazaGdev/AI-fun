import { BufferAttribute, Matrix4, Mesh, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, mx_worley_noise_float, positionGeometry, smoothstep, transformNormalToView, normalGeometry, normalize, varying, vec3 } from 'three/tsl';
import { createFur } from '../fur/strands.js';
import { STRIDE } from '../fur/roots.js';
import { createPose } from './pose-uniforms.js';
import { surfaceNets } from './surface-nets.js';
import { ellipsoid, roundCone, smin } from './paw-shape.js';
import { randomFrom } from '../place/noise.js';
import { geometryOf } from './materials.js';

const CLOSED = { lift: 0, open: 0 };

const NOSE = [0, -0.155, -0.248];
// Wider than round, because the muzzle has to fill its share of the lower edge without coming closer to the eye.
const WIDE = 1.3;
const NOSTRILS = [-1, 1].map((side) => [side * 0.022, -0.141, -0.25]);

function nose(at) {
  const p = [at[0] / WIDE, at[1], at[2]];
  let d = ellipsoid(p, NOSE, [0.03, 0.02, 0.021]);
  d = smin(d, ellipsoid(p, [0, -0.17, -0.252], [0.02, 0.022, 0.016]), 0.008);
  for (const n of NOSTRILS) d = -smin(-d, ellipsoid(p, n, [0.0075, 0.009, 0.015]), 0.003);
  return d;
}

function snout(at) {
  const p = [at[0] / WIDE, at[1], at[2]];
  let d = roundCone(p, [0, -0.159, -0.085], [0, -0.169, -0.208], 0.05, 0.032);
  d = smin(d, ellipsoid(p, [0, -0.191, -0.2], [0.046, 0.026, 0.036]), 0.016);
  return smin(d, nose(at) + 0.0015, 0.004);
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
    if (nose(root.toArray()) < 0.008) continue;
    const n = mixed(N).normalize();
    const flow = new Vector3(n.x * 0.25, -0.1, -1).addScaledVector(n, n.z - n.x * n.x * 0.25).normalize();
    const T0 = flow.clone().multiplyScalar(0.85).addScaledVector(n, 0.24).add(new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.4)).normalize();
    const length = (0.009 + random() * 0.007) * (1 - 0.45 * Math.max(0, 1 - (root.z + 0.228) / 0.02));
    const bend = flow.clone().multiplyScalar(0.4);
    data.push(...root.toArray(), length, n.x, n.y, n.z, random(), T0.x, T0.y, T0.z, 1, ...bend.toArray(), 0.8 + random() * 0.4,
      0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0.45 + random() * 0.5, 1.15, random() * 6, 0.3);
  }
  return new Float32Array(data);
}

// Only the upper jaw: from the bear's own eyes the lower one is hidden, and its teeth beside the snout read as a boar's tusks.
const PIVOT = [0, -0.17, -0.05];
const liftOf = (nod, { lift, open }) => new Matrix4().makeTranslation(PIVOT[0], PIVOT[1] + nod + 0.008 * lift, PIVOT[2])
  .multiply(new Matrix4().makeScale(1 - 0.16 * lift, 1, 1))
  .multiply(new Matrix4().makeRotationX((0.39 + 0.12 * open) * lift))
  .multiply(new Matrix4().makeTranslation(-PIVOT[0], -PIVOT[1], -PIVOT[2]));
// So near the eye a hair of the paws' width looks like a bristle.
const FINE = 0.5;

export function createMuzzle() {
  const mesh = surfaceNets(snout, [-0.095, -0.235, -0.285], [0.095, -0.08, -0.02], 0.0022);
  const count = mesh.positions.length / 3;
  const geometry = geometryOf({ ...mesh, bones: new Float32Array(count * 4), weights: new Float32Array(count * 4) });
  const skinAttribute = new Float32Array(count);
  const dark = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const d = nose([mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]]);
    skinAttribute[i] = 1 - Math.min(1, Math.max(0, (d - 0.001) / 0.004));
    const hole = Math.min(...NOSTRILS.map((n) => ellipsoid([mesh.positions[i * 3] / WIDE, mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]], n, [0.0075, 0.009, 0.015])));
    dark[i] = 1 - Math.min(1, Math.max(0, hole / 0.004));
  }
  geometry.setAttribute('wet', new BufferAttribute(skinAttribute, 1));
  geometry.setAttribute('hole', new BufferAttribute(dark, 1));
  const pose = createPose();
  pose.ground.value = -100;
  const material = new MeshStandardNodeMaterial();
  const wet = varying(attribute('wet', 'float'));
  const grain = mx_worley_noise_float(positionGeometry.div(0.0022));
  const bumps = vec3(mx_noise_float(positionGeometry.div(0.0016)), mx_noise_float(positionGeometry.div(0.0016).add(7)), mx_noise_float(positionGeometry.div(0.0016).add(13)));
  material.colorNode = mix(vec3(0.11, 0.068, 0.036).mul(float(1).sub(pose.wet.mul(0.4))), vec3(0.085, 0.062, 0.048).mul(grain.mul(0.7).add(0.62)), wet)
    .mul(float(1).sub(varying(attribute('hole', 'float')).mul(0.92)));
  material.roughnessNode = mix(float(0.9), smoothstep(0.3, 0.9, grain).mul(0.2).add(0.52), wet);
  material.normalNode = normalize(transformNormalToView(varying(normalGeometry)).add(bumps.mul(wet.mul(0.34))));
  const skin = new Mesh(geometry, material);
  skin.matrixAutoUpdate = false;
  skin.frustumCulled = false;

  const fur = createFur(fuzz(mesh, 64000), pose, FINE);
  fur.mesh.material.mrtNode = null;
  fur.mesh.material.receivedShadowPositionNode = null;
  fur.mesh.receiveShadow = false;

  const move = new Matrix4();
  return {
    meshes: [skin, fur.mesh],
    wet(amount) {
      pose.wet.value = amount;
    },
    update(camera, nod, jaws = CLOSED) {
      camera.updateMatrixWorld();
      move.multiplyMatrices(camera.matrixWorld, liftOf(nod, jaws));
      skin.matrix.copy(move);
      skin.matrixWorldNeedsUpdate = true;
      pose.now[0].copy(move);
      pose.before[0].copy(move);
    },
  };
}
