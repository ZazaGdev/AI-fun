import { Box3, BufferAttribute, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4 } from 'three/webgpu';
import { attribute, cameraPosition, fract, float, max, abs, smoothstep } from 'three/tsl';

export const CELLS = 64;
const FINEST = 8;
const COARSEST = 16384;
// Cells of a metre and more were too coarse for the lip of a wave 50 m away, which then flickered.
const SPLIT = 4;
const MOST = 1600;

export function createPatches() {
  const geometry = new InstancedBufferGeometry();
  const corner = new Float32Array((CELLS + 1) ** 2 * 3);
  for (let j = 0; j <= CELLS; j++) for (let i = 0; i <= CELLS; i++) corner.set([i, 0, j], (j * (CELLS + 1) + i) * 3);
  const index = [];
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const a = j * (CELLS + 1) + i;
      const b = a + CELLS + 1;
      if ((i + j) % 2) index.push(a, b, a + 1, a + 1, b, b + 1);
      else index.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  geometry.setAttribute('position', new BufferAttribute(corner, 3));
  geometry.setIndex(index);
  const places = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  places.setUsage(DynamicDrawUsage);
  geometry.setAttribute('place', places);
  const frustum = new Frustum();
  const matrix = new Matrix4();
  const box = new Box3();

  function update(camera) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const { x, y, z } = camera.position;
    let count = 0;
    const visit = (px, pz, size) => {
      box.min.set(px - 9, -14, pz - 9);
      box.max.set(px + size + 9, 24, pz + size + 9);
      if (!frustum.intersectsBox(box)) return;
      const away = Math.max(px - x, x - px - size, pz - z, z - pz - size, Math.abs(y) * 0.8);
      if (size > FINEST && away < SPLIT * size) {
        const half = size / 2;
        visit(px, pz, half);
        visit(px + half, pz, half);
        visit(px, pz + half, half);
        visit(px + half, pz + half, half);
      } else if (count < MOST) places.array.set([px, pz, size / CELLS, size], count++ * 4);
    };
    for (const a of [-1, 0]) for (const b of [-1, 0]) visit(a * COARSEST, b * COARSEST, COARSEST);
    places.needsUpdate = true;
    places.clearUpdateRanges();
    places.addUpdateRange(0, count * 4);
    geometry.instanceCount = count;
  }

  const place = attribute('place', 'vec4');
  const grid = attribute('position', 'vec3').xz;
  const raw = place.xy.add(grid.mul(place.z));
  const away = max(max(abs(raw.x.sub(cameraPosition.x)), abs(raw.y.sub(cameraPosition.z))), abs(cameraPosition.y).mul(0.8));
  const bend = smoothstep(place.w.mul(SPLIT + 1.1), place.w.mul(SPLIT * 2), away);
  const xz = place.xy.add(grid.sub(fract(grid.mul(0.5)).mul(2).mul(bend)).mul(place.z));
  return { geometry, update, xz, cell: place.z.mul(float(1).add(bend)) };
}
