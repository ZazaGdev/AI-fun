import { Vector2, Vector3 } from 'three/webgpu';
import { If, abs, clamp, cos, dot, exp, float, inverseSqrt, length, mix, sin, smoothstep, sqrt, texture, texture3D, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { HIT_POINT, ease } from '../event/script.js';
import { BILLOW_MEAN } from './billows.js';
import { cycleAt } from './flow.js';
import { ALOFT, CELLS, FLOOR, bodyAt, headDrift, headRing, turnAt } from './grid.js';
import { GRID } from './street-map.js';

export const EXTINCTION = 0.45;
const CUT = 2;
// Metres over which the finest noise repeats: its lobes are a tenth to a twenty-fifth of it.
export const FINE_TILE = 6;
// Cut deeper, the finest lobes break thin dust into grain and not into lobes.
const PITS = 0.16;
const CRUST = 0.02;
// Because the fluid's floor is one height and the ground is not: how far down and up the lookup may follow the land.
export const SINK = 12;
const RISE = 24;
const FOLLOWS_UP_TO = 70;

export const levelOf = (held) => sqrt(held).mul(0.8).min(1.5);

// One thickness for all that ask, otherwise veils would cast the shadow of a solid.
const sheer = uniform(1);
const VEILED = 2.2;
const STEM_FOLLOWS = 0.15;
const HEAD_FOLLOWS = 0.5;

export const bulkSigma = (m) => {
  const held = m.x.add(m.y);
  return smoothstep(-0.1, 0.3, levelOf(held).sub(0.66)).mul(clamp(held, 0.6, 2.5)).add(m.y.mul(0.3)).mul(sheer).mul(EXTINCTION);
};

export function createSurface({ sim, billows, land }) {
  const origin = uniform(new Vector3());
  const cell = uniform(1.4);
  const since = uniform(0);
  const sets = [0, 1].map(() => ({ weight: uniform(1), tile: uniform(20), offset: uniform(new Vector3()), even: uniform(new Vector3()), rolled: uniform(0) }));
  const headFrom = uniform(100);
  const carried = uniform(new Vector2());
  const evenly = uniform(new Vector3());
  const ring = uniform(new Vector3(30, 100, 30));
  const loosed = uniform(0);
  const soft = uniform(0.1);
  // The fluid spreads its matter thinner and thinner: without this the lobes give way to veils far too early.
  const gather = uniform(1);
  const veil = uniform(0);
  const bite = uniform(CUT);
  const size = vec3(...CELLS);
  const mean = vec4(...BILLOW_MEAN);
  const torn = uniform(0);
  const stretch = uniform(1);
  const gaps = uniform(0);
  // Lobes and drawn out noise give way less where the head is torn, because smooth streaks read as a blur of the camera.
  const smoothed = uniform(0);
  const drawnBy = uniform(0);
  const blurred = uniform(0);
  // The marches must reach past the box of the fluid, otherwise the veils end at its sides.
  const margin = uniform(0);
  const way = vec2(ALOFT[0], ALOFT[2]).normalize();
  const across = vec2(way.y.negate(), way.x);

  const uvwOf = (p) => p.sub(origin).div(size.mul(cell));

  // The fluid's cells are too coarse to keep a veil, so the old head is torn in the lookup: xyz is where the matter for a
  // place in the world lies, w the share of it that is there.
  const tornAt = (p) => {
    const out = vec4(p, 1).toVar();
    If(torn.greaterThan(0), () => {
      const rel = p.sub(vec3(...HIT_POINT)).toVar();
      const along = dot(rel.xz.sub(carried), way).toVar();
      const aside = dot(rel.xz.sub(carried), across).toVar();
      const high = smoothstep(headFrom.sub(180), headFrom.sub(80), rel.y).mul(torn).toVar();
      If(high.greaterThan(0), () => {
        // Broad waves only, because finer noise in a shift combs the cloud into hair and cell noise folds it into points.
        // Heights wave too, otherwise the veils lie level like drawn lines.
        const wave = sin(aside.mul(0.0083).add(along.mul(0.0041))).add(sin(along.mul(0.0097).sub(aside.mul(0.0035)).add(2.1))).mul(28).mul(high).toVar();
        const up = rel.y.add(wave).toVar();
        // The higher wind is the faster one, so the low layers hang back.
        const slid = sin(up.mul(0.031).add(sin(aside.mul(0.0072)).mul(1.9))).mul(125)
          .add(sin(up.mul(0.017).sub(aside.mul(0.0118)).add(since.mul(0.004)).add(4)).mul(95))
          .add(up.sub(headFrom.add(80)).mul(0.8));
        const back = along.sub(slid.mul(high)).div(mix(float(1), stretch, high)).toVar();
        const side = aside.div(high.mul(0.25).add(1)).toVar();
        const shifted = p.xz.add(way.mul(back.sub(along))).add(across.mul(side.sub(aside))).toVar();
        // Read where the matter lies and not where it is seen, so that the gaps are drawn out with it and do not slide through.
        const tilted = up.sub(back.mul(0.07)).toVar();
        // Broad across and thin in height, otherwise lanes behind one another fill each other's gaps.
        const lane = texture3D(billows, vec3(side.div(850), tilted.div(290), back.div(3600).add(0.13)), 0).a.toVar();
        const broken = texture3D(billows, vec3(side.div(430), up.div(330), back.div(800).add(0.57)), 0).a;
        const fray = texture3D(billows, vec3(side.div(330), tilted.div(240), back.div(700)), 0).toVar();
        const field = lane.mul(0.6).add(broken.mul(0.4)).add(fray.a.sub(0.5).mul(0.42)).add(fray.y.sub(0.68).mul(0.09));
        const cores = mix(float(0.55), fray.x.mul(2.6).sub(0.65).max(0.15), smoothstep(0.48, 0.64, lane));
        const tail = smoothstep(90, 270, abs(back)).toVar();
        const low = gaps.add(tail.mul(0.03)).add(0.465).toVar();
        const share = smoothstep(low, low.add(0.11), field).mul(2.4).mul(cores).mul(tail.mul(-0.45).add(1));
        out.assign(vec4(shifted.x, p.y.add(wave), shifted.y, mix(float(1), share, high)));
      });
    });
    return out;
  };
  // Where the cloud's own data for a place in the world lies. Not before the crater has opened, or the first fire would hang in a hole.
  const lowered = (p) => {
    const drop = float(0).toVar();
    If(p.y.lessThan(FLOOR + FOLLOWS_UP_TO + RISE), () => {
      const ground = texture(land, p.xz.sub(vec2(GRID.x0, GRID.z0)).div(GRID.cells * GRID.cell), 0).r.toVar();
      const near = smoothstep(FOLLOWS_UP_TO, 6, p.y.sub(ground));
      drop.assign(clamp(ground.sub(FLOOR), -SINK, RISE).mul(near).mul(smoothstep(0.4, 2, since)));
    });
    return vec3(p.x, p.y.sub(drop), p.z);
  };
  const followsAt = (height) => {
    // Full following must start above the underside, because the rim sinks beside a rising stem and that shear draws carried noise into hair.
    const inHead = smoothstep(headFrom, headFrom.add(100), height);
    return mix(float(1), mix(float(STEM_FOLLOWS), float(HEAD_FOLLOWS), inHead), loosed);
  };
  // What the eye follows is the lobes, and they go along with the fluid only in part.
  const speedAt = (p) => mix(evenly, texture3D(sim.velocity, uvwOf(p), 0).xyz, followsAt(p.y.sub(HIT_POINT[1])));
  // The stem's shear combs carried noise into hair, so that late on it follows mostly the whole cloud's even motion.
  // The maps hold the noise's way up to the last step, so ahead, the way from the picture to that step, is given back:
  // left out, the noise runs on between two steps and snaps back at each.
  const driftAt = (uvw, ahead) => {
    const rel = origin.add(uvw.mul(size).mul(cell)).sub(ahead).sub(vec3(...HIT_POINT)).toVar();
    const height = rel.y;
    const own = followsAt(height).toVar();

    const axis = rel.xz.sub(carried).toVar();
    const rad = length(axis).max(0.5).toVar();
    const out = axis.div(rad).toVar();
    const off = vec2(rad.sub(ring.x), height.sub(ring.y)).toVar();
    const within = exp(dot(off, off).div(ring.z.mul(ring.z)).mul(-0.7)).mul(smoothstep(0, ring.x, rad)).toVar();

    return sim.drift.map((map, k) => {
      // The fluid rolls the head too little to be seen, and it cannot turn the noise far without combing it out.
      const angle = sets[k].rolled.mul(within).toVar();
      const [c, s] = [cos(angle), sin(angle)];
      const r = off.x.mul(c).sub(off.y.mul(s)).sub(off.x);
      const y = off.x.mul(s).add(off.y.mul(c)).sub(off.y);
      return mix(sets[k].even.add(ahead), texture3D(map, uvw, 0).xyz, own).sub(vec3(out.x.mul(r), y, out.y.mul(r))).toVar();
    });
  };

  const downwind = vec3(...ALOFT).normalize();
  // The noise of old dust must be drawn out along the wind, because round noise there reads as a cluster of spots.
  const drawn = (q) => q.sub(downwind.mul(dot(q, downwind)).mul(drawnBy));

  function noiseAt(p, drift) {
    const [a, b] = sets.map(({ tile, offset }, k) => texture3D(billows, drawn(p.sub(vec3(...HIT_POINT)).sub(drift[k])).div(tile).add(offset), 0));
    const [wa, wb] = [sets[0].weight, sets[1].weight];
    // Divided by the length of the weights, or the mix of two noises is flat half of the time.
    return mean.add(a.sub(mean).mul(wa).add(b.sub(mean).mul(wb)).mul(inverseSqrt(wa.mul(wa).add(wb.mul(wb)))));
  }

  const billowOf = (n) => dot(n.xyz, vec3(0.5, 0.3, 0.2));
  // A fourth and fifth size of lobes, from the same volume read finer. Only the skin needs them.
  const grainOf = (p, drift) => {
    const k = sets[0].weight.greaterThan(sets[1].weight);
    const at = drawn(p.sub(vec3(...HIT_POINT)).sub(k.select(drift[0], drift[1]))).div(k.select(sets[0].tile, sets[1].tile));
    const own = dot(texture3D(billows, at.mul(4.3).add(0.37), 0).yz, vec2(0.6, 0.4));
    // Gone while the sets change places, or the whole skin would jump in one picture.
    return mix(mean.x, own, smoothstep(0, 0.5, sets[0].weight.sub(sets[1].weight).abs()));
  };

  // Of one size in metres, unlike the others, so that the skin keeps its grain however large the lobes grow.
  const fineOf = (p, drift) => {
    const k = sets[0].weight.greaterThan(sets[1].weight);
    const own = dot(texture3D(billows, drawn(p.sub(vec3(...HIT_POINT)).sub(k.select(drift[0], drift[1]))).div(FINE_TILE).add(0.19), 0).yz, vec2(0.6, 0.4));
    return mix(mean.x, own, smoothstep(0, 0.5, sets[0].weight.sub(sets[1].weight).abs()));
  };

  function density(m, n, grain = BILLOW_MEAN[0], pitted = 0) {
    const held = m.x.add(m.y).toVar();
    const billow = mix(billowOf(n), n.w.mul(0.5).add(0.43), smoothed).toVar();
    const level = levelOf(held.mul(gather)).toVar();
    // Much at the edge and little inside, or the creases go right through and leave holes and rings.
    const cut = billow.oneMinus().add(float(grain).oneMinus().mul(0.22).add(float(pitted).mul(PITS)).mul(veil.oneMinus())).mul(bite).mul(smoothstep(0.55, 1.35, level).mul(0.5).oneMinus());
    const inside = level.sub(cut).sub(CRUST).toVar();
    const share = m.y.div(held.max(1e-3)).toVar();
    const drifts = mix(float(1), smoothstep(0.3, 0.72, n.w).mul(2.2), smoothed);
    const firm = smoothstep(blurred.mul(-0.3), soft.add(blurred.mul(0.7)), inside).mul(mix(clamp(held.mul(gather.sqrt()), 0.6, 2.5), held.min(1.2), veil)).mul(drifts).toVar();
    const thin = smoothstep(0.45, 0.04, held).mul(smoothstep(0.34, 0.8, n.w)).mul(held).mul(mix(0.35, 1.6, smoothstep(12, 60, since)));
    return vec4(firm.add(thin).mul(share.mul(0.7).add(1)).mul(sheer).mul(EXTINCTION), share, inside, billow);
  }

  function update(box, stepped, age) {
    origin.value.set(...box.origin);
    cell.value = box.cell;
    since.value = age;
    gather.value = 1 + 1.4 * ease(14, 45, age) + 0.8 * ease(58, 120, age) - 1.2 * ease(155, 235, age);
    headFrom.value = headRing(age).height - headRing(age).radius;
    loosed.value = ease(5, 12, age);
    veil.value = ease(60, 120, age);
    torn.value = ease(74, 112, age);
    stretch.value = 1 + 0.9 * ease(74, 165, age);
    smoothed.value = veil.value * (1 - 0.8 * torn.value);
    drawnBy.value = veil.value * (0.7 - 0.45 * torn.value);
    blurred.value = veil.value * (1 - 0.5 * torn.value);
    margin.value = 340 * torn.value + 220 * (stretch.value - 1);
    // What is left between the gaps must stay dense enough to be seen as a veil.
    gaps.value = 0.035 * ease(100, 175, age);
    sheer.value = Math.exp(-VEILED * veil.value) * (1 + 0.4 * torn.value) * (1 - 0.55 * ease(120, 185, age));
    bite.value = CUT * (1 + 0.15 * ease(9, 24, age));
    const [headX, , headZ] = headDrift(age);
    carried.value.set(headX, headZ);
    const [soonX, , soonZ] = headDrift(age + 0.5);
    evenly.value.set((soonX - headX) * 2, headRing(age).rise, (soonZ - headZ) * 2);
    const body = bodyAt(age);
    ring.value.set(body.half * 0.62, body.top - body.deep * 1.25, Math.max(10, body.half * 0.55));
    const roll = turnAt(age) * 1.6 * ease(9, 16, age) * (1 - ease(90, 140, age));
    let width = 0;
    let total = 0;
    sets.forEach((set, k) => {
      const cycle = cycleAt(stepped, k, age);
      set.weight.value = cycle.weight;
      set.tile.value = cycle.lobe * 4;
      set.offset.value.set(...cycle.offset);
      // Counted from the set's full weight, so that it is turned least when it shows most.
      set.rolled.value = roll * (age - cycle.peak);
      const [driftX, , driftZ] = headDrift(age);
      const [startX, , startZ] = headDrift(cycle.start);
      set.even.value.set(driftX - startX, headRing(age).height - headRing(cycle.start).height, driftZ - startZ);
      width += cycle.weight * cycle.lobe;
      total += cycle.weight;
    });
    soft.value = Math.min(0.22, Math.max(0.05, (CUT * 2) / (width / total)));
  }

  return { origin, cell, since, sheer, veil, margin, speedAt, uvwOf, tornAt, lowered, driftAt, noiseAt, grainOf, fineOf, density, update, size };
}
