import { StorageBufferAttribute, Vector4 } from 'three/webgpu';
import { Fn, If, abs, atomicMax, float, instanceIndex, int, length, max, smoothstep, storage, uint, uniform, uniformArray, vec2 } from 'three/tsl';
import { GRID } from '../ground/height.js';

const [MOST, SIDE] = [64, 24];
const { nx, nz, dx, x0, z0 } = GRID;
// In kg: lighter things churn less, because the current takes them along before they can hold it up. By their size alone the
// parasols and sunbeds on the beach, set out in rows, turned into two white rectangles of foam as soon as the front was over them.
const CHURNS = 160;
export const churnOf = (mass, pace) => Math.min(1, pace / 3) * Math.min(1, mass / CHURNS);

export function createStir(renderer) {
  const attribute = new StorageBufferAttribute(new Uint32Array(nx * nz), 1);
  const marks = storage(attribute, 'uint', nx * nz).toAtomic();
  const places = uniformArray(Array.from({ length: MOST }, () => new Vector4()), 'vec4');
  const pushes = uniformArray(Array.from({ length: MOST }, () => new Vector4()), 'vec4');
  const step = uniform(1, 'uint');
  // The step number sits above the amount, so that marks of earlier steps count for nothing without clearing the grid.
  const splash = Fn(() => {
    const one = int(instanceIndex).div(SIDE * SIDE);
    const cell = int(instanceIndex).mod(SIDE * SIDE);
    const place = places.element(one).toVar();
    const push = pushes.element(one).toVar();
    If(push.z.greaterThan(0.02), () => {
      const i = place.x.sub(x0).div(dx).floor().toInt().add(cell.mod(SIDE)).sub(SIDE / 2).toVar();
      const j = place.y.sub(z0).div(dx).floor().toInt().add(cell.div(SIDE)).sub(SIDE / 2).toVar();
      const from = vec2(float(i), float(j)).add(0.5).mul(dx).add(vec2(x0, z0)).sub(place.xy).toVar();
      const along = from.dot(push.xy).toVar();
      const across = abs(from.x.mul(push.y).sub(from.y.mul(push.x)));
      const r = length(from);
      const bow = smoothstep(0.55, 0, abs(r.sub(place.z))).mul(smoothstep(0.2, -0.6, along.div(place.z)));
      const wake = smoothstep(0.7, 0.1, abs(across.sub(place.w.mul(0.8)))).mul(smoothstep(-0.3, 0.6, along)).mul(smoothstep(5.8, 1.5, along));
      const amount = max(bow, wake.mul(0.6)).mul(push.z).saturate();
      If(i.greaterThanEqual(0).and(j.greaterThanEqual(0)).and(i.lessThan(nx)).and(j.lessThan(nz)).and(amount.greaterThan(0.02)), () => {
        atomicMax(marks.element(j.mul(nx).add(i)), step.mul(uint(256)).add(uint(amount.mul(250))));
      });
    });
  })().compute(MOST * SIDE * SIDE);
  const plain = storage(attribute, 'uint', nx * nz);
  const clear = Fn(() => { plain.element(instanceIndex).assign(uint(0)); })().compute(nx * nz);
  const reader = storage(attribute, 'uint', nx * nz).toReadOnly();

  return {
    attribute,
    at: (index) => { const v = reader.element(index); return v.div(uint(256)).equal(step).select(float(v.mod(uint(256))).div(250), 0); },
    next(bodies, water, number) {
      step.value = number + 1;
      let k = 0;
      for (const b of bodies) {
        if (k >= MOST) break;
        if (!b.awake || !(b.wet > 0.03) || b.size[0] * b.size[2] < 1.2) continue;
        const here = water(b.at[0], b.at[2]);
        if (!here) continue;
        const [u, w] = [here.u - b.speed[0], here.w - b.speed[2]];
        const pace = Math.hypot(u, w);
        const churn = churnOf(b.mass, pace);
        if (pace < 0.4 || churn < 0.03) continue;
        places.array[k].set(b.at[0], b.at[2], Math.hypot(b.size[0], b.size[2]) * 0.42, Math.min(b.size[0], b.size[2]) / 2);
        pushes.array[k++].set(u / pace, w / pace, churn, 0);
      }
      for (let n = k; n < MOST; n++) pushes.array[n].set(0, 0, 0, 0);
      if (k) renderer.compute(splash);
    },
    restart: () => renderer.compute(clear),
  };
}
