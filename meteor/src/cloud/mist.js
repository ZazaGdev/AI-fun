import {
  Fn, If, dot, exp, float, length, max, min, mix, outputStruct, property, screenUV, smoothstep, sqrt, texture3D, uniform, vec3, vec4,
} from 'three/tsl';
import { MIST, mistAt } from '../blast/wave.js';
import { HIT_AT, HIT_POINT, fireAt, fireColorAt } from '../event/script.js';
import { awayAt, rayOf } from '../picture/half.js';

const THICK = 0.0065;
const SKYLIT = [0.5, 0.56, 0.7];

export function createMist({ billows, sky, seen }) {
  const shown = uniform(0);
  const radius = uniform(0);
  const inner = uniform(0);
  const amount = uniform(0);
  const fire = uniform(vec3());
  const centre = vec3(...HIT_POINT);
  const sun = vec3(sky.sun.x, sky.sun.y, sky.sun.z);
  const sunLight = vec3(sky.sunColor.r, sky.sunColor.g, sky.sunColor.b).mul(sky.sunLight);
  const lobe = (g, mu) => float(1 - g * g).div(float(1 + g * g).sub(mu.mul(2 * g)).pow(1.5));

  // Not marched in steps, which lay stripes across so thin a skin, and without a history, which would drag it: two thin shells, each
  // met where the ray crosses it, carry the noise.
  const march = (depth) => {
    const farOut = property('vec4');
    const near = Fn(() => {
      const front = vec4(0).toVar();
      const behind = vec4(0).toVar();
      const ray = rayOf(seen, screenUV).toVar();
      const rel = centre.sub(seen.eye).toVar();
      const nearest = dot(rel, ray).toVar();
      const off2 = max(dot(rel, rel).sub(nearest.mul(nearest)), 0).toVar();
      const most = radius.add(MIST.past + 30).toVar();
      If(off2.lessThan(most.mul(most)), () => {
        const wall = awayAt(seen, depth, screenUV, ray).toVar();
        const mu = dot(ray, sun).toVar();
        const lit = sunLight.mul(lobe(0.6, mu).mul(0.3).add(lobe(-0.25, mu).mul(0.3)).add(0.3)).mul(0.62).add(vec3(...SKYLIT).mul(1.05)).toVar();
        const deep = radius.sub(inner).max(0).toVar();

        const meet = (side, shell, out) => {
          const middle = radius.sub(MIST.skin * shell.at).toVar();
          const half = sqrt(max(middle.mul(middle).sub(off2), 0)).toVar();
          const p = seen.eye.add(ray.mul(nearest.add(half.mul(side)))).sub(centre).toVar();
          const n = p.div(max(length(p), 1)).toVar();
          // Read on the skin and not in the world, so that the patches ride out with it and do not swim through it.
          const skin = vec3(n.x, n.z, n.y);
          // Only the smooth channel, because the others are cells and would draw the mist as cauliflower.
          const broad = texture3D(billows, skin.mul(1.15).add(vec3(...shell.offset)), 0).w.toVar();
          // Close to the eye the warped noise shows as curled ghosts, so it gives way there to soft, larger forms.
          // Far past the nearest skin, because where a ray only grazes it, some 200 m off, the ghosts show strongest.
          const close = smoothstep(230, 110, nearest.add(half.mul(side)).abs()).toVar();
          const large = texture3D(billows, skin.mul(0.9).add(vec3(...shell.offset)), 0).w.toVar();
          const warped = skin.mul(3.1).add(vec3(...shell.offset.map((v) => v * 1.7 + 0.21))).add(broad.mul(close.oneMinus().mul(0.7)));
          const fine = texture3D(billows, warped, 0).w.toVar();
          const torn = mix(broad.mul(0.6).add(fine.mul(0.4)), large, close).toVar();
          const lumpy = mix(broad.sub(0.5).mul(50).add(fine.sub(0.5).mul(22)), large.sub(0.5).mul(24), close).toVar();
          const wide = deep.mul(shell.wide).toVar();
          const outer = middle.add(lumpy).add(wide).toVar();
          const under = middle.add(lumpy).sub(wide).max(0).toVar();
          const ho = sqrt(max(outer.mul(outer).sub(off2), 0)).toVar();
          const hi = sqrt(max(under.mul(under).sub(off2), 0)).toVar();
          const from = max(side < 0 ? nearest.sub(ho) : nearest.add(hi), 0.5).toVar();
          const to = min(side < 0 ? nearest.sub(hi) : nearest.add(ho), wall).toVar();
          // Never longer than this along the rim, or the shell lights up there as a soap bubble does.
          const long = to.sub(from).max(0).min(deep.mul(close.mul(-0.35).add(0.8))).toVar();
          // Because the moist air lies low over town and sea, so that the dome must be open on top.
          const low = mix(float(1.5), float(0.35), smoothstep(0.05, 0.8, n.y)).mul(smoothstep(1, 0.6, n.y.add(broad.sub(0.5).mul(0.8))));
          const patches = smoothstep(mix(float(0.46), float(0.4), close), mix(float(0.7), float(0.82), close), torn);
          const tau = long.mul(patches).mul(low).mul(smoothstep(2, 50, from.add(to).mul(0.5))).mul(close.mul(-0.55).add(1)).mul(amount).mul(THICK).toVar();
          const share = exp(tau.negate()).oneMinus().toVar();
          const bright = lit.mul(fine.sub(0.5).mul(close.oneMinus().mul(0.7)).add(1)).add(fire.div(max(length(p).div(150), 0.6)));
          out.assign(vec4(out.rgb.add(bright.mul(share).mul(out.a.oneMinus())), out.a.add(share.mul(out.a.oneMinus()))));
        };

        const [outside, within] = [{ at: 0.2, wide: 0.55, offset: [0, 0, 0] }, { at: 0.75, wide: 0.45, offset: [0.43, 0.17, 0.61] }];
        meet(-1, outside, front);
        meet(-1, within, front);
        meet(1, within, behind);
        meet(1, outside, behind);
      });
      farOut.assign(behind);
      return front;
    })();
    return outputStruct(near, farOut);
  };

  function update(time) {
    const at = mistAt(time - HIT_AT);
    shown.value = at.amount > 0 ? 1 : 0;
    radius.value = at.radius;
    inner.value = at.inner;
    amount.value = at.amount;
    fire.value.set(...fireColorAt(time)).multiplyScalar(fireAt(time) * 0.012);
  }

  return { shown, march, update };
}
