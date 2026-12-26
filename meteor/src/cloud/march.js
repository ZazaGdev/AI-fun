import {
  Break, Fn, If, Loop, abs, clamp, dot, exp, float, length, max, min, mix, outputStruct, pow, property, screenUV, smoothstep, texture3D, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { HIT_POINT, UP } from '../event/script.js';
import { awayAt, jitterOf, rayOf } from '../picture/half.js';
import { BILLOW_MEAN } from './billows.js';
import { EXTINCTION, SINK, createSurface } from './surface.js';

const STEPS = 160;
// Metres. The dust is opaque within a few metres of its skin, so only there do short steps pay.
const SHORTEST = 0.45;
const STRIDE = 0.018;
// Short steps before they lengthen, so that a long way through thin veils does not use up the loop.
const PATIENCE = 50;
// The thickness of dust after which its shade is worked out anew: the shade changes little within less.
const RELIT = 0.25;
const DUST = [0.52, 0.4, 0.28];
// Old dust must be greyer, because the warm dust of the first seconds under a low sun reads as cream.
const OLD_DUST = [0.27, 0.245, 0.22];
const EARTH = [0.12, 0.095, 0.072];
// The stretches add up to NEAR of the light volume: change both together.
const SHADOW = [[0.45, 1], [1.6, 1.8], [4, 3.6]];

export function createMarch({ sim, light, billows, land, sky, seen, trail }) {
  const surface = createSurface({ sim, billows, land });
  const { cell, since, margin, uvwOf, tornAt, lowered, driftAt, noiseAt, grainOf, fineOf, density, size, origin } = surface;
  // The tear of the point being lit serves its shadow samples too, or each would cost four more reads of the noise.
  const matterAt = (p, tear, moved) => {
    const m = between(p.add(tear.xyz), moved).toVar();
    return vec4(m.xy.mul(tear.w), m.zw).toVar();
  };
  const lead = uniform(0);
  // From the step before the last to the last one, as far as the picture has come between them.
  const arrived = lead.div(sim.before.long.max(1e-4)).clamp(0, 1).oneMinus();
  const between = (p, moved) => mix(
    texture3D(sim.before.matter, p.sub(moved).sub(sim.before.origin).div(size.mul(sim.before.cell)), 0),
    texture3D(sim.matter, uvwOf(p), 0),
    arrived,
  );
  const blast = uniform(0);
  // Not by cooling the fluid, because its heat has to go on lifting the cloud.
  const dies = smoothstep(3.3, 2.1, since);
  const sun = vec3(sky.sun.x, sky.sun.y, sky.sun.z);
  const sunLight = vec3(sky.sunColor.r, sky.sunColor.g, sky.sunColor.b).mul(sky.sunLight);
  const axis = vec3(...UP);

  const flame = (heat) => {
    const red = mix(vec3(0.05, 0.004, 0.001), vec3(1.5, 0.14, 0.012), smoothstep(0.15, 0.55, heat));
    const orange = mix(red, vec3(5.5, 1.35, 0.11), smoothstep(0.55, 1, heat));
    const yellow = mix(orange, vec3(13, 6.5, 1.1), smoothstep(1, 1.6, heat));
    return mix(yellow, vec3(24, 18, 9), smoothstep(1.6, 2.5, heat));
  };

  const lobe = (g, mu) => float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5));

  const march = (depth) => {
    const deepOut = property('vec4');
    const color = Fn(() => {
      const out = vec4(0).toVar();
      deepOut.assign(vec4(0));
      const ray = rayOf(seen, screenUV).toVar();
      const safe = ray.add(vec3(1e-6)).toVar();
      const t0 = origin.sub(vec3(margin, SINK, margin)).sub(seen.eye).div(safe);
      const t1 = origin.add(size.mul(cell)).add(vec3(margin, 0, margin)).sub(seen.eye).div(safe);
      const [nearer, farther] = [min(t0, t1).toVar(), max(t0, t1).toVar()];
      const from = max(max(max(nearer.x, nearer.y), nearer.z), 0.5).toVar();
      const to = min(min(min(farther.x, farther.y), farther.z), awayAt(seen, depth, screenUV, ray)).toVar();
      If(to.greaterThan(from), () => {
        const longest = max(cell.mul(1.05), to.sub(from).div(100)).toVar();
        // Near the eye long steps find a thin part in one picture and miss it in the next, which shows as grain.
        const strideAt = (t) => clamp(t.mul(STRIDE), 0.8, longest);
        const jitter = jitterOf(seen).toVar();
        const t = from.add(strideAt(from).mul(jitter)).toVar();
        const clear = float(1).toVar();
        const sum = vec3(0).toVar();
        const firstAt = float(0).toVar();
        const deep = float(0).toVar();
        const leaping = float(0).toVar();
        const empty = float(1).toVar();
        const close = float(0).toVar();
        const spent = float(0).toVar();
        const unlit = float(RELIT).toVar();
        const shaded = float(0).toVar();
        const roofed = float(1).toVar();
        const overhead = vec2(0).toVar();
        const mu = dot(ray, sun).toVar();
        // Forward for the bright rim against the sun, a little back for the lit side.
        const phase = lobe(0.6, mu).mul(0.3).add(lobe(-0.22, mu).mul(0.72)).toVar();
        const rim = lobe(0.78, mu).toVar();
        const wide = lobe(0.3, mu).toVar();
        Loop(STEPS, () => {
          If(t.greaterThanEqual(to).or(clear.lessThan(0.012)), () => { Break(); });
          const p = seen.eye.add(ray.mul(t)).toVar();
          const low = lowered(p).toVar();
          const spot = tornAt(low).toVar();
          const tear = vec4(spot.xyz.sub(low), spot.w).toVar();
          const uvw = uvwOf(spot.xyz).toVar();
          const lit = texture3D(light.map, uvw, 0).toVar();
          const inHull = float(0).toVar();
          If(trail.smoking.greaterThan(0), () => {
            const rel = p.sub(trail.middle).toVar();
            const off = length(rel.sub(axis.mul(dot(rel, axis))));
            If(off.lessThan(trail.hull).and(dot(p.sub(vec3(...HIT_POINT)), axis).greaterThan(trail.nose.sub(trail.hull))), () => { inHull.assign(1); });
          });
          If(lit.w.lessThan(0.03).and(inHull.equal(0)), () => {
            leaping.assign(1);
            empty.assign(1);
            t.addAssign(longest.mul(3));
          }).Else(() => {
            If(leaping.greaterThan(0), () => {
              leaping.assign(0);
              t.subAssign(longest.mul(2));
            }).Else(() => {
              const coarse = strideAt(t).toVar();
              const short = clamp(t.mul(0.015), SHORTEST, longest.mul(0.34)).toVar();
              // Farther off short steps show nothing, and in the view over the town they cost more than there is to spend.
              const distant = smoothstep(90, 130, t).toVar();
              const third = coarse.mul(0.34).toVar();
              short.assign(mix(short, third, distant));
              // Enough short steps to get back over the coarse one, and on past the small gaps between lobes.
              const reach = mix(coarse.div(short).add(2).min(24), float(4), distant).toVar();
              const skinned = mix(coarse.mul(0.6), short, smoothstep(0.05, 0.4, clear)).mul(spent.div(PATIENCE).max(1)).min(longest);
              const step = close.greaterThan(0).select(mix(skinned, third, distant), coarse).toVar();
              const speed = texture3D(sim.velocity, uvw, 0).xyz.toVar();
              const carried = speed.mul(lead).toVar();
              const moved = speed.mul(sim.before.long).toVar();
              const at = low.add(carried).toVar();
              const m = between(spot.xyz.add(carried), moved).toVar();
              m.assign(vec4(m.xy.mul(spot.w), m.zw));
              const trailing = vec2(0).toVar();
              If(inHull.greaterThan(0), () => { trailing.assign(trail.trailAt(p, trail.time)); });
              const smoke = trail.extinctionOf(trailing).toVar();
              // The thresholds must match the trail's own march, or the thin smoke ends at the box.
              const smoked = trailing.x.greaterThan(0.0004).or(trailing.y.greaterThan(0.02)).toVar();
              const back = float(0).toVar();
              If(m.x.add(m.y).add(m.w).greaterThan(0.012).or(smoked), () => {
                // Must be the unwarped place, otherwise the tear's own slide combs the noise into hair.
                const drift = driftAt(uvwOf(at), carried);
                const n = noiseAt(at, drift).toVar();
                const grain = grainOf(at, drift).toVar();
                const detailed = smoothstep(90, 25, t).toVar();
                const finest = float(BILLOW_MEAN[0]).toVar();
                If(detailed.greaterThan(0), () => { finest.assign(mix(finest, fineOf(at, drift), detailed)); });
                const d = density(m, n, grain, float(BILLOW_MEAN[0]).sub(finest)).toVar();
                const solid = d.x.toVar();
                const fire = float(0).toVar();
                const burning = vec3(0).toVar();
                If(m.w.greaterThan(0.015).and(dies.greaterThan(0)), () => {
                  const g = m.w;
                  const swirl = smoothstep(0.28, 0.72, n.w).toVar();
                  const depthIn = smoothstep(-0.25, 0.6, d.z).toVar();
                  const heat = g.sqrt().mul(depthIn.mul(1.45).add(0.3)).mul(swirl.mul(1.35).add(0.28)).toVar();
                  const veil = smoothstep(0.5, 0.3, n.w.add(depthIn.mul(0.22)).add(d.w.sub(0.7).mul(0.25)));
                  heat.mulAssign(veil.mul(smoothstep(0.08, 0.45, since).mul(0.85)).oneMinus());
                  const cracks = smoothstep(0.82, 0.3, d.w).mul(swirl).mul(1.7).add(0.05);
                  heat.mulAssign(mix(float(1), cracks, smoothstep(0.15, 0.55, since)));
                  // The dome of the flash has to tear too, or it fades as one orange ball.
                  const torn = mix(float(1), cracks.mul(veil.mul(0.85).oneMinus()), smoothstep(0.27, 0.5, since));
                  heat.assign(max(heat, blast.mul(depthIn.mul(1.4).add(1.4)).mul(torn)));
                  const gap = smoothstep(0.35, 0.8, since).mul(smoothstep(3, 1.8, since)).toVar();
                  // The fluid has lost most of its heat after two seconds, which is sooner than the owner wants the fire gone.
                  heat.mulAssign(gap.mul(0.25).add(1).mul(smoothstep(1.2, 2.3, since).add(1)).mul(dies));
                  fire.assign(clamp(heat.sub(0.12).mul(0.5), 0, 0.3).mul(clamp(g.mul(5), 0, 1)));
                  // Where there is much earth it lies over the fire and the glow stays behind it.
                  fire.mulAssign(smoothstep(0.55, 0.9, d.y).mul(smoothstep(0.35, 1.1, since)).mul(float(0.6).sub(gap.mul(0.25))).oneMinus());
                  solid.mulAssign(smoothstep(0.45, 1.5, heat).mul(d.y.oneMinus()).mul(0.75).oneMinus());
                  burning.assign(flame(heat).mul(fire).mul(blast.mul(9).add(1)));
                });
                const nearby = smoothstep(170, 35, t).toVar();
                const patches = smoothstep(0.25, 0.8, n.w).mul(1.7).add(0.12).toVar();
                // All but the heart of the lobes must be thinned much farther out, or it lies over everything as a flat veil.
                const thinned = mix(float(1), patches, nearby).mul(mix(float(0.1), float(1), smoothstep(3, 75, t)));
                const whole = mix(float(1), patches, smoothstep(25, 3, t)).mul(mix(float(0.1), float(1), smoothstep(3, 25, t)));
                solid.mulAssign(mix(thinned, whole, smoothstep(0.4, 1, d.z)));
                const sigma = solid.add(fire).add(smoke).toVar();
                If(sigma.greaterThan(0.002).or(smoked), () => {
                  If(solid.greaterThan(0.04), () => {
                    // Only an empty stretch is gone back over: what thin dust there was is counted already.
                    If(close.equal(0).and(empty.greaterThan(0)), () => {
                      back.assign(1);
                      close.assign(reach);
                    }).Else(() => {
                      If(close.equal(0), () => { step.assign(mix(short, coarse, distant)); });
                      close.assign(mix(reach, close, distant));
                    });
                  });
                  If(back.equal(0), () => {
                    const source = burning.toVar();
                    If(solid.greaterThan(0.001), () => {
                      // Held back until the fire is over, because the light of the first seconds must not change.
                      const aged = smoothstep(3.5, 20, since).toVar();
                      If(unlit.greaterThanEqual(RELIT), () => {
                        unlit.assign(0);
                        const thick = float(0).toVar();
                        for (const [away, long] of SHADOW) {
                          const toward = at.add(sun.mul(cell.mul(away))).toVar();
                          const there = matterAt(toward, tear, moved);
                          If(there.x.add(there.y).greaterThan(0.012), () => {
                            thick.addAssign(density(there, noiseAt(toward, drift)).x.mul(cell.mul(long)));
                          });
                        }
                        // Thinned dust still has to shade itself, because by its true depth a veiling head is one even tone.
                        shaded.assign(thick.mul(0.85).add(lit.x.mul(aged.mul(1.3).add(0.8))).div(mix(float(1), surface.sheer.pow(0.35), aged.mul(smoothstep(140, 80, since)))));
                        // What stands above takes the sky away, which shapes the lobes on the side the sun does not reach.
                        const over = at.add(vec3(0, 1, 0).mul(cell.mul(1.7))).toVar();
                        const overNoise = noiseAt(over, drift).toVar();
                        const roof = density(matterAt(over, tear, moved), overNoise).toVar();
                        roofed.assign(exp(roof.x.mul(cell.mul(2)).mul(-0.7)).mul(0.75).add(0.25));
                        overhead.assign(vec2(roof.w, overNoise.x));
                      });
                      const thick = shaded;
                      const above = roofed;
                      const direct = exp(thick.negate()).mul(phase).add(exp(thick.mul(-0.45)).mul(rim).mul(mix(float(0.16), float(0.42), smoothstep(5, 16, since)))).add(exp(thick.mul(-0.22)).mul(wide).mul(mix(float(0.24), float(0.11), aged))).add(exp(thick.mul(-0.05)).mul(wide).mul(0.045));
                      const folded = d.w.smoothstep(0.35, 0.9).mul(mix(float(0.55), float(0.85), aged)).add(mix(float(0.55), float(0.28), aged));
                      const sunlit = mix(sunLight, vec3(sky.sunLight * 0.75), aged.mul(0.14).add(0.12)).mul(direct).mul(folded).mul(0.47);
                      const crease = smoothstep(0.38, 0.92, d.w).toVar();
                      const open = lit.y.mul(lit.y).toVar();
                      // Read from the billows, because the light volume is too coarse to tell a lobe's upper side from its under side.
                      const against = smoothstep(0.35, 0.9, mu).mul(aged).toVar();
                      // The largest lobes count for more, because the small ones alone read as speckle from far off.
                      const crown = smoothstep(-0.05, 0.24, mix(d.w.sub(overhead.x), n.x.sub(overhead.y), 0.6)).mul(above).mul(open.add(0.45)).mul(aged);
                      // Deep in dust the light has been scattered many times and is warm and dim, never black.
                      const skylit = vec3(0.4, 0.56, 0.9).mul(open.mul(1.9).mul(crease.mul(0.82).add(0.18)).mul(above).add(0.14))
                        .add(vec3(0.34, 0.26, 0.19).mul(crease.mul(0.55).add(0.2)).mul(above.mul(0.6).add(0.4)))
                        .add(vec3(0.42, 0.55, 0.78).mul(crown).mul(against.mul(1.6).add(1.1)))
                        // More sky light against the sun, because otherwise the eye gets a black hole in the body.
                        .add(vec3(0.3, 0.36, 0.48).mul(crease.mul(crease)).mul(lit.y.mul(0.7).add(0.3)).add(vec3(0.4, 0.2, 0.085).mul(crease.oneMinus().mul(0.6).add(0.12))).mul(against));
                      const spread = lit.z.mul(dies).toVar();
                      const soaked = flame(spread.mul(1.5)).mul(spread).mul(1.6);
                      const albedo = mix(mix(vec3(...DUST), vec3(...OLD_DUST), smoothstep(3, 14, since)), vec3(...EARTH), d.y);
                      // The shade above is too coarse for the small lobes, which would show at the edges alone.
                      const relief = finest.sub(BILLOW_MEAN[0]).mul(0.9).add(float(grain).sub(BILLOW_MEAN[0]).mul(0.5).mul(detailed)).mul(surface.veil.oneMinus()).add(1);
                      source.addAssign(albedo.mul(sunlit.add(skylit).mul(relief).add(soaked)).mul(solid));
                    });
                    // Seen from inside: the drifts differ in brightness too, and the air glows towards the sun.
                    source.mulAssign(mix(float(1), n.w.mul(1.5).add(0.25), nearby));
                    source.addAssign(sunLight.mul(pow(mu.max(0), 6).mul(0.07).add(0.004)).mul(nearby).mul(exp(lit.x.mul(-0.04))).mul(solid.add(fire)));
                    If(smoked, () => {
                      // The dust's own shade comes in from the sides and the top of the box, so that the trail has no step there.
                      const side = min(min(uvw.x, uvw.x.oneMinus()), min(uvw.z, uvw.z.oneMinus()));
                      const inward = smoothstep(0, 0.12, min(side, uvw.y.oneMinus()));
                      const ownShade = mix(float(1), exp(lit.x.mul(-0.5)), inward);
                      source.addAssign(trail.smokeLight(p, trailing, mu, ownShade).mul(smoke));
                    });
                    const through = exp(sigma.mul(step).negate()).toVar();
                    const share = clear.mul(through.oneMinus()).toVar();
                    sum.addAssign(source.div(sigma).mul(share));
                    deep.addAssign(t.mul(share));
                    If(firstAt.equal(0).and(through.lessThan(0.97)), () => { firstAt.assign(t); });
                    clear.mulAssign(through);
                    unlit.addAssign(sigma.mul(step));
                  });
                  empty.assign(0);
                }).Else(() => { empty.assign(1); });
              }).Else(() => { empty.assign(1); });
              If(empty.greaterThan(0), () => { unlit.assign(RELIT); });
              If(back.greaterThan(0), () => {
                t.assign(max(from, t.sub(coarse).add(short)));
                empty.assign(0);
              }).Else(() => {
                t.addAssign(step);
                If(close.greaterThan(0), () => { spent.addAssign(1); });
                close.assign(max(close.sub(1), 0));
              });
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

  return { march, surface, lead, blast };
}
