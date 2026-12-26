import { BufferAttribute, BufferGeometry, Mesh, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, float, mix, mx_fractal_noise_float, mx_noise_float, mx_worley_noise_float, normalize, positionGeometry, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { ownSpeed, sunWorld } from '../picture/frame.js';
import { inView } from '../fur/strands.js';
import { riverZone, wetAt } from '../place/wet.js';
import { meshBones, skinOf } from './pose-uniforms.js';

export const bare = uniform(0);

export function geometryOf(mesh) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  if (mesh.normals) geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  geometry.setAttribute('boneIds', new BufferAttribute(mesh.bones, 4));
  geometry.setAttribute('boneWeights', new BufferAttribute(mesh.weights, 4));
  if (mesh.pad) geometry.setAttribute('pad', new BufferAttribute(mesh.pad, 1));
  if (mesh.uvs) geometry.setAttribute('uv', new BufferAttribute(mesh.uvs, 2));
  geometry.setIndex(new BufferAttribute(mesh.indices, 1));
  if (!mesh.normals) geometry.computeVertexNormals();
  return geometry;
}

function skinned(material, pose) {
  const [ids, weights] = meshBones();
  const skin = skinOf(pose.nowNode, ids, weights);
  const position = skin.mul(vec4(positionGeometry, 1)).xyz;
  const normal = varying(skin.mul(vec4(attribute('normal', 'vec3'), 0)).xyz);
  material.positionNode = position;
  material.mrtNode = ownSpeed(position, skinOf(pose.beforeNode, ids, weights).mul(vec4(positionGeometry, 1)).xyz);
  return { position, normal: normalize(normal) };
}

const bumped = (normal, at, size, depth) => {
  const e = size * 0.2;
  const h = (p) => mx_noise_float(p.div(size));
  const here = h(at);
  const slope = vec3(h(at.add(vec3(e, 0, 0))).sub(here), h(at.add(vec3(0, e, 0))).sub(here), h(at.add(vec3(0, 0, e))).sub(here)).div(e);
  return normalize(normal.sub(slope.mul(depth)));
};

export function createSkin(geometry, pose) {
  const material = new MeshPhysicalNodeMaterial();
  const { position, normal } = skinned(material, pose);
  const pad = varying(attribute('pad', 'float'));
  const at = varying(positionGeometry);
  const plates = mx_worley_noise_float(at.div(0.0032));
  const crack = smoothstep(0.55, 0.85, plates);
  const leather = vec3(0.017, 0.012, 0.01).mul(mx_noise_float(at.div(0.009)).mul(0.35).add(1)).mul(float(1).sub(crack.mul(0.6)));
  const under = vec3(0.01, 0.006, 0.004);
  const hide = mix(under, leather, pad);
  const wet = wetAt(varying(position));
  material.colorNode = mix(hide.mul(mix(float(1), float(0.45), wet)), mix(vec3(0.17), vec3(0.05), pad), bare);
  material.specularIntensityNode = mix(mix(float(0), float(0.45), pad), float(0.6), wet);
  material.aoNode = mix(float(0.35), float(1), pad.max(bare));
  material.roughnessNode = mix(mix(float(0.92), mix(float(0.68), float(0.9), crack), pad), float(0.22), wet);
  const leathery = bumped(bumped(normal, at, 0.0024, 0.00045), at, 0.0011, 0.00016);
  material.normalNode = inView(normalize(mix(normal, leathery, pad.max(bare.mul(0.15)))));
  material.castShadowPositionNode = position.add(normal.mul(mix(float(0.009), float(0.001), pad.max(bare))));
  material.receivedShadowPositionNode = varying(position.add(sunWorld.mul(mix(float(0.022), float(0.003), pad.max(bare)))));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { frustumCulled: false, castShadow: true, receiveShadow: true });
  return mesh;
}

export function createHorn(geometry, pose) {
  const material = new MeshStandardNodeMaterial();
  const { position, normal } = skinned(material, pose);
  const at = varying(positionGeometry);
  const where = uv();
  const along = where.x;
  const around = where.y.mul(Math.PI * 2);
  const ring = vec3(around.cos().mul(9), around.sin().mul(9), along.mul(3));
  const groove = mx_fractal_noise_float(ring, 3);
  const scratch = smoothstep(0.55, 0.75, mx_noise_float(vec3(at.x.mul(900), at.y.mul(160), at.z.mul(420))));
  const dirt = smoothstep(0.05, 0.6, mx_fractal_noise_float(at.div(0.004), 3).add(float(0.45).sub(along)));
  const horn = mix(vec3(0.035, 0.024, 0.015), vec3(0.36, 0.26, 0.145), smoothstep(0.22, 0.88, along.add(groove.mul(0.18))));
  const worn = mix(horn, vec3(0.42, 0.35, 0.24), scratch.mul(0.45).add(smoothstep(0.93, 1, along).mul(0.4)));
  const color = mix(worn.mul(groove.mul(0.22).add(1)), vec3(0.05, 0.035, 0.02), dirt.mul(0.45));
  material.colorNode = mix(color, vec3(0.11), bare);
  // Horn lets light through, so that claws seen against the bright water are not black spikes.
  material.emissiveNode = horn.mul(along).mul(riverZone(varying(position))).mul(0.16);
  material.roughnessNode = float(0.34).add(dirt.mul(0.35)).add(scratch.mul(0.15)).add(groove.abs().mul(0.12));
  const lined = bumped(normal, vec3(ring.x.mul(0.001), ring.y.mul(0.001), ring.z.mul(0.0012)), 0.0012, 0.00014);
  material.normalNode = inView(normalize(mix(normal, lined, vec2(0.6).x)));
  material.castShadowPositionNode = position;
  material.receivedShadowPositionNode = varying(position.add(sunWorld.mul(0.0015)));
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { frustumCulled: false, castShadow: true, receiveShadow: true });
  return mesh;
}
