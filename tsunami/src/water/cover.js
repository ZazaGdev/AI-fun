import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, If, atomicLoad, atomicStore, bool, float, globalId, int, select, storage, texture, uint, uniform, vec2, vec4 } from 'three/tsl';
import { gridUv } from './shape.js';

const CELL = 0.25;
// Has to reach as far as the front pushes its water forward in shape.js, because the drawn wall over the camera comes from there.
const REACH = 6;
const CELLS = Math.round((2 * REACH) / CELL);
const POINTS = CELLS + 1;

/** On the card, because the copy that the page can read is late and lacks the pushed wall: a viewer in the front saw it hollow. */
export function createCover(renderer, { shape, dress, covered }) {
  const answer = storage(covered, 'float', 1);
  const found = storage(new StorageBufferAttribute(new Uint32Array(1), 1), 'uint', 1).toAtomic();
  const points = storage(new StorageBufferAttribute(new Float32Array(POINTS * POINTS * 4), 4), 'vec4', POINTS * POINTS);
  const [x, y, z] = [uniform(0), uniform(0), uniform(0)];
  const threads = Math.ceil(POINTS / 8);

  const place = Fn(() => {
    const [i, j] = [int(globalId.x), int(globalId.y)];
    If(i.lessThan(POINTS).and(j.lessThan(POINTS)), () => {
      const xz = vec2(x, z).add(vec2(globalId.xy).mul(CELL).sub(REACH)).toVar();
      const wet = texture(dress.flow, gridUv(xz), 0).x.greaterThan(-15);
      const at = shape.surface(xz, float(CELL / 2)).sub(vec4(x, y, z, 0).xyz);
      points.element(j.mul(POINTS).add(i)).assign(vec4(at, select(wet, 1, 0)));
    });
  })().compute([threads, threads], [8, 8]);

  const over = (a, b, c) => {
    const side = (p, q) => p.x.mul(q.z).sub(p.z.mul(q.x));
    const [u, v, w] = [side(b, c).toVar(), side(c, a).toVar(), side(a, b).toVar()];
    const area = u.add(v).add(w).toVar();
    const inside = u.mul(area).greaterThanEqual(0).and(v.mul(area).greaterThanEqual(0)).and(w.mul(area).greaterThanEqual(0));
    const high = u.mul(a.y).add(v.mul(b.y)).add(w.mul(c.y)).mul(area).greaterThan(0);
    return area.abs().greaterThan(1e-7).and(inside).and(high).and(a.w.mul(b.w).mul(c.w).greaterThan(0.5));
  };
  const cross = Fn(() => {
    const [i, j] = [int(globalId.x), int(globalId.y)];
    If(i.lessThan(CELLS).and(j.lessThan(CELLS)), () => {
      const [a, b, c, d] = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([m, n]) => points.element(j.add(n).mul(POINTS).add(i.add(m))).toVar());
      const hit = bool(over(a, b, c)).or(over(b, d, c));
      If(hit, () => { atomicStore(found.element(0), uint(1)); });
    });
  })().compute([threads, threads], [8, 8]);

  const settle = Fn(() => {
    answer.element(0).assign(float(atomicLoad(found.element(0))));
    atomicStore(found.element(0), uint(0));
  })().compute(1);

  return {
    look(camera) {
      [x.value, y.value, z.value] = camera.position.toArray();
      renderer.compute([place, cross, settle]);
    },
  };
}
