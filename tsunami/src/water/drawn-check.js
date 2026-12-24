import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, float, globalId, int, select, storage, texture, vec2, vec4 } from 'three/tsl';
import { GRID } from '../ground/height.js';
import { gridUv } from './shape.js';

export function createDrawnCheck(renderer, { shape, sim }) {
  const { nx, nz, dx, x0, z0 } = GRID;
  const attribute = new StorageBufferAttribute(new Float32Array(nx * nz * 4), 4);
  const out = storage(attribute, 'vec4', nx * nz);
  const { state } = sim.solver;
  const read = Fn(() => {
    const [i, j] = [int(globalId.x), int(globalId.y)];
    const k = j.mul(nx).add(i);
    const xz = vec2(globalId.xy).add(0.5).mul(dx).add(vec2(x0, z0));
    const me = state.element(k).toVar();
    const around = texture(sim.dress.broad, gridUv(xz), 0).toVar();
    const mean = select(around.y.greaterThan(0.05), around.x.div(around.y.max(0.05)), float(1000));
    // A film on a roof is left out, because its drawn level lies hidden inside the building.
    const shown = select(texture(sim.dress.flow, gridUv(xz), 0).y.greaterThan(0.01), me.x, 0);
    out.element(k).assign(vec4(shape.surface(xz, float(dx)).y, shown, me.x.add(me.w), select(around.z.greaterThan(0.02), mean, float(1000))));
  })().compute([Math.ceil(nx / 8), Math.ceil(nz / 8)], [8, 8]);

  return async () => {
    renderer.compute(read);
    const data = new Float32Array(await renderer.getArrayBufferAsync(attribute));
    const worst = { rise: 0, riseAt: null, stand: 0, standAt: null };
    for (let k = 0; k < data.length; k += 4) {
      const [drawn, depth, level, mean] = data.subarray(k, k + 4);
      if (depth < 0.05 || drawn < -15) continue;
      const at = () => [x0 + ((k / 4) % nx) * dx, z0 + Math.floor(k / 4 / nx) * dx];
      if (drawn - level > worst.rise) Object.assign(worst, { rise: drawn - level, riseAt: at() });
      if (mean < 999 && drawn - mean > worst.stand) Object.assign(worst, { stand: drawn - mean, standAt: at(), standIn: { drawn, depth, level, mean } });
    }
    return worst;
  };
}
