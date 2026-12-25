import {
  Fn, If, abs, atomicAdd, atomicMax, atomicStore, bitcast, float, globalId, instanceIndex, instancedArray, int, ivec3, max, min, texture3DLoad, uint, uvec3, vec4,
} from 'three/tsl';
import { CELLS, boxAt, sinceAt } from './grid.js';
import { overCells } from './sim.js';
import { HIT_POINT } from '../event/script.js';

const EVERY = 4;
const SEEN = 0.1;
const OUTER = 3;
const [NX, NY, NZ] = CELLS;

export function createProbe(renderer, sim) {
  const coarse = CELLS.map((n) => n / EVERY);
  const slice = instancedArray(coarse[0] * coarse[1] * coarse[2], 'vec4');
  const tally = instancedArray(8, 'uint').toAtomic();
  const reset = Fn(() => { atomicStore(tally.element(instanceIndex), uint(0)); })().compute(8);

  const sample = overCells(coarse, (id) => {
    const at = id.x.add(id.y.mul(coarse[0])).add(id.z.mul(coarse[0] * coarse[1]));
    slice.element(at).assign(texture3DLoad(sim.matter, ivec3(id).mul(EVERY).add(1)));
  });

  const count = overCells(CELLS, (id) => {
    const m = texture3DLoad(sim.matter, ivec3(id)).toVar();
    const v = texture3DLoad(sim.velocity, ivec3(id)).toVar();
    const broken = (x) => bitcast(x, 'uint').bitAnd(uint(0x7f800000)).equal(uint(0x7f800000));
    If(broken(m.x).or(broken(m.y)).or(broken(m.z)).or(broken(m.w)).or(broken(v.x)).or(broken(v.y)).or(broken(v.z)), () => {
      atomicAdd(tally.element(0), uint(1));
    });
    const outer = id.x.lessThan(OUTER).or(id.x.greaterThanEqual(NX - OUTER)).or(id.z.lessThan(OUTER)).or(id.z.greaterThanEqual(NZ - OUTER)).or(id.y.greaterThanEqual(NY - OUTER));
    If(outer, () => {
      atomicMax(tally.element(1), uint(max(max(m.x, m.y), m.w).mul(10000)));
    });
    If(m.x.add(m.y).greaterThan(SEEN), () => {
      atomicMax(tally.element(2), id.y.add(1));
      atomicMax(tally.element(3), id.x.add(1));
      atomicMax(tally.element(4), uint(NX).sub(id.x));
      atomicMax(tally.element(5), id.z.add(1));
      atomicMax(tally.element(6), uint(NZ).sub(id.z));
    });
  });

  const run = () => renderer.compute([reset, sample, count]);

  return {
    warm: run,
    async read() {
      run();
      const [bad, outer, top, east, west, south, north] = new Uint32Array(await renderer.getArrayBufferAsync(tally.value));
      const { cell, origin } = boxAt(sinceAt(sim.steps));
      const span = (high, low, cells) => (high ? (high - (cells - low)) * cell : 0);
      return {
        steps: sim.steps,
        cell,
        bad,
        outer: outer / 10000,
        top: top ? origin[1] + top * cell - HIT_POINT[1] : 0,
        wide: span(east, west, NX),
        deep: span(south, north, NZ),
        slice: new Float32Array(await renderer.getArrayBufferAsync(slice.value)),
      };
    },
  };
}
