import { Fn, If, atomicAdd, atomicMax, atomicStore, bitcast, float, instanceIndex, instancedArray, int, ivec3, length, max, texture3DLoad, uint, uniform, vec2 } from 'three/tsl';
import { Vector2 } from 'three/webgpu';
import { CELL, CELLS, ORIGIN } from './grid.js';
import { overCells } from './sim.js';

const EVERY = 2;
const SEEN = 0.1;
const SCALE = 64;
const [NX, NY, NZ] = CELLS;

export function createProbe(renderer, sim) {
  const coarse = CELLS.map((n) => n / EVERY);
  const slice = instancedArray(coarse[0] * coarse[1] * coarse[2], 'float');
  const tally = instancedArray(8, 'uint').toAtomic();
  const middle = uniform(new Vector2());
  const reset = Fn(() => { atomicStore(tally.element(instanceIndex), uint(0)); })().compute(8);

  const sample = overCells(coarse, (id) => {
    const at = id.x.add(id.y.mul(coarse[0])).add(id.z.mul(coarse[0] * coarse[1]));
    const m = texture3DLoad(sim.matter, ivec3(id).mul(EVERY));
    slice.element(at).assign(m.x.add(m.y));
  });

  const count = overCells(CELLS, (id) => {
    const m = texture3DLoad(sim.matter, ivec3(id)).toVar();
    const v = texture3DLoad(sim.velocity, ivec3(id)).toVar();
    const broken = (x) => bitcast(x, 'uint').bitAnd(uint(0x7f800000)).equal(uint(0x7f800000));
    If(broken(m.x).or(broken(m.y)).or(broken(m.z)).or(broken(v.x)).or(broken(v.y)).or(broken(v.z)), () => { atomicAdd(tally.element(0), uint(1)); });
    atomicAdd(tally.element(1), uint(m.x.mul(SCALE).add(0.5)));
    atomicAdd(tally.element(2), uint(m.y.mul(SCALE).add(0.5)));
    If(id.y.equal(0), () => { atomicMax(tally.element(3), uint(max(v.y.negate(), 0).mul(1000))); });
    If(m.x.add(m.y).greaterThan(SEEN), () => {
      atomicMax(tally.element(4), id.y.add(1));
      If(id.y.lessThan(uint(3)), () => {
        const place = vec2(float(int(id.x)), float(int(id.z))).add(0.5).mul(CELL).add(vec2(ORIGIN[0], ORIGIN[2]));
        atomicMax(tally.element(5), uint(length(place.sub(middle)).mul(1000)));
      });
    });
  });

  return {
    async read(x = 0, z = 0) {
      middle.value.set(x, z);
      renderer.compute([reset, sample, count]);
      const [bad, dust, earth, down, top, front] = new Uint32Array(await renderer.getArrayBufferAsync(tally.value));
      return {
        steps: sim.steps,
        bad,
        dust: dust / SCALE,
        earth: earth / SCALE,
        down: down / 1000,
        top: top * CELL,
        front: front / 1000,
        slice: Array.from(new Float32Array(await renderer.getArrayBufferAsync(slice.value))),
      };
    },
  };
}
