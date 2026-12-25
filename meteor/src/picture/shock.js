import { Vector3 } from 'three/webgpu';
import { Fn, If, abs, dot, exp, float, max, min, mx_noise_float, screenUV, smoothstep, sqrt, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { JOLT_FOR, bendAt, joltAt, thickAt } from '../blast/wave.js';
import { arrivalAt } from '../blast/blast.js';
import { HIT_POINT } from '../event/script.js';
import { awayAt, rayOf } from './half.js';

export function createShock({ seen, strike }) {
  const pixels = uniform(0);
  const thick = uniform(3);
  const jolt = uniform(0);
  const shake = uniform(0);
  const centre = vec3(...HIT_POINT);
  const hit = new Vector3(...HIT_POINT);
  // A switch, because the check has to compare the picture with and without the bend.
  const state = { on: true };

  const bend = (hazy, depth, dust) => Fn(() => {
    const at = screenUV.toVar();
    const out = hazy.sample(at).level(0).rgb.toVar();
    If(pixels.greaterThan(0), () => {
      const ray = rayOf(seen, screenUV).toVar();
      const rel = centre.sub(seen.eye).toVar();
      const nearest = dot(rel, ray).toVar();
      const off = sqrt(max(dot(rel, rel).sub(nearest.mul(nearest)), 0)).toVar();
      const w = thick.toVar();
      const wall = awayAt(seen, depth, screenUV, ray).toVar();
      const R = strike.front.toVar();
      If(off.lessThan(R.add(w.mul(2))), () => {
        const n = seen.eye.add(ray.mul(nearest)).sub(centre).div(max(off, 1)).toVar();
        const uneven = float(0).toVar();
        // Only near the rim, because the noise is the dear part and nothing is seen further in.
        If(off.greaterThan(R.mul(0.6)), () => {
          const broad = mx_noise_float(n.mul(3.1)).toVar();
          const fine = mx_noise_float(n.mul(9.7).add(17)).toVar();
          uneven.assign(broad.mul(2).add(fine.mul(1.4)).add(0.7).clamp(0.04, 1.5));
          R.mulAssign(fine.mul(0.012).add(broad.mul(0.018)).add(1));
        });
        const inner = R.sub(w);
        const outer = sqrt(max(R.mul(R).sub(off.mul(off)), 0)).toVar();
        const hollow = sqrt(max(inner.mul(inner).sub(off.mul(off)), 0)).toVar();
        const clipped = (from, to) => max(min(to, wall).sub(max(from, 0)), 0);
        const path = clipped(nearest.sub(outer), nearest.sub(hollow)).add(clipped(nearest.add(hollow), nearest.add(outer)));
        const glance = path.div(sqrt(R.mul(w).mul(2)).mul(2)).clamp(0, 1).toVar();
        const rim = (where, wide) => exp(off.sub(R).div(w).add(where).div(wide).pow2().negate());
        const open = smoothstep(nearest.sub(w.mul(3)), nearest.add(w.mul(3)), wall).mul(smoothstep(0, 30, nearest)).toVar();
        const air = dust.sample(screenUV).level(0).toVar();
        const clear = air.g.mul(smoothstep(nearest.add(20), nearest.sub(20), air.r)).mul(0.85).oneMinus().toVar();
        const seenAt = uneven.mul(clear).toVar();
        const shift = glance.pow(1.3).mul(pixels).mul(seenAt).toVar();
        const line = rim(0.5, 0.45).mul(0.3).sub(rim(1.7, 0.75).mul(0.2)).mul(open).mul(seenAt).toVar();

        const touch = seen.eye.add(ray.mul(wall)).sub(centre).toVar();
        const past = touch.length().sub(strike.front).toVar();
        // Wider than the rim, because along the ground seen from low down a few metres are no more than a pixel.
        const broadW = w.mul(2.2);
        If(wall.lessThan(seen.far.mul(0.9)).and(abs(past).lessThan(broadW.mul(4))), () => {
          const patch = mx_noise_float(touch.mul(0.045)).mul(0.9).add(mx_noise_float(touch.mul(0.17).add(5)).mul(0.5)).add(0.75).clamp(0, 1.4).toVar();
          const there = (where, wide) => exp(past.div(broadW).add(where).div(wide).pow2().negate());
          line.addAssign(there(0.3, 0.3).mul(0.85).sub(there(1.15, 0.65).mul(0.42)).mul(patch).mul(clear));
          shift.addAssign(there(0.8, 0.9).mul(pixels).mul(0.75).mul(patch).mul(clear));
        });

        const size = seen.right.length().div(seen.up.length()).toVar();
        const aside = vec2(dot(n, seen.right.normalize()), dot(n, seen.up.normalize()).negate()).toVar();
        const way = aside.div(max(aside.length(), 0.2)).toVar();
        const from = at.sub(way.mul(shift).div(vec2(size.mul(1080), 1080))).toVar();
        // Or a roof that stands before the front would be smeared into the air behind it.
        If(awayAt(seen, depth, from, rayOf(seen, from)).lessThan(min(wall, nearest).mul(0.85)), () => { from.assign(at); });
        out.assign(hazy.sample(from).level(0).rgb.mul(line.mul(pixels.div(14).add(0.3)).add(1).max(0)));
      });
    });
    If(jolt.greaterThan(0), () => {
      const push = vec2(0.35, 1).mul(shake).mul(7).div(vec2(1920, 1080)).toVar();
      const spread = vec2(0.35, 1).mul(jolt).mul(7).div(vec2(1920, 1080)).toVar();
      const uv = screenUV.add(push).toVar();
      const soft = hazy.sample(uv).level(0).rgb.add(hazy.sample(uv.add(spread)).level(0).rgb).add(hazy.sample(uv.sub(spread)).level(0).rgb).div(3);
      out.assign(out.add(soft.sub(hazy.sample(screenUV).level(0).rgb)));
    });
    return vec4(out, 1);
  })();

  function update(eye) {
    const front = state.on ? strike.front.value : 0;
    pixels.value = bendAt(front);
    thick.value = thickAt(front);
    const away = eye.distanceTo(hit);
    jolt.value = state.on && strike.since.value > 0 ? joltAt(strike.since.value, away) : 0;
    shake.value = jolt.value * Math.sin(((strike.since.value - arrivalAt(away)) / JOLT_FOR) * Math.PI * 3);
  }

  return { bend, update, state };
}
