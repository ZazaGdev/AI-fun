import { Vector3 } from 'three/webgpu';
import {
  Break, Fn, If, Loop, clamp, dot, exp, float, floor, interleavedGradientNoise, inverseSqrt, int, ivec2, length, max, min, mix, normalize, outputStruct, pow, property, screenCoordinate, screenUV, smoothstep,
  texture, texture3D, textureLoad, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { HIT } from '../ground/height.js';
import { awayAt, rayOf } from '../picture/half.js';
import { BILLOW_MEAN } from './billows.js';
import { GRID } from './street-map.js';
import { setAt } from './street-phase.js';

const SPAN = GRID.cells * GRID.cell;
const BLOCKS = 32;
const BLOCK = SPAN / BLOCKS;
const STEPS = 100;
const LEAP = 7;
const CEILING = 46;
const EXTINCTION = 0.42;
const TILE = 34;
const RAGGED = 97;
// Only part of the way, otherwise the noise is drawn out into spikes where the front's speed falls off within a few metres.
const FOLLOWS = 0.55;
const DUST = [0.4, 0.29, 0.2];
const OLD_DUST = [0.31, 0.275, 0.235];

export function createStreetMarch({ street, billows, sky, seen, shade }) {
  const since = uniform(0);
  const lead = uniform(0);
  const shown = uniform(0);
  // One speed of rising for the whole layer, because one that differed from place to place combs the noise into upright streaks.
  const sets = [0, 1].map(() => ({ weight: uniform(1), rise: uniform(0), offset: uniform(new Vector3()) }));
  const sun = vec3(sky.sun.x, sky.sun.y, sky.sun.z);
  const sunLight = vec3(sky.sunColor.r, sky.sunColor.g, sky.sunColor.b).mul(sky.sunLight);
  const mean = vec4(...BILLOW_MEAN);
  const corner = vec2(GRID.x0, GRID.z0);

  const uvOf = (xz) => xz.sub(corner).div(SPAN);
  const mapAt = (xz) => texture(street.map, uvOf(xz), 0);
  const landAt = (xz) => texture(street.land, uvOf(xz), 0);
  const lobe = (g, mu) => float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5));
  // The dust stands as a wall where there is any depth of it, or its front would be a low tongue.
  const topOf = (h) => smoothstep(0.25, 2, h).mul(h.add(2.2)).mul(1.15);
  const covered = (top, y) => clamp(top.sub(y).div(top.mul(0.6).add(1)), 0, 1);
  const lobesOf = (n) => dot(n.xyz, vec3(0.58, 0.29, 0.13));
  // Cut deep where the lobes are low, so that the skin is cauliflower and not a fog.
  const bodyOf = (cover, lobes) => smoothstep(0, 0.16, cover.mul(1.2).sub(lobes.oneMinus().mul(1.65)));
  // Thinned dust keeps its look longer this way, and it is gone by two and a half minutes.
  const thickness = (load) => load.sub(0.004).max(0).sqrt().mul(smoothstep(150, 100, since)).mul(EXTINCTION);

  function noiseAt(xz, y, drift) {
    const read = (k, q) => {
      const set = sets[k];
      return texture3D(billows, vec3(q.x, y.sub(set.rise), q.y).div(TILE).add(set.offset), 0);
    };
    const other = xz.sub(drift.zw).toVar();
    // The second set must be turned against the first, or the tile shows as rows from above.
    const [a, b] = [read(0, xz.sub(drift.xy)), read(1, vec2(other.x.mul(0.8).sub(other.y.mul(0.6)), other.x.mul(0.6).add(other.y.mul(0.8))))];
    const [wa, wb] = [sets[0].weight, sets[1].weight];
    // Divided by the length of the weights, because otherwise the mix of two noises is flat half of the time.
    return mean.add(a.sub(mean).mul(wa).add(b.sub(mean).mul(wb)).mul(inverseSqrt(wa.mul(wa).add(wb.mul(wb)))));
  }

  const march = (depth) => {
    const deepOut = property('vec4');
    const color = Fn(() => {
      const out = vec4(0).toVar();
      deepOut.assign(vec4(0));
      const ray = rayOf(seen, screenUV).toVar();
      const safe = ray.add(vec3(1e-6)).toVar();
      const t0 = vec3(GRID.x0, -1, GRID.z0).sub(seen.eye).div(safe);
      const t1 = vec3(GRID.x0 + SPAN, CEILING, GRID.z0 + SPAN).sub(seen.eye).div(safe);
      const [nearer, farther] = [min(t0, t1).toVar(), max(t0, t1).toVar()];
      const from = max(max(max(nearer.x, nearer.y), nearer.z), 0.4).toVar();
      const to = min(min(min(farther.x, farther.y), farther.z), awayAt(seen, depth, screenUV, ray)).toVar();
      If(to.greaterThan(from), () => {
        const jitter = interleavedGradientNoise(screenCoordinate.xy.add(seen.tick.mul(5.588238))).toVar();
        const stepAt = (t) => clamp(t.mul(0.018), 0.7, 8);
        const t = from.add(stepAt(from).mul(jitter)).toVar();
        const clear = float(1).toVar();
        const sum = vec3(0).toVar();
        const deep = float(0).toVar();
        const firstAt = float(0).toVar();
        const leaping = float(0).toVar();
        const close = int(0).toVar();
        const mu = dot(ray, sun).toVar();
        // Little is thrown back, because dust lit from behind the eye would otherwise turn to cream.
        const phase = lobe(0.6, mu).mul(0.34).add(lobe(-0.2, mu).mul(0.36)).toVar();
        Loop(STEPS, () => {
          If(t.greaterThanEqual(to).or(clear.lessThan(0.015)), () => { Break(); });
          const p = seen.eye.add(ray.mul(t)).toVar();
          const ds = stepAt(t).toVar();
          const block = ivec2(floor(p.xz.sub(corner).div(BLOCK))).toVar();
          const tops = textureLoad(street.coarse, clamp(block, ivec2(0), ivec2(BLOCKS - 1))).toVar();
          const empty = tops.x.lessThan(0.08).or(p.y.greaterThan(tops.y.add(tops.x.mul(1.1)).add(7))).toVar();
          If(empty.and(close.lessThanEqual(0)), () => {
            leaping.assign(1);
            t.addAssign(max(ds, LEAP));
          }).Else(() => {
            If(leaping.greaterThan(0), () => {
              // Back to where the leap began, so that no front is jumped into.
              leaping.assign(0);
              close.assign(int(float(LEAP).div(ds).add(1)));
              t.subAssign(max(ds, LEAP).sub(ds));
            }).Else(() => {
              const stretch = min(ds, to.sub(t)).toVar();
              const m = mapAt(p.xz).toVar();
              const land = landAt(p.xz).toVar();
              const y = p.y.sub(land.r).toVar();
              If(y.greaterThan(-0.6).and(y.lessThan(m.x.mul(2.2).add(8))), () => {
                const vel = m.zw.toVar();
                const speed = length(vel).toVar();
                const way = vel.div(max(speed, 0.5)).toVar();
                // Read from further behind higher up, because the flat layer alone cannot hang its face over its foot.
                const reach = clamp(y.sub(1.8).mul(0.8), -1.5, 6).mul(smoothstep(1, 12, speed));
                const behind = mapAt(p.xz.sub(way.mul(reach))).toVar();
                const drift = texture(street.carried, uvOf(p.xz), 0).add(vec4(vel, vel).mul(lead)).mul(FOLLOWS).toVar();
                // A second, far larger size of noise lifts and lowers the top, or it would run level along the street.
                const ragged = texture3D(billows, vec3(p.x.sub(drift.x.mul(0.5)), y.mul(0.5).sub(since.mul(1.4)), p.z.sub(drift.y.mul(0.5))).div(RAGGED), 0).x.toVar();
                const top = topOf(behind.x).mul(ragged.mul(0.95).add(0.42)).toVar();
                const n = noiseAt(p.xz, y, drift).toVar();
                const lobes = lobesOf(n).toVar();
                const body = bodyOf(covered(top, y), lobes).toVar();
                const veil = smoothstep(0.6, 0.95, n.w).mul(smoothstep(0.05, 0.9, m.x)).mul(smoothstep(m.x.mul(2.2).add(4), m.x.mul(0.6), y)).mul(0.16);
                const load = max(behind.y, m.y.mul(0.6)).toVar();
                // A second, thin layer over the roofs, because otherwise the town looks clear from far off while its lanes are full.
                const haze = smoothstep(m.x.mul(2).add(7), m.x.mul(0.6), y).mul(smoothstep(0.5, 5, m.x)).mul(smoothstep(8, 28, since)).mul(ragged.mul(0.14).sub(0.03).max(0.01));
                const density = body.add(veil).add(haze).toVar();
                const nearby = smoothstep(45, 6, t).toVar();
                const swirls = float(1).toVar();
                If(density.greaterThan(0.004).and(nearby.greaterThan(0)), () => {
                  const fine = texture3D(billows, vec3(p.x.sub(drift.x), p.y.sub(since.mul(0.9)), p.z.sub(drift.y)).div(27), 0).toVar();
                  swirls.assign(mix(float(1), smoothstep(0.42, 0.8, fine.x.mul(0.55).add(fine.y.mul(0.25)).add(fine.w.mul(0.2))).mul(2), nearby));
                });
                // Thinner near the eye, so that who stands in it sees some thirty metres.
                const sigma = min(density.mul(thickness(load)), mix(float(0.06), float(1), smoothstep(8, 80, t))).mul(swirls.mul(0.85).add(0.15)).mul(smoothstep(0.3, 2.5, t)).toVar();
                If(sigma.greaterThan(0.0015), () => {
                  const tau = float(0).toVar();
                  const along = p.add(sun.mul(2.5)).toVar();
                  const alongY = y.add(sun.y.mul(2.5)).toVar();
                  const toSun = lobesOf(noiseAt(along.xz, alongY, drift)).toVar();
                  const there = mapAt(along.xz).toVar();
                  tau.addAssign(bodyOf(covered(topOf(there.x).mul(ragged.mul(0.95).add(0.42)), alongY), toSun).mul(thickness(there.y)).mul(4.5));
                  for (const [away, long] of [[9, 9], [24, 20]]) {
                    const at = mapAt(p.xz.add(sun.xz.mul(away))).toVar();
                    tau.addAssign(covered(topOf(at.x), y.add(sun.y.mul(away))).mul(thickness(at.y)).mul(0.45 * long));
                  }
                  const up = lobesOf(noiseAt(p.xz, y.add(2.5), drift)).toVar();
                  const houses = smoothstep(-1.5, 1.5, p.y.sub(land.g));
                  // Only half of the big cloud's shade, or the whole town round the strike would be one dull tone.
                  const lit = houses.mul(shade.sunAt(p).mul(0.65).add(0.35)).toVar();
                  const facing = clamp(lobes.sub(toSun).mul(2.6).add(0.75), 0.15, 2).toVar();
                  const direct = exp(tau.negate()).mul(phase).mul(facing).add(exp(tau.mul(-0.2)).mul(0.16)).mul(lit).toVar();
                  const above = max(top.sub(y), 0);
                  const open = exp(above.mul(sigma).mul(-0.6)).mul(0.65).add(0.35).toVar();
                  // The upper side of a lobe takes the sky and its under side does not.
                  const crown = clamp(lobes.sub(up).mul(4.2).add(0.85), 0.12, 2.4).toVar();
                  const low = smoothstep(-0.5, 7, y).mul(0.45).add(0.55);
                  // From the finer sizes, because the skin that shows has the largest lobes' value nearly the same everywhere.
                  const crease = smoothstep(0.4, 0.95, dot(n.xyz, vec3(0.3, 0.45, 0.25))).mul(1.3).add(0.3).toVar();
                  // More as the cloud thins out above, otherwise the standing haze goes black in its shade.
                  const skylit = vec3(0.4, 0.52, 0.8).mul(open).mul(crown).mul(0.9).add(vec3(0.36, 0.25, 0.16).mul(open.mul(0.5).add(0.3))).mul(crease).mul(low).mul(smoothstep(18, 55, since).mul(0.7).add(1));
                  const albedo = mix(vec3(...DUST), vec3(...OLD_DUST), smoothstep(8, 70, since));
                  const source = albedo.mul(sunLight.mul(direct).mul(0.42).mul(crease).mul(open.mul(0.6).add(0.4)).add(skylit)).mul(swirls.mul(0.9).add(0.1)).mul(ragged.mul(0.85).add(0.45)).toVar();
                  const off = length(p.xz.sub(vec2(HIT.x, HIT.z))).toVar();
                  const fire = exp(max(off.sub(24), 0).div(-13)).mul(smoothstep(6.5, 2.5, since)).mul(smoothstep(10, 0, y)).toVar();
                  source.addAssign(vec3(5.5, 1.5, 0.16).mul(fire).mul(smoothstep(0.35, 0.85, n.w.add(lobes.oneMinus().mul(0.4)))));
                  source.addAssign(sunLight.mul(pow(mu.max(0), 6).mul(0.035)).mul(nearby).mul(lit));
                  const through = exp(sigma.mul(stretch).negate()).toVar();
                  const share = clear.mul(through.oneMinus()).toVar();
                  sum.addAssign(source.mul(share));
                  deep.addAssign(t.mul(share));
                  If(firstAt.equal(0).and(through.lessThan(0.97)), () => { firstAt.assign(t); });
                  clear.mulAssign(through);
                });
              });
              t.addAssign(ds);
              close.subAssign(1);
            });
          });
        });
        const covers = clear.oneMinus().toVar();
        const hazed = float(1).sub(exp(firstAt.div(9000).negate())).mul(0.85);
        out.assign(vec4(mix(sum, sky.haze.mul(covers), hazed), covers));
        deepOut.assign(vec4(deep.div(covers.max(1e-4)), 0, 0, 1));
      });
      return out;
    })();
    return outputStruct(color, deepOut);
  };

  function update(time) {
    const age = Math.max(0, street.since);
    shown.value = street.steps > 0 ? 1 : 0;
    since.value = age;
    lead.value = Math.max(0, street.timeAt(street.steps) - time);
    sets.forEach((set, k) => {
      const at = setAt(age, k);
      set.weight.value = at.weight;
      // Metres the lobes have risen since the set began, fast while the wall is young.
      set.rise.value = at.age * (0.7 + 2.2 / (1 + age / 8));
      set.offset.value.set(...at.offset);
    });
  }

  const air = {
    shown,
    march,
    speedAt: (p) => {
      const v = mapAt(p.xz).zw;
      return vec3(v.x, 0, v.y);
    },
  };

  return { air, update, lead };
}
