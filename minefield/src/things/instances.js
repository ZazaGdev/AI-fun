import { InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { attribute } from 'three/tsl';
import { SQUARES } from '../field/layout.js';
import { turned } from '../field/sod-pose.js';

// All of an instance in one buffer, because a pipeline takes no more than 8 vertex buffers.
export function moving(extra = []) {
  const names = ['sAt', 'sTurn', 'sAtBefore', 'sTurnBefore', ...extra];
  const stride = names.length * 4;
  const buffer = new InstancedInterleavedBuffer(new Float32Array(SQUARES * stride), stride);
  return {
    buffer,
    attributes: Object.fromEntries(names.map((name, i) => [name, new InterleavedBufferAttribute(buffer, 4, i * 4)])),
    at: (name, slot) => slot * stride + names.indexOf(name) * 4,
  };
}

export function instanced(base, attributes) {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(base.index);
  for (const [name, buffer] of Object.entries(base.attributes)) geometry.setAttribute(name, buffer);
  for (const [name, buffer] of Object.entries(attributes)) geometry.setAttribute(name, buffer);
  geometry.boundingSphere = new Sphere(new Vector3(), 12);
  geometry.instanceCount = SQUARES;
  return geometry;
}

export function meshOf(geometry, material) {
  const mesh = new Mesh(geometry, material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false, visible: false });
  return mesh;
}

export function stands(local) {
  const place = (at, turn) => turned(local, attribute(turn, 'vec4')).add(attribute(at, 'vec4').xyz);
  return { position: place('sAt', 'sTurn'), before: place('sAtBefore', 'sTurnBefore') };
}
