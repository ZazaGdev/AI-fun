import { Vector3 } from 'three/webgpu';
import { clamp, dot, float, inverseSqrt, mix, smoothstep, sqrt, texture3D, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { HIT_POINT, ease } from '../event/script.js';
import { BILLOW_MEAN } from './billows.js';
import { cycleAt } from './flow.js';
import { CELLS } from './grid.js';

export const EXTINCTION = 0.45;
const CUT = 2;
const CRUST = 0.02;

export const levelOf = (held) => sqrt(held).mul(0.8).min(1.5);

export const bulkSigma = (m) => {
  const held = m.x.add(m.y);
  return smoothstep(-0.1, 0.3, levelOf(held).sub(0.66)).mul(clamp(held, 0.6, 2.5)).add(m.y.mul(0.3)).mul(EXTINCTION);
};

export function createSurface({ sim, billows }) {
  const origin = uniform(new Vector3());
  const cell = uniform(1.4);
  const since = uniform(0);
  const sets = [0, 1].map(() => ({ weight: uniform(1), tile: uniform(20), offset: uniform(new Vector3()) }));
  const soft = uniform(0.1);
  // The fluid spreads its matter thinner and thinner: without this the lobes give way to veils far too early.
  const gather = uniform(1);
  const size = vec3(...CELLS);
  const mean = vec4(...BILLOW_MEAN);

  const uvwOf = (p) => p.sub(origin).div(size.mul(cell));
  const driftAt = (uvw) => sim.drift.map((map) => texture3D(map, uvw, 0).xyz.toVar());

  function noiseAt(p, drift) {
    const [a, b] = sets.map(({ tile, offset }, k) => texture3D(billows, p.sub(vec3(...HIT_POINT)).sub(drift[k]).div(tile).add(offset), 0));
    const [wa, wb] = [sets[0].weight, sets[1].weight];
    // Divided by the length of the weights, or the mix of two noises is flat half of the time.
    return mean.add(a.sub(mean).mul(wa).add(b.sub(mean).mul(wb)).mul(inverseSqrt(wa.mul(wa).add(wb.mul(wb)))));
  }

  const billowOf = (n) => dot(n.xyz, vec3(0.5, 0.3, 0.2));
  // A fourth and fifth size of lobes, from the same volume read finer. Only the skin needs them.
  const grainOf = (p, drift) => {
    const k = sets[0].weight.greaterThan(sets[1].weight);
    const at = p.sub(vec3(...HIT_POINT)).sub(k.select(drift[0], drift[1])).div(k.select(sets[0].tile, sets[1].tile));
    const own = dot(texture3D(billows, at.mul(4.3).add(0.37), 0).yz, vec2(0.6, 0.4));
    // Gone while the sets change places, or the whole skin would jump in one picture.
    return mix(mean.x, own, smoothstep(0, 0.5, sets[0].weight.sub(sets[1].weight).abs()));
  };

  function density(m, n, grain = BILLOW_MEAN[0]) {
    const held = m.x.add(m.y).toVar();
    const billow = billowOf(n).toVar();
    const level = levelOf(held.mul(gather)).toVar();
    // Much at the edge and little inside, or the creases go right through and leave holes and rings.
    const cut = billow.oneMinus().add(float(grain).oneMinus().mul(0.22)).mul(CUT).mul(smoothstep(0.55, 1.35, level).mul(0.5).oneMinus());
    const inside = level.sub(cut).sub(CRUST).toVar();
    const share = m.y.div(held.max(1e-3)).toVar();
    const firm = smoothstep(0, soft, inside).mul(clamp(held.mul(gather.sqrt()), 0.6, 2.5)).toVar();
    const thin = smoothstep(0.45, 0.04, held).mul(smoothstep(0.34, 0.8, n.w)).mul(held).mul(mix(0.35, 1.6, smoothstep(12, 60, since)));
    return vec4(firm.add(thin).mul(share.mul(0.7).add(1)).mul(EXTINCTION), share, inside, billow);
  }

  function update(steps, box, age, shownSince) {
    origin.value.set(...box.origin);
    cell.value = box.cell;
    since.value = shownSince;
    gather.value = 1 + 1.6 * ease(14, 45, age) + 1.8 * ease(58, 120, age) - 2.4 * ease(155, 235, age);
    let width = 0;
    let total = 0;
    sets.forEach((set, k) => {
      const cycle = cycleAt(age, k);
      set.weight.value = cycle.weight;
      set.tile.value = cycle.lobe * 4;
      set.offset.value.set(...cycle.offset);
      width += cycle.weight * cycle.lobe;
      total += cycle.weight;
    });
    soft.value = Math.min(0.22, Math.max(0.05, (CUT * 2) / (width / total)));
  }

  return { origin, cell, since, uvwOf, driftAt, noiseAt, grainOf, density, update, size };
}
