import { BufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Sphere, Vector3 } from 'three/webgpu';

export const STRIDE = 16;
export const NAMES = ['aRoot', 'aLean', 'aTint', 'aMore'];

export function stripGeometry(data, pieces, sphere) {
  const geometry = new InstancedBufferGeometry();
  const points = new Float32Array((pieces + 1) * 2 * 3);
  const indices = [];
  for (let r = 0; r <= pieces; r++) {
    points.set([r / pieces, -0.5, 0, r / pieces, 0.5, 0], r * 6);
    if (r < pieces) {
      const a = r * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geometry.setAttribute('position', new BufferAttribute(points, 3));
  geometry.setIndex(indices);
  const buffer = new InstancedInterleavedBuffer(data instanceof Float32Array ? data : new Float32Array(data), STRIDE);
  NAMES.forEach((name, i) => geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, 4, i * 4)));
  geometry.instanceCount = data.length / STRIDE;
  geometry.boundingSphere = sphere ?? new Sphere(new Vector3(), 1e3);
  return geometry;
}
