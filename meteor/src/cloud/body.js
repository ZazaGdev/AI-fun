import { exp, float, length, max, min, mix, smoothstep, texture3D, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { bodyAt } from './grid.js';

const RATE = 0.3;
const THIN = 0.55;
const EARTH_SHARE = 0.6;

// The body is held as well as the motion, because a fluid this coarse does not keep a mushroom by itself.
export function createBody(noise) {
  const top = uniform(100);
  const half = uniform(45);
  const deep = uniform(30);
  const hold = uniform(0);
  const trim = uniform(0);

  const rough = (at) => texture3D(noise, at, 0);

  const distance = (axis, y, since, stemWide) => {
    const rad = length(axis).toVar();
    const middle = top.sub(deep).toVar();
    // The body must hang the rim itself late on, because the flow no longer curls it down and the head turns into a ball on a cone.
    const hung = smoothstep(18, 38, since).toVar();
    const under = deep.mul(mix(float(0.75), float(0.35), hung));
    const dome = length(vec2(rad.div(half), y.sub(middle).div(mix(under, deep, smoothstep(deep.negate(), deep, y.sub(middle)))))).toVar();
    const rim = length(vec2(rad.sub(half.mul(0.74)), y.sub(middle.sub(deep.mul(mix(float(0.85), float(1.15), hung)))))).div(half.mul(0.34)).toVar();
    // The neck must narrow late on, otherwise the old head is a ball on a cone with no rim hanging over.
    const neck = smoothstep(55, 30, since).mul(0.6);
    const flare = smoothstep(60, 0, y).mul(0.6).add(smoothstep(middle.sub(deep.mul(2.2)), middle.sub(deep.mul(0.6)), y).mul(neck)).add(1);
    const stem = max(rad.div(stemWide.mul(flare).mul(1.1)), y.sub(middle).div(deep).add(1)).toVar();

    const inHead = smoothstep(middle.sub(deep.mul(2)), middle.sub(deep), y).toVar();
    const lift = mix(since.mul(7), middle, inHead);
    const at = vec3(axis.x, y.sub(lift), axis.y).div(half).toVar();
    const large = rough(at.div(1.9)).r;
    const small = rough(at.div(0.85).add(0.37)).r;
    const lumps = float(0.48).sub(large).mul(1.2).add(float(0.48).sub(small).mul(0.8));
    return min(min(dome, rim), stem).add(lumps);
  };

  return {
    hold,
    trim,
    update(since) {
      const body = bodyAt(since);
      top.value = body.top;
      half.value = body.half;
      deep.value = body.deep;
      hold.value = body.hold;
      trim.value = body.trim;
    },

    feed(m, q, axis, since, dt, stemWide) {
      const away = distance(axis, q.y, since, stemWide).toVar();
      const inside = smoothstep(1.12, 0.88, away).toVar();
      const patch = rough(vec3(axis.x, q.y.sub(since.mul(6)), axis.y).div(95).add(0.61)).g.toVar();
      const want = inside.mul(patch.mul(0.8).add(0.75));
      const held = m.x.add(m.y).toVar();
      const rate = mix(float(RATE), float(RATE * 0.7), smoothstep(20, 45, since));
      const add = want.sub(held).max(0).mul(rate.mul(hold).mul(dt).min(1)).toVar();
      // The share of earth must be the one already there, or the fed matter shows as patches of another colour.
      const drawn = rough(vec3(axis.x, q.y.sub(since.mul(6)), axis.y).div(48).add(0.13)).g.sub(0.5).mul(1.1).add(EARTH_SHARE);
      const share = mix(drawn, m.y.div(held.max(1e-3)), held.mul(1.5).min(0.6)).clamp(0.2, 0.85);
      const outside = smoothstep(1.05, 1.5, away).mul(smoothstep(20, 45, q.y));
      const hanging = smoothstep(top.sub(deep), top.sub(deep.mul(2.2)), q.y).add(1);
      // The old stem leans off the line it is held on, so that trimming it late takes all of it at once.
      const spared = smoothstep(38, 58, since).mul(smoothstep(170, 110, length(axis))).mul(smoothstep(top.sub(deep.mul(2)), top.sub(deep.mul(2.6)), q.y));
      const keep = exp(outside.mul(hanging).mul(spared.oneMinus()).mul(trim).mul(dt).mul(-THIN));
      return vec4(m.x.add(add.mul(share.oneMinus())).mul(keep), m.y.add(add.mul(share)).mul(keep), m.z, m.w);
    },
  };
}
