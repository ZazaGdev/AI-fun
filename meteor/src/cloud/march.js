import { Vector3 } from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, clamp, dot, exp, float, interleavedGradientNoise, max, min, mix, pow, screenCoordinate, screenUV, smoothstep, texture3D, uniform, vec3, vec4,
} from 'three/tsl';
import { awayAt, rayOf } from '../picture/half.js';
import { CELLS, WIND } from './grid.js';
import { EXTINCTION, sigmaOf } from './light-volume.js';

const STEPS = 72;
const DUST = [0.5, 0.41, 0.31];
const EARTH = [0.11, 0.09, 0.07];

export function createMarch({ sim, light, noise, sky, seen }) {
  const origin = uniform(new Vector3());
  const cell = uniform(1.4);
  const since = uniform(0);
  const lead = uniform(0);
  const flare = since.div(-0.3).exp().mul(2.5).add(1);
  const size = vec3(...CELLS);
  const sun = vec3(sky.sun.x, sky.sun.y, sky.sun.z);
  const sunLight = vec3(sky.sunColor.r, sky.sunColor.g, sky.sunColor.b).mul(sky.sunLight);

  const uvwOf = (p) => p.sub(origin).div(size.mul(cell));

  const carve = (p, matter) => {
    // Small while the dome is small, or the whole fireball is one smooth blob of the noise.
    const period = mix(float(17), cell.mul(26), smoothstep(0.2, 4, since));
    const at = p.sub(vec3(...WIND).mul(since).mul(1.6)).div(period);
    const big = texture3D(noise, at, 0);
    const small = texture3D(noise, at.mul(2.7).add(big.g.mul(0.4)), 0);
    const tear = big.r.mul(0.74).add(small.r.mul(0.26)).toVar();
    const held = matter.x.add(matter.y).toVar();
    const body = smoothstep(0.02, 0.3, held.mul(tear.mul(1.9).add(0.05)));
    const share = body.mul(clamp(held, 0.55, 3)).div(held.max(1e-3));
    const crack = smoothstep(0.3, 0.62, small.r);
    const clods = float(1).sub(crack).mul(smoothstep(6, 0.5, since)).mul(1.6).add(1);
    return vec3(matter.x.mul(share), matter.y.mul(share).mul(clods), matter.w.mul(crack.mul(crack).mul(2.4).add(0.08)));
  };

  const glowColor = (heat) => {
    const low = mix(vec3(0.5, 0.025, 0.004), vec3(5, 1.25, 0.14), smoothstep(0.12, 0.7, heat));
    return mix(low, vec3(20, 13, 6), smoothstep(0.75, 1.6, heat));
  };

  const lobe = (g, mu) => float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5));

  const march = (depth) => Fn(() => {
    const out = vec4(0).toVar();
    const ray = rayOf(seen, screenUV).toVar();
    const safe = ray.add(vec3(1e-6)).toVar();
    const t0 = origin.sub(seen.eye).div(safe);
    const t1 = origin.add(size.mul(cell)).sub(seen.eye).div(safe);
    const [nearer, farther] = [min(t0, t1).toVar(), max(t0, t1).toVar()];
    const from = max(max(max(nearer.x, nearer.y), nearer.z), 0.5).toVar();
    const to = min(min(min(farther.x, farther.y), farther.z), awayAt(seen, depth, screenUV, ray)).toVar();
    If(to.greaterThan(from), () => {
      const fine = max(cell.mul(1.05), to.sub(from).div(95)).toVar();
      const jitter = interleavedGradientNoise(screenCoordinate.xy.add(seen.tick.mul(5.588238))).toVar();
      const t = from.add(fine.mul(jitter)).toVar();
      const clear = float(1).toVar();
      const sum = vec3(0).toVar();
      const firstAt = float(0).toVar();
      const leaping = float(0).toVar();
      const mu = dot(ray, sun).toVar();
      // Forward for the bright rim against the sun, a little back for the lit side.
      const phase = lobe(0.6, mu).mul(0.28).add(lobe(-0.22, mu).mul(0.72)).toVar();
      const wide = lobe(0.25, mu).toVar();
      Loop(STEPS, () => {
        If(t.greaterThanEqual(to).or(clear.lessThan(0.012)), () => { Break(); });
        const p = seen.eye.add(ray.mul(t)).toVar();
        const lit = texture3D(light.map, uvwOf(p), 0).toVar();
        If(lit.w.lessThan(0.03), () => {
          leaping.assign(1);
          t.addAssign(fine.mul(3));
        }).Else(() => {
          If(leaping.greaterThan(0), () => {
            leaping.assign(0);
            t.subAssign(fine.mul(2));
          }).Else(() => {
            const v = texture3D(sim.velocity, uvwOf(p), 0).xyz;
            const m = texture3D(sim.matter, uvwOf(p.add(v.mul(lead))), 0).toVar();
            If(m.x.add(m.y).add(m.w).greaterThan(0.015), () => {
              const here = carve(p, m).toVar();
              const solid = here.x.add(here.y.mul(1.7)).mul(EXTINCTION).toVar();
              const fire = here.z.mul(here.z).mul(0.2).toVar();
              const sigma = solid.add(fire).toVar();
              If(sigma.greaterThan(0.002), () => {
                const reach = cell.mul(2.2).toVar();
                const toward = p.add(sun.mul(reach)).toVar();
                const nearby = carve(toward, texture3D(sim.matter, uvwOf(toward), 0));
                const thick = lit.x.mul(0.75).add(nearby.x.add(nearby.y.mul(1.7)).mul(EXTINCTION).mul(reach).mul(1.3)).toVar();
                const albedo = mix(vec3(...EARTH), vec3(...DUST), here.x.div(here.x.add(here.y).max(1e-3))).toVar();
                const direct = exp(thick.negate()).mul(phase).add(exp(thick.mul(-0.28)).mul(wide).mul(0.3)).add(exp(thick.mul(-0.09)).mul(0.05));
                const sunlit = mix(sunLight, vec3(sky.sunLight * 0.7), 0.2).mul(direct).mul(0.27);
                // Deep in dust the light has been scattered many times and is warm and dim, never black.
                const skylit = vec3(0.42, 0.52, 0.74).mul(lit.y.mul(lit.y).mul(1.25).add(0.1)).add(vec3(0.42, 0.3, 0.2));
                const soaked = glowColor(lit.z.mul(1.6)).mul(lit.z).mul(1.6);
                const scattered = albedo.mul(sunlit.add(skylit).add(soaked)).mul(solid);
                const burning = glowColor(here.z).mul(fire).mul(flare);
                const through = exp(sigma.mul(fine).negate()).toVar();
                sum.addAssign(scattered.add(burning).div(sigma).mul(clear).mul(through.oneMinus()));
                If(firstAt.equal(0).and(through.lessThan(0.97)), () => { firstAt.assign(t); });
                clear.mulAssign(through);
              });
            });
            t.addAssign(fine);
          });
        });
      });
      const covers = clear.oneMinus().toVar();
      const hazed = float(1).sub(exp(firstAt.div(9000).negate())).mul(0.85);
      out.assign(vec4(mix(sum, sky.haze.mul(covers), hazed), covers));
    });
    return out;
  })();

  return { march, origin, cell, since, lead, carve };
}
