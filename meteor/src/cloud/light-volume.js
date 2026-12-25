import { Vector3 } from 'three/webgpu';
import {
  Loop, exp, float, int, ivec3, clamp, max, step, texture3D, texture3DLoad, textureStore, uniform, vec3, vec4,
} from 'three/tsl';
import { CELLS } from './grid.js';
import { createStorage, overCells } from './sim.js';
import { bulkSigma } from './surface.js';

export const LIGHT_CELLS = CELLS.map((n) => n / 2);
// In cells: nearer than this the march lights a point by itself, so this volume starts there or counts twice.
export const NEAR = 6.4;

const SUN_STEPS = 13;
const SKY_WAYS = [[0, 1, 0], [0.7, 0.71, 0], [-0.7, 0.71, 0], [0, 0.71, 0.7], [0, 0.71, -0.7]];
const SKY_REACH = [2, 6, 14, 30];

export function createLightVolume(renderer, matter, sun) {
  const [a, b] = [createStorage(LIGHT_CELLS), createStorage(LIGHT_CELLS)];
  const cell = uniform(1.4);
  const size = vec3(...CELLS);
  const coarse = vec3(...LIGHT_CELLS);
  const last = ivec3(...LIGHT_CELLS.map((n) => n - 1));
  const sunWay = uniform(new Vector3().copy(sun));
  const inside = (uvw) => step(uvw.sub(0.5).abs().x.max(uvw.sub(0.5).abs().y).max(uvw.sub(0.5).abs().z), float(0.5));

  const gather = overCells(LIGHT_CELLS, (id) => {
    const uvw = vec3(id).add(0.5).div(coarse).toVar();
    const reach = size.mul(cell).toVar();
    const tauAt = (at) => bulkSigma(texture3D(matter, at, 0)).mul(inside(at));

    const tau = float(0).toVar();
    const far = cell.mul(NEAR).toVar();
    const stride = cell.mul(1.6).toVar();
    Loop(SUN_STEPS, () => {
      const at = uvw.add(sunWay.mul(far.add(stride.mul(0.6))).div(reach));
      tau.addAssign(tauAt(at).mul(stride));
      far.addAssign(stride);
      stride.mulAssign(1.2);
    });

    const open = float(0).toVar();
    for (const way of SKY_WAYS) {
      const thick = float(0).toVar();
      let before = 0;
      for (const out of SKY_REACH) {
        thick.addAssign(tauAt(uvw.add(vec3(...way).mul(cell.mul(out)).div(reach))).mul(cell.mul(out - before)));
        before = out;
      }
      open.addAssign(exp(thick.mul(-0.4)).div(SKY_WAYS.length));
    }

    const glow = texture3D(matter, uvw, 0).w;
    const fine = ivec3(id).mul(2).toVar();
    const held = float(0).toVar();
    for (let k = 0; k < 8; k++) {
      const m = texture3DLoad(matter, fine.add(ivec3(k & 1, (k >> 1) & 1, k >> 2))).toVar();
      held.assign(max(held, m.x.add(m.y).add(m.w)));
    }
    textureStore(a, id, vec4(tau.min(30), open, glow, held)).toWriteOnly();
  });

  const blur = (from, to, wide) => overCells(LIGHT_CELLS, (id) => {
    const c = ivec3(id).toVar();
    const at = (x, y, z) => texture3DLoad(from, clamp(c.add(ivec3(x, y, z).mul(int(wide))), ivec3(0), last)).toVar();
    const own = at(0, 0, 0);
    const near = [at(1, 0, 0), at(-1, 0, 0), at(0, 1, 0), at(0, -1, 0), at(0, 0, 1), at(0, 0, -1)];
    const glow = near.reduce((sum, n) => sum.add(n.z), own.z.mul(1.5)).div(7.5);
    const held = near.reduce((most, n) => max(most, n.w), own.w);
    textureStore(to, id, vec4(own.x, own.y, glow, held)).toWriteOnly();
  });

  const passes = [gather, blur(a, b, 1), blur(b, a, 2), blur(a, b, 3)];

  return {
    map: b,
    passes,
    update(cellSize) {
      cell.value = cellSize;
      renderer.compute(passes);
    },
  };
}
