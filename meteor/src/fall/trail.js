import { Vector2, Vector3 } from 'three/webgpu';
import {
  Break, Fn, If, Loop, cos, dot, exp, float, interleavedGradientNoise, length, log, max, min, mix, outputStruct, perspectiveDepthToViewZ, pow, property, screenCoordinate, screenUV, sin, smoothstep, sqrt, texture3D, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { FIRST_SEEN, HIT_AT, HIT_POINT, UP, distanceLeft, lightColorAt, lightAt } from '../event/script.js';
import { passedNode } from './head.js';

const WIND = [3.4, 0, 1.1];
const FARTHEST = 24000;
const STEPS = 28;
const GONE_AFTER = 200;
const THICK = 0.13;

const hit = new Vector3(...HIT_POINT);
const axis = new Vector3(...UP);
const sideways = axis.clone().cross(new Vector3(0, 1, 0)).normalize();
const upwards = sideways.clone().cross(axis);

const widthOf = (age) => (25 + 12.5 * Math.sqrt(age)) * (0.25 + 0.75 * Math.min(1, age / 0.7));

export function createTrailField(noise) {
  const [U, side, lift, wind] = [vec3(...UP), vec3(sideways.x, sideways.y, sideways.z), vec3(upwards.x, upwards.y, upwards.z), vec3(...WIND)];
  const sample = (uvw) => texture3D(noise, uvw, 0);

  // x: extinction per metre, y: the heat of the core. The dust cloud of the blast marches the same function.
  const trailAt = Fn(([p, time]) => {
    const out = vec2(0).toVar();
    const rel = p.sub(vec3(...HIT_POINT)).toVar();
    const far = dot(rel, U).toVar();
    If(far.greaterThan(0).and(far.lessThan(FARTHEST)), () => {
      const passed = passedNode(far).toVar();
      const age = time.sub(passed).toVar();
      If(age.greaterThan(0).and(age.lessThan(GONE_AFTER)), () => {
        const radial = rel.sub(wind.mul(age)).toVar();
        radial.subAssign(U.mul(dot(radial, U)));
        const young = smoothstep(0, 0.7, age).mul(0.75).add(0.25);
        const width = sqrt(age).mul(12.5).add(25).mul(young).toVar();
        const radius = width.mul(0.5);
        // The winds at different heights pull the trail into slow zigzags.
        const kink = sample(vec3(far.div(1700), age.mul(0.0017).add(0.21), 0.37)).g.sub(0.5);
        const kink2 = sample(vec3(far.div(1300).add(0.53), 0.71, age.mul(0.0013))).g.sub(0.5);
        const bend = min(age, 60).mul(1.7).add(5);
        const x = dot(radial, side).add(kink.mul(bend)).toVar();
        const y = dot(radial, lift).add(kink2.mul(bend).mul(0.6)).toVar();
        const turn = far.mul(0.0085).add(age.mul(0.055));
        const [c, s] = [cos(turn).toVar(), sin(turn).toVar()];
        const roll = vec2(c.mul(0.15).add(1), s.mul(0.35)).mul(radius.mul(0.78));
        const at = vec2(x, y).toVar();
        const gap = min(length(at.sub(roll)), length(at.add(roll))).div(radius.mul(0.68)).toVar();
        If(gap.lessThan(1.9), () => {
          const turned = vec2(x.mul(c).add(y.mul(s)), y.mul(c).sub(x.mul(s))).div(width.mul(1.7)).toVar();
          const churn = age.mul(0.006);
          const uvw = vec3(far.div(150).add(churn), turned.x, turned.y.add(churn.mul(0.6))).toVar();
          const big = sample(uvw);
          const small = sample(uvw.mul(vec3(3.1, 2.7, 2.7)).add(big.g.mul(0.35)));
          const lump = big.r.mul(0.66).add(small.r.mul(0.34)).toVar();
          const body = smoothstep(0, 0.16, float(1).sub(gap).add(lump.sub(0.5).mul(2.6)));
          const left = float(HIT_AT).sub(passed);
          const burn = smoothstep(8.3, 4.6, left).mul(0.8).add(0.2).add(exp(left.sub(2.95).div(0.28).pow(2).negate()).mul(0.9));
          const thinned = pow(float(28).div(width.max(28)), 1.05).mul(smoothstep(GONE_AFTER, 80, age)).mul(smoothstep(20, 200, far));
          const ragged = mix(float(1), small.r.mul(1.7).add(0.15), smoothstep(10, 90, age));
          out.x.assign(body.mul(lump.mul(lump).mul(1.9).add(0.25)).mul(burn).mul(thinned).mul(ragged).mul(THICK));
        });
        out.y.assign(exp(age.mul(-2.6)).mul(smoothstep(radius.mul(0.9), 0, length(at))));
      });
    });
    return out;
  });

  return { trailAt };
}

export function createTrail({ noise, sky }) {
  const { trailAt } = createTrailField(noise);
  const seen = {
    eye: uniform(new Vector3()), forward: uniform(new Vector3()), right: uniform(new Vector3()), up: uniform(new Vector3()),
    near: uniform(0.1), far: uniform(9000), size: uniform(new Vector2(1, 1)), tick: uniform(0),
  };
  const time = uniform(0);
  const smoking = uniform(0);
  const nose = uniform(0);
  const hull = uniform(40);
  const middle = uniform(new Vector3());
  const headAt = uniform(new Vector3());
  const headLight = uniform(new Vector3());
  // The stretch inside the box of the dust cloud is marched there, together with the dust.
  const boxed = uniform(0);
  const boxLow = uniform(new Vector3());
  const boxHigh = uniform(new Vector3());

  const rayOf = (uv) => seen.forward.add(seen.right.mul(uv.x.mul(2).sub(1))).add(seen.up.mul(float(1).sub(uv.y.mul(2)))).normalize();
  const awayAt = (depth, uv, ray) => {
    const z = perspectiveDepthToViewZ(depth.sample(uv).r, seen.near, seen.far).negate();
    return z.greaterThan(seen.far.mul(0.93)).select(float(1e7), z.div(dot(ray, seen.forward.normalize())));
  };

  const sun = vec3(sky.sun.x, sky.sun.y, sky.sun.z);
  const sunLight = vec3(sky.sunColor.r, sky.sunColor.g, sky.sunColor.b).mul(sky.sunLight);

  // The march here and the one in the cloud's box must share this, or the trail shows the box as a straight seam.
  const extinctionOf = (here) => here.x.max(here.y.mul(0.006));
  const smokeLight = Fn(([p, here, toSun, ownShade]) => {
    const U = vec3(...UP);
    const passed = passedNode(dot(p.sub(vec3(...HIT_POINT)), U));
    const age = time.sub(passed).max(0);
    const deep = sqrt(age).mul(12.5).add(25).mul(0.5).min(70).toVar();
    const s1 = trailAt(p.add(sun.mul(deep.mul(0.35))), time).x;
    const s2 = trailAt(p.add(sun.mul(deep.mul(1.2))), time).x;
    const thick = s1.mul(deep.mul(0.6)).add(s2.mul(deep));
    // Thick smoke must stay white, so a second term stands for light scattered many times.
    const lit = exp(thick.negate()).mul(0.65).add(exp(thick.mul(-0.18)).mul(0.35)).toVar();
    const rel = p.sub(vec3(...HIT_POINT)).sub(vec3(...WIND).mul(age));
    const radial = rel.sub(U.mul(dot(rel, U)));
    const facing = dot(radial, sun).div(deep.mul(1.2)).clamp(-1, 1).mul(0.5).add(0.5);
    const overhead = radial.y.div(deep.mul(1.2)).clamp(-1, 1).mul(0.5).add(0.5);
    const phase = float(0.62).add(pow(toSun.max(0), 6).mul(1.5));
    const sunlit = mix(sunLight, vec3(sky.sunLight * 0.8), 0.25).mul(lit.mul(facing.mul(facing).mul(1.1).add(0.12))).mul(phase).mul(0.8).mul(ownShade);
    const shade = mix(vec3(0.16, 0.2, 0.3), vec3(0.5, 0.6, 0.82), overhead).mul(lit.mul(0.4).add(0.6)).mul(ownShade.mul(0.4).add(0.6));
    const toHead = headAt.sub(p);
    const fromHead = headLight.div(dot(toHead, toHead).div(90000).add(1));
    const heat = mix(vec3(1, 0.16, 0.02), vec3(1, 0.6, 0.2), here.y).mul(here.y.mul(here.y)).mul(5);
    return sunlit.add(shade).add(fromHead).add(heat);
  });

  const marched = (depth, behind) => Fn(() => {
    const out = vec4(0).toVar();
    behind.assign(vec4(0));
    If(smoking.greaterThan(0), () => {
      const ray = rayOf(screenUV).toVar();
      const scene = awayAt(depth, screenUV, ray).toVar();
      const U = vec3(...UP);
      const w = seen.eye.sub(middle).toVar();
      const du = dot(ray, U).toVar();
      const wu = dot(w, U).toVar();
      const across = ray.sub(U.mul(du)).toVar();
      const off = w.sub(U.mul(wu)).toVar();
      const a = dot(across, across).max(1e-6).toVar();
      const b = dot(across, off).toVar();
      const inside = b.mul(b).sub(a.mul(dot(off, off).sub(hull.mul(hull)))).toVar();
      If(inside.greaterThan(0), () => {
        const root = sqrt(inside);
        const safe = du.abs().lessThan(1e-4).select(float(1e-4), du);
        const low = nose.sub(hull).sub(wu).div(safe);
        const high = hull.add(FARTHEST).sub(wu).div(safe);
        const from = max(max(b.negate().sub(root).div(a), min(low, high)), 0).toVar();
        const to = min(min(b.negate().add(root).div(a), max(low, high)), scene).toVar();
        If(to.greaterThan(from), () => {
          // Steps grow with the distance, so that looking along the way does not skip what is near.
          const start = from.max(40).min(to).toVar();
          const grow = to.div(start.max(1)).max(1).toVar();
          const jitter = interleavedGradientNoise(screenCoordinate.xy.add(seen.tick.mul(5.588238))).toVar();
          const clear = float(1).toVar();
          const light = vec3(0).toVar();
          const firstAt = float(0).toVar();
          const toSun = dot(ray, sun).toVar();
          const last = from.toVar();
          const safeRay = ray.add(vec3(1e-6)).toVar();
          const b0 = boxLow.sub(seen.eye).div(safeRay);
          const b1 = boxHigh.sub(seen.eye).div(safeRay);
          const [nearer, farther] = [min(b0, b1).toVar(), max(b0, b1).toVar()];
          const enter = max(max(nearer.x, nearer.y), nearer.z).toVar();
          const leave = min(min(farther.x, farther.y), farther.z).toVar();
          const cut = boxed.greaterThan(0).and(leave.greaterThan(max(enter, 0))).toVar();
          const crossed = float(0).toVar();
          const layer = () => {
            const covers = clear.oneMinus().toVar();
            const hazed = float(1).sub(exp(firstAt.div(9000).negate())).mul(0.85);
            const glow = nose.greaterThan(0).select(sky.glowToward(ray), vec3(0));
            return vec4(mix(light, sky.haze.mul(covers), hazed).add(glow.mul(covers)), covers);
          };
          Loop(STEPS, ({ i }) => {
            const t = start.mul(pow(grow, float(i).add(jitter).div(STEPS))).toVar();
            const step = t.sub(last).max(0).min(to.sub(from)).toVar();
            last.assign(t);
            const p = seen.eye.add(ray.mul(t)).toVar();
            const here = vec2(0).toVar();
            If(cut.and(t.greaterThan(leave)).and(crossed.equal(0)), () => {
              out.assign(layer());
              light.assign(vec3(0));
              clear.assign(1);
              firstAt.assign(0);
              crossed.assign(1);
            });
            If(cut.not().or(t.lessThan(enter)).or(t.greaterThan(leave)), () => { here.assign(trailAt(p, time)); });
            If(here.x.greaterThan(0.0004).or(here.y.greaterThan(0.02)), () => {
              const through = exp(extinctionOf(here).mul(step).negate()).toVar();
              light.addAssign(smokeLight(p, here, toSun, float(1)).mul(clear).mul(through.oneMinus()));
              If(firstAt.equal(0).and(through.lessThan(0.97)), () => { firstAt.assign(t); });
              clear.mulAssign(through);
            });
            If(clear.lessThan(0.015), () => { Break(); });
          });
          If(crossed.greaterThan(0), () => { behind.assign(layer()); }).Else(() => { out.assign(layer()); });
        });
      });
    });
    return out;
  })();

  // Two layers, what lies before the box and what lies past it: the cloud must go between them, or the order flips at its border.
  const march = (depth) => {
    const behind = property('vec4');
    return outputStruct(marched(depth, behind), behind);
  };

  return {
    trailAt,
    smokeLight,
    extinctionOf,
    march,
    smoking,
    time,
    hull,
    middle,
    nose,
    boxed,
    boxLow,
    boxHigh,
    seen,
    update(now) {
      const on = now > FIRST_SEEN + 0.6 && now < HIT_AT + GONE_AFTER;
      smoking.value = on ? 1 : 0;
      time.value = now;
      if (!on) return;
      const oldest = Math.max(0, now - (HIT_AT - 6));
      hull.value = widthOf(oldest) * 0.95 + Math.min(oldest, 60) * 0.95 + 8;
      const drift = Math.max(0, now - (HIT_AT - 3));
      middle.value.set(...WIND).multiplyScalar(drift).add(hit);
      const head = distanceLeft(HIT_AT - now);
      nose.value = head;
      headAt.value.copy(axis).multiplyScalar(head).add(hit);
      const shine = now < HIT_AT ? lightAt(now) : 0;
      headLight.value.set(...lightColorAt(now)).multiplyScalar(shine * 0.2);
    },
  };
}
