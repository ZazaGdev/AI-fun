import { Vector3 } from 'three/webgpu';
import {
  Break, Fn, If, Loop, atan, clamp, dot, exp, float, floor, inverseSqrt, int, ivec2, length, max, min, mix, normalize, outputStruct, pow, property, screenUV, smoothstep,
  texture, texture3D, textureLoad, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { HIT_AT } from '../event/script.js';
import { HIT } from '../ground/height.js';
import { awayAt, jitterOf, rayOf } from '../picture/half.js';
import { BILLOW_MEAN } from './billows.js';
import { createSkirt } from './skirt.js';
import { GRID, RIM } from './street-map.js';
import { setAt } from './street-phase.js';
import { FINE_TILE } from './surface.js';

const SPAN = GRID.cells * GRID.cell;
const BLOCKS = 32;
const BLOCK = SPAN / BLOCKS;
const STEPS = 160;
// Only short steps may go past this, or far rays reach farther than before and lay a flat sheet over the shore and the sea.
const FAR_STEPS = 100;
// Metres. Only the skin of near dust needs steps this short.
const SHORTEST = 0.3;
// Short steps before they lengthen, so that a long way through thin rags does not use up the loop.
const PATIENCE = 40;
// The thickness of dust after which its shade is worked out anew: the shade changes little within less.
const RELIT = 0.25;
// Stronger than in the big cloud, because the street dust in front is what is seen nearest.
const PITS = 0.45;
const RELIEF = 0.9;
const HAZE = 0.14;
const LEAP = 7;
const CEILING = 46;
const LUMP = 31;
const PUSH = 14;
const EXTINCTION = 0.42;
const TILE = 34;
const RAGGED = 97;
// Only part of the way, otherwise the noise is drawn out into spikes where the front's speed falls off within a few metres.
const FOLLOWS = 0.55;
// Larger noise for what is far off, because lobes of a few metres seen from 300 m read as a sponge.
const FAR_TILE = TILE * 2.8;
const FAR_FROM = 110;
const FAR_FULL = 210;
const DUST = [0.375, 0.29, 0.212];
const OLD_DUST = [0.29, 0.255, 0.215];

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
  const skirt = createSkirt({ billows, sunLight, shade, landAt });
  const lobe = (g, mu) => float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5));
  // The dust stands as a wall where there is any depth of it, or its front would be a low tongue.
  const topOf = (h) => smoothstep(0.25, 2, h).mul(h.add(2.2)).mul(1.15);
  const covered = (top, y) => clamp(top.sub(y).div(top.mul(0.6).add(1)), 0, 1);
  const lobesOf = (n, far) => dot(n.xyz, mix(vec3(0.58, 0.29, 0.13), vec3(0.68, 0.25, 0.07), far));
  // Cut deep where the lobes are low, so that the skin is cauliflower and not a fog.
  const bodyOf = (cover, lobes, far, pitted = 0) => smoothstep(0, far.mul(0.75).add(0.16), cover.mul(1.2).sub(lobes.oneMinus().mul(1.65)).sub(float(pitted).mul(PITS)));
  // Thinned dust keeps its look longer this way, and it is gone by two and a half minutes.
  const rootOf = (load) => load.sub(0.004).max(0).sqrt();
  const thickness = (load) => rootOf(load).mul(smoothstep(150, 100, since)).mul(EXTINCTION);

  // The second set must be turned against the first, or the tile shows as rows from above.
  function turnedOf(xz, drift) {
    const other = xz.sub(drift.zw).toVar();
    return vec2(other.x.mul(0.8).sub(other.y.mul(0.6)), other.x.mul(0.6).add(other.y.mul(0.8))).toVar();
  }

  function sizedAt(xz, y, drift, turned, tile) {
    const [wa, wb] = [sets[0].weight, sets[1].weight];
    const read = (k, q) => texture3D(billows, vec3(q.x, y.sub(sets[k].rise), q.y).div(tile).add(sets[k].offset), 0);
    const [a, b] = [read(0, xz.sub(drift.xy)), read(1, turned)];
    // Divided by the length of the weights, because otherwise the mix of two noises is flat half of the time.
    return mean.add(a.sub(mean).mul(wa).add(b.sub(mean).mul(wb)).mul(inverseSqrt(wa.mul(wa).add(wb.mul(wb)))));
  }

  function noiseAt(xz, y, drift, far) {
    const turned = turnedOf(xz, drift);
    const sized = (tile) => sizedAt(xz, y, drift, turned, tile);
    const n = mean.toVar();
    If(far.lessThan(1), () => { n.assign(sized(TILE)); });
    If(far.greaterThan(0), () => { n.assign(mix(n, sized(FAR_TILE), far)); });
    return n;
  }

  // Carried by both sets in turn, because a noise that follows one set alone jumps each time that set starts again.
  function carriedAt(xz, y, drift, follow, tile) {
    const [wa, wb] = [sets[0].weight, sets[1].weight];
    const read = (k, shift) => texture3D(billows, vec3(xz.x.sub(shift.x.mul(follow)), y, xz.y.sub(shift.y.mul(follow))).div(tile).add(sets[k].offset), 0);
    return mean.add(read(0, drift.xy).sub(mean).mul(wa).add(read(1, drift.zw).sub(mean).mul(wb)).mul(inverseSqrt(wa.mul(wa).add(wb.mul(wb)))));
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
        const jitter = jitterOf(seen).toVar();
        const stepAt = (t) => clamp(t.mul(0.018), 0.7, 8);
        const t = from.add(stepAt(from).mul(jitter)).toVar();
        const clear = float(1).toVar();
        const sum = vec3(0).toVar();
        const deep = float(0).toVar();
        const firstAt = float(0).toVar();
        const leaping = float(0).toVar();
        const close = int(0).toVar();
        const bare = float(1).toVar();
        const tight = float(0).toVar();
        const spent = float(0).toVar();
        const last = float(0).toVar();
        const unlit = float(RELIT).toVar();
        const keptTau = float(0).toVar();
        const keptToSun = float(0).toVar();
        const keptUp = float(0).toVar();
        const mu = dot(ray, sun).toVar();
        // Little is thrown back, because dust lit from behind the eye would otherwise turn to cream.
        const phase = lobe(0.6, mu).mul(0.34).add(lobe(-0.2, mu).mul(0.36)).toVar();
        // Laid in where the march passes it, so that dust in front of it covers it and dust behind it is covered.
        const under = skirt.sheet({ seen, depth, ray, jitter, phase, mu });
        const laid = float(0).toVar();
        const underlay = () => {
          If(laid.equal(0).and(under.color.a.greaterThan(0.002)), () => {
            laid.assign(1);
            sum.addAssign(under.color.rgb.mul(clear));
            deep.addAssign(under.at.mul(under.color.a).mul(clear));
            If(firstAt.equal(0).and(under.color.a.greaterThan(0.03)), () => { firstAt.assign(under.at); });
            clear.mulAssign(under.color.a.oneMinus());
          });
        };
        Loop(STEPS, ({ i }) => {
          If(t.greaterThanEqual(to).or(clear.lessThan(0.025)).or(float(i).sub(spent).greaterThanEqual(FAR_STEPS)), () => { Break(); });
          If(t.greaterThanEqual(under.at), underlay);
          const p = seen.eye.add(ray.mul(t)).toVar();
          // Longer where little can still be seen, because the reads of the haze and the layers must be paid for.
          const ds = stepAt(t).mul(clear.oneMinus().add(1)).toVar();
          const block = ivec2(floor(p.xz.sub(corner).div(BLOCK))).toVar();
          const tops = textureLoad(street.coarse, clamp(block, ivec2(0), ivec2(BLOCKS - 1))).toVar();
          const empty = tops.x.lessThan(0.08).and(tops.w.lessThan(0.04)).or(p.y.greaterThan(tops.y.add(tops.x.mul(1.1)).add(14))).toVar();
          If(empty.and(close.lessThanEqual(0)), () => {
            leaping.assign(1);
            bare.assign(1);
            tight.assign(0);
            last.assign(0);
            unlit.assign(RELIT);
            t.addAssign(max(ds, LEAP));
          }).Else(() => {
            If(leaping.greaterThan(0), () => {
              // Back to where the leap began, so that no front is jumped into.
              leaping.assign(0);
              close.assign(int(float(LEAP).div(ds).add(1)));
              t.subAssign(max(ds, LEAP).sub(ds));
            }).Else(() => {
              const short = clamp(t.mul(0.01), SHORTEST, ds).toVar();
              const reach = ds.div(short).add(2).min(12).toVar();
              const skinned = mix(ds.mul(0.6), short, smoothstep(0.05, 0.4, clear)).mul(spent.div(PATIENCE).max(1)).min(ds);
              const advance = tight.greaterThan(0).select(skinned, ds).toVar();
              const met = float(0).toVar();
              const back = float(0).toVar();
              const land = landAt(p.xz).toVar();
              const y = p.y.sub(land.r).toVar();
              const followed = texture(street.carried, uvOf(p.xz), 0).mul(FOLLOWS).toVar();
              // Not carried, because a push that stretches with the flow draws the side out into upright streaks.
              const lumps = texture3D(billows, vec3(p.x, y.sub(since.mul(1.2)), p.z).div(LUMP), 0).toVar();
              const q = p.xz.add(vec2(lumps.w.sub(mean.w), lumps.x.sub(mean.x)).mul(PUSH)).toVar();
              // Read as far ahead as the last step lies ahead of the picture, or the front moves on in jerks.
              q.addAssign(mapAt(q).zw.mul(lead));
              const m = mapAt(q).toVar();
              If(y.greaterThan(-0.6).and(y.lessThan(m.x.mul(2.2).add(18))), () => {
                const vel = m.zw.toVar();
                const speed = length(vel).toVar();
                const way = vel.div(max(speed, 0.5)).toVar();
                const drift = followed.sub(vec4(vel, vel).mul(lead.mul(FOLLOWS))).toVar();
                // Only one read for torn edges, bands and curtains, because the march has little time to spare.
                const layers = carriedAt(p.xz, y.mul(0.6).sub(since.mul(0.5)), drift, 0.7, 53).toVar();
                // A second, far larger size of noise lifts and lowers the top, or it would run level along the street.
                const large = carriedAt(p.xz, y.mul(0.5).sub(since.mul(1.4)), drift, 0.5, RAGGED).toVar();
                // Read from further behind higher up, because the flat layer alone cannot hang its face over its foot.
                const reach = clamp(y.sub(1.8).mul(0.8), -1.5, 6).mul(smoothstep(1, 12, speed));
                const behind = mapAt(q.sub(way.mul(reach))).toVar();
                // Because over the open shore the layer is thin and flat, where the billows would show their cells as a grid of balls.
                const open = smoothstep(95, 55, p.x).mul(smoothstep(45, 130, t)).toVar();
                const ragged = mix(large.x, large.w.add(0.18), open).toVar();
                const top = topOf(behind.x).mul(ragged.mul(0.95).add(0.42)).toVar();
                const far = smoothstep(FAR_FROM, FAR_FULL, t).toVar();
                const n = noiseAt(p.xz, y, drift, far).toVar();
                const lobes = mix(lobesOf(n, far), float(0.74), open.mul(0.92)).toVar();
                const moving = smoothstep(2, 9, speed).toVar();
                // A moving face is never wholly filled, or its foot would be one smooth wall without a lobe.
                const cover = covered(top, y).toVar();
                const detailed = smoothstep(90, 25, t).mul(open.oneMinus()).toVar();
                const finest = float(mean.x).toVar();
                If(detailed.greaterThan(0).and(cover.greaterThan(0.05)), () => {
                  const own = dot(sizedAt(p.xz, y, drift, turnedOf(p.xz, drift), FINE_TILE).yz, vec2(0.6, 0.4));
                  finest.assign(mix(mean.x, own, detailed));
                });
                // Where there is little cover only the noise's highest peaks stay, which float free as single round balls.
                const body = bodyOf(cover.min(moving.mul(-0.36).add(1)), lobes, far, mean.x.sub(finest)).mul(smoothstep(0.05, 0.25, cover)).toVar();
                const veil = smoothstep(0.6, 0.95, n.w).mul(smoothstep(0.05, 0.9, m.x)).mul(smoothstep(m.x.mul(2.2).add(4), m.x.mul(0.6), y)).mul(0.16);
                const load = max(behind.y, m.y.mul(0.6)).toVar();
                const edge = smoothstep(0.02, 0.45, rootOf(load).add(layers.w.sub(0.5).mul(open.mul(-0.6).add(0.7))).add(ragged.sub(0.68).mul(0.5))).toVar();
                const passed = smoothstep(14, 34, since).toVar();
                const gust = mix(float(1), smoothstep(0.34, 0.66, layers.w).mul(1.9).add(0.15), passed.mul(moving.oneMinus()).mul(open.oneMinus())).toVar();
                const off = length(p.xz.sub(vec2(HIT.x, HIT.z))).toVar();
                const foot = smoothstep(130, 40, off).toVar();
                // Because the houses hide the lanes from above, without a haze over them the town looks clear from far off.
                const around = texture(street.coarse, uvOf(p.xz), 0).toVar();
                // Its patches are large and soft, because small ones seen from far off read as a sponge.
                const haze = smoothstep(min(around.w.mul(2), 6).add(foot.mul(8)).add(7.5), float(2.5), y).mul(smoothstep(0.03, 1.2, around.w)).mul(smoothstep(5, 18, since))
                  .mul(smoothstep(145, 60, since).mul(0.75).add(0.25)).mul(mix(float(0.05), float(1), smoothstep(50, 170, t))).mul(moving.mul(-0.8).add(1)).mul(foot.mul(1.3).add(1))
                  .mul(smoothstep(0.02, 0.3, rootOf(around.z).add(layers.w.sub(0.5).mul(0.3)))).mul(smoothstep(0.35, 0.95, ragged).mul(1.5).add(0.25)).mul(HAZE).toVar();
                // Low rags that the wall throws out ahead of itself along the ground.
                const rag = float(0).toVar();
                If(y.lessThan(3.5).and(since.lessThan(40)), () => {
                  const rel = p.xz.sub(vec2(HIT.x, HIT.z)).toVar();
                  const outward = rel.div(max(off, 1)).toVar();
                  const back = mapAt(p.xz.sub(outward.mul(8))).toVar();
                  If(back.x.greaterThan(1), () => {
                    const streak = texture3D(billows, vec3(atan(rel.y, rel.x).mul(16 / (Math.PI * 2)), y.div(9), off.sub(since.mul(9)).div(90)), 0).x;
                    rag.assign(smoothstep(3.5, 0.3, y).mul(smoothstep(3, 9, dot(back.zw, outward))).mul(smoothstep(1, 5, back.x))
                      .mul(smoothstep(0.62, 0.95, streak)).mul(thickness(back.y)).mul(0.45));
                  });
                });
                const density = body.add(veil).mul(edge).mul(gust).mul(mix(float(1), smoothstep(0.3, 0.72, large.w).mul(1.7).add(0.1), open)).toVar();
                const nearby = smoothstep(45, 6, t).toVar();
                const swirls = float(1).toVar();
                If(density.add(haze).greaterThan(0.004).and(nearby.greaterThan(0)), () => {
                  const fine = carriedAt(p.xz, p.y.sub(since.mul(0.9)), drift, 1, 27).toVar();
                  swirls.assign(mix(float(1), smoothstep(0.42, 0.8, fine.x.mul(0.55).add(fine.y.mul(0.25)).add(fine.w.mul(0.2))).mul(2), nearby));
                });
                // Thinner near the eye, so that who stands in it sees some thirty metres.
                const inside = min(min(p.x.sub(GRID.x0), float(GRID.x0 + SPAN).sub(p.x)), min(p.z.sub(GRID.z0), float(GRID.z0 + SPAN).sub(p.z)));
                const tongues = large.x.sub(mean.x).mul(110).add(layers.y.sub(mean.y).mul(45));
                const rim = smoothstep(RIM.gone, RIM.full, inside.add(tongues)).mul(smoothstep(0, RIM.seen, inside));
                // The thin haze keeps the far wider thinning, or it lies over the lobes near the eye as a flat veil.
                const cap = mix(mix(float(0.06), float(1), smoothstep(8, 80, t)), mix(float(0.06), float(1), smoothstep(3, 25, t)), smoothstep(0, 0.5, body));
                const sigma = min(density.mul(thickness(load)).add(haze).add(rag), cap).mul(swirls.mul(0.85).add(0.15)).mul(smoothstep(0.3, 2.5, t)).mul(rim).toVar();
                If(t.lessThan(90).and(body.greaterThan(0.05)).and(sigma.greaterThan(0.04)), () => {
                  met.assign(1);
                  If(tight.equal(0), () => {
                    If(bare.greaterThan(0), () => { back.assign(1); }).Else(() => { advance.assign(short); });
                  });
                });
                If(sigma.greaterThan(0.0015).and(back.equal(0)), () => {
                  const stretch = min(advance, to.sub(t)).toVar();
                  const reachOf = far.mul(2).add(1).mul(2.5).toVar();
                  If(tight.equal(0).or(unlit.greaterThanEqual(RELIT)), () => {
                    unlit.assign(0);
                    const tau = float(0).toVar();
                    const along = p.add(sun.mul(reachOf)).toVar();
                    const alongY = y.add(sun.y.mul(reachOf)).toVar();
                    const toSun = mix(lobesOf(noiseAt(along.xz, alongY, drift, far), far), float(0.74), open.mul(0.92)).toVar();
                    const there = mapAt(along.xz).toVar();
                    tau.addAssign(bodyOf(covered(topOf(there.x).mul(ragged.mul(0.95).add(0.42)), alongY), toSun, far).mul(thickness(there.y)).mul(4.5));
                    for (const [away, long] of [[9, 9], [24, 20]]) {
                      const at = mapAt(p.xz.add(sun.xz.mul(away))).toVar();
                      tau.addAssign(covered(topOf(at.x), y.add(sun.y.mul(away))).mul(thickness(at.y)).mul(0.45 * long));
                    }
                    keptTau.assign(tau);
                    keptToSun.assign(toSun);
                    // Up and toward the eye, where the open air is, so that folds show on an upright face too.
                    keptUp.assign(mix(lobesOf(noiseAt(p.xz.sub(ray.xz.mul(reachOf)), y.add(reachOf), drift, far), far), float(0.74), open.mul(0.92)));
                  });
                  const tau = keptTau;
                  const toSun = keptToSun;
                  const up = keptUp;
                  const houses = smoothstep(-1.5, 1.5, p.y.sub(land.g));
                  // Only half of the big cloud's shade, or the whole town round the strike would be one dull tone.
                  const lit = houses.mul(shade.sunAt(p).mul(0.65).add(0.35)).toVar();
                  // The haze and the thin sheet on the shore have no skin, so the lobes' light and shade must not dapple them.
                  const hazy = max(haze.div(sigma.max(haze)), open.mul(0.85)).toVar();
                  const facing = mix(clamp(lobes.sub(toSun).mul(2.6).add(0.75), 0.15, 2), float(0.7), hazy).toVar();
                  const direct = exp(tau.negate()).mul(phase).mul(facing).add(exp(tau.mul(-0.2)).mul(0.16)).mul(lit).toVar();
                  const above = max(top.sub(y), 0);
                  const clearAbove = exp(above.mul(sigma).mul(-0.6)).mul(0.65).add(0.35).toVar();
                  // The upper side of a lobe takes the sky and its under side does not.
                  const crown = mix(clamp(lobes.sub(up).mul(4.2).add(0.85), 0.12, 2.4), float(1), hazy).toVar();
                  const low = smoothstep(-0.5, 7, y).mul(0.35).add(0.65);
                  // From the finer sizes, because the skin that shows has the largest lobes' value nearly the same everywhere.
                  const crease = mix(smoothstep(0.4, 0.95, dot(n.xyz, vec3(0.3, 0.45, 0.25))).mul(1.3).add(0.3), float(0.9), hazy).toVar();
                  // More as the cloud thins out above, otherwise the standing haze goes black in its shade.
                  const skylit = vec3(0.5, 0.56, 0.72).mul(clearAbove).mul(crown).add(vec3(0.4, 0.31, 0.22).mul(clearAbove.mul(0.5).add(0.35)).mul(crown.mul(0.7).add(0.35))).mul(crease).mul(low).mul(smoothstep(18, 55, since).mul(0.7).add(1)).mul(mix(float(1), smoothstep(0, 13, y).mul(0.6).add(0.95), passed)).mul(smoothstep(115, 55, p.x).mul(0.4).add(1));
                  const tone = mix(mix(float(0.72), float(1.28), smoothstep(0.3, 0.7, layers.w)), float(1), open);
                  const albedo = mix(vec3(...DUST), vec3(...OLD_DUST), smoothstep(5, 40, since)).mul(tone);
                  const source = albedo.mul(sunLight.mul(direct).mul(0.42).mul(crease).mul(clearAbove.mul(0.6).add(0.4)).add(skylit)).mul(swirls.mul(0.9).add(0.1)).mul(ragged.mul(0.85).add(0.45)).toVar();
                  source.mulAssign(mix(finest.sub(mean.x).mul(RELIEF).add(1), float(1), hazy));
                  const fire = exp(max(off.sub(24), 0).div(-13)).mul(smoothstep(6.5, 2.5, since)).mul(smoothstep(10, 0, y)).toVar();
                  source.addAssign(vec3(5.5, 1.5, 0.16).mul(fire).mul(smoothstep(0.35, 0.85, n.w.add(lobes.oneMinus().mul(0.4)))));
                  source.addAssign(sunLight.mul(pow(mu.max(0), 6).mul(0.035)).mul(nearby).mul(lit));
                  source.addAssign(sunLight.mul(pow(mu.max(0), 4).mul(0.035)).mul(hazy).mul(shade.sunAt(p).mul(0.6).add(0.4)));
                  const through = exp(sigma.mul(stretch).negate()).toVar();
                  const share = clear.mul(through.oneMinus()).toVar();
                  sum.addAssign(source.mul(share));
                  deep.addAssign(t.mul(share));
                  If(firstAt.equal(0).and(through.lessThan(0.97)), () => { firstAt.assign(t); });
                  clear.mulAssign(through);
                  unlit.addAssign(sigma.mul(stretch));
                });
              });
              If(back.greaterThan(0), () => {
                t.assign(max(from, t.sub(last).add(short)));
                tight.assign(reach);
              }).Else(() => {
                t.addAssign(advance);
                last.assign(advance);
                If(tight.greaterThan(0), () => { spent.addAssign(1); });
                tight.assign(met.greaterThan(0).select(reach, max(tight.sub(1), 0)));
                bare.assign(met.oneMinus());
                close.subAssign(1);
              });
            });
          });
        });
        underlay();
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
    const stepped = Math.max(0, street.since);
    const age = Math.min(stepped, Math.max(0, time - HIT_AT));
    shown.value = street.steps > 0 ? 1 : 0;
    skirt.update(time);
    since.value = age;
    lead.value = Math.max(0, street.timeAt(street.steps) - time);
    sets.forEach((set, k) => {
      const at = setAt(stepped, k, age);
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
