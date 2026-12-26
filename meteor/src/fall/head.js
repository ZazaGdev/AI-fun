import { Vector3, Vector4 } from 'three/webgpu';
import { Break, If, Loop, cross, dot, exp, float, length, log, max, mix, normalize, smoothstep, texture3D, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { BRAKING, FAST_FOR, FAST_FROM, HIT_AT, REACH, TOP_SPEED, UP, along, distanceLeft, ease, lightAt } from '../event/script.js';

const BREAKS_AT = 3.05;

// Written out and not drawn by chance, so that every run breaks the same way.
// lag m/s^1.7, aside and drop m/s, gone with this many seconds to go, brightness against the head.
const PIECES = [
  [95, 34, -6, 1.5, 0.34], [210, -26, 9, 0.9, 0.2], [60, -44, -14, 1.9, 0.16], [330, 18, 22, 0.55, 0.26],
  [150, 52, 4, 1.15, 0.12], [430, -15, -20, 0.3, 0.18], [260, 40, 30, 1.35, 0.1], [520, -48, 12, 0.8, 0.09],
];
export const BODIES = PIECES.length + 1;

const side = new Vector3(...UP).cross(new Vector3(0, 1, 0)).normalize();
const lift = side.clone().cross(new Vector3(...UP));

export function piecesAt(time) {
  const left = HIT_AT - time;
  const since = BREAKS_AT - left;
  return PIECES.map(([lag, aside, drop, gone, bright], k) => {
    if (since <= 0 || left <= gone) return { at: along(distanceLeft(left)), power: 0 };
    const at = along(distanceLeft(left) + lag * since ** 1.7);
    const spread = since ** 1.15;
    const fall = drop * spread + 3 * since * since;
    const flicker = 0.75 + 0.25 * Math.sin(time * (23 + k * 5.3) + k * 2.1) * Math.sin(time * (11 + k * 1.7));
    return {
      at: [at[0] + (side.x * aside + lift.x * drop) * spread, at[1] + lift.y * drop * spread - fall * 0.5, at[2] + (side.z * aside + lift.z * drop) * spread],
      power: bright * ease(0, 0.25, since - k * 0.03) * ease(gone, gone + 0.5, left) * (flicker + 0.6 * ease(0.35, 0.05, left - gone - 0.15)),
    };
  });
}

export const headPower = (time) => (time >= HIT_AT || lightAt(time) <= 0 ? 0 : (7 * ease(FIRST_SEEN, FIRST_SEEN + 0.8, time) + 55 * lightAt(time) ** 0.62));
const FIRST_SEEN = 11.6;

export function createHead(noise) {
  const toward = uniformArray(Array.from({ length: BODIES }, () => new Vector3(0, 1, 0)), 'vec3');
  const back = uniformArray(Array.from({ length: BODIES }, () => new Vector3(1, 0, 0)), 'vec3');
  const shape = uniformArray(Array.from({ length: BODIES }, () => new Vector4()), 'vec4');
  const coreStart = uniform(new Vector3());
  const headAway = uniform(0);
  const coreLong = uniform(0);
  const power = uniform(0);
  const seconds = uniform(0);
  const pixel = uniform(0.001);
  const up = new Vector3(...UP);
  const view = new Vector3();
  const tail = new Vector3();

  function update(time, camera) {
    const left = HIT_AT - time;
    const shine = headPower(time);
    const light = lightAt(time);
    seconds.value = time % 100;
    power.value = shine;
    headAway.value = distanceLeft(left);
    coreStart.value.set(...along(headAway.value));
    coreLong.value = Math.min(9000, distanceLeft(left + 1.1) - headAway.value);
    const flicker = 1 + 0.12 * Math.sin(time * 37) * Math.sin(time * 13.3) + 0.08 * Math.sin(time * 71);
    const bodies = [{ at: coreStart.value.toArray(), power: 1 }, ...piecesAt(time)];

    bodies.forEach(({ at, power: share }, k) => {
      view.set(...at).sub(camera.position);
      const away = view.length();
      view.divideScalar(away);
      tail.copy(up).addScaledVector(view, -up.dot(view));
      const seen = tail.length();
      tail.divideScalar(Math.max(seen, 1e-4));
      const least = k ? 1.2 * pixel.value : 0.0012 + 0.0078 * Math.sqrt(Math.min(1, light / 60));
      const core = Math.max((k ? 1.1 : 2.6) / away, least, 1.2 * pixel.value);
      const long = Math.max(((k ? 160 : 120) * seen) / away, core * (k ? 16 : 13) * Math.min(1, seen * 3));
      toward.array[k].copy(view);
      back.array[k].copy(tail);
      shape.array[k].set(away, shine * share * (k ? 1 : flicker), core, long);
    });
  }

  // Everything is measured as an angle from the eye, so that a head 90 km off and one over the roofs use one rule.
  const shine = (eye, ray, sceneAway) => {
    const light = vec3(0).toVar();
    If(power.greaterThan(0), () => {
      Loop(BODIES, ({ i }) => {
        const body = shape.element(i).toVar();
        const v = toward.element(i).toVar();
        const facing = dot(ray, v).toVar();
        If(body.y.greaterThan(0).and(facing.greaterThan(0.8)).and(body.x.lessThan(sceneAway)), () => {
          const delta = ray.sub(v.mul(facing)).toVar();
          const t = back.element(i).toVar();
          const u = dot(delta, t).toVar();
          const w = dot(delta, cross(v, t)).toVar();
          const core = body.z;
          const first = i.equal(0);
          const rough = texture3D(noise, vec3(u.div(core).mul(0.11).sub(seconds.mul(3.1)), w.div(core).mul(0.3), seconds.mul(0.9).add(float(i).mul(0.37))), 0).toVar();
          // Stretched back along the way and torn at the edge, so that it is never a disc.
          const stretched = u.greaterThan(0).select(u.div(2.3), u);
          const even = length(vec2(w.mul(1.15), stretched)).div(core).toVar();
          // Only the core is torn: in the halo, which reaches over half the sky, the tile of the noise shows as scales.
          const torn = first.select(rough.r.sub(0.5), float(0)).mul(smoothstep(6, 2, even));
          const r = even.div(torn.mul(1.1).add(1)).toVar();
          // To nothing before the cone of the test above ends, or its rim stands in the sky as an arc.
          const reach = smoothstep(0.8, 0.92, facing);
          const centre = exp(r.mul(r).mul(-1.6));
          const halo = float(1).div(r.mul(r).div(9).add(1).pow(1.6)).mul(reach);
          const uu = u.div(body.w).toVar();
          const width = core.mul(uu.max(0).mul(2.4).add(0.9));
          const across = w.abs().div(width.mul(rough.g.sub(0.5).mul(2.2).add(1).max(0.25)));
          const streaks = texture3D(noise, vec3(u.div(core).mul(0.05).sub(seconds.mul(5.3)), w.div(width).mul(0.55), seconds.mul(0.6)), 0).r;
          const sheath = exp(across.mul(across).negate()).mul(uu.oneMinus().saturate().pow(2)).mul(smoothstep(core.mul(-1.2), core, u)).mul(streaks.mul(streaks).mul(2.4).add(0.12)).toVar();
          const hot = mix(mix(vec3(0.72, 0.84, 1), vec3(1, 0.72, 0.3), smoothstep(0.05, 0.3, uu)), vec3(1, 0.3, 0.06), smoothstep(0.3, 0.8, uu));
          light.addAssign(vec3(0.82, 0.9, 1).mul(centre).add(vec3(0.6, 0.72, 1).mul(halo.mul(0.014).add(first.select(float(1).div(r.mul(r).div(90).add(1).pow(1.3)).mul(reach).mul(0.0035), float(0)))))
            .add(hot.mul(sheath.mul(first.select(float(0.3), float(0.4))))).mul(body.y));
        });
      });

      const axis = vec3(...UP);
      const from = eye.sub(coreStart).toVar();
      const b = dot(ray, axis).toVar();
      const spot = dot(axis, from).sub(b.mul(dot(ray, from))).div(float(1).sub(b.mul(b)).max(1e-5)).clamp(0, coreLong).toVar();
      const near = coreStart.add(axis.mul(spot)).toVar();
      const depth = dot(near.sub(eye), ray).toVar();
      If(depth.greaterThan(0).and(depth.lessThan(sceneAway)), () => {
        const gap = length(eye.add(ray.mul(depth)).sub(near));
        const age = seconds.sub(passedNode(headAway.add(spot)).mod(100)).max(0).toVar();
        const wide = age.mul(2.5).add(1.8).toVar();
        const shown = max(wide, depth.mul(pixel).mul(0.9)).toVar();
        const thread = gap.div(shown);
        const heat = mix(mix(vec3(1, 0.93, 0.85), vec3(1, 0.62, 0.18), smoothstep(0.04, 0.28, age)), vec3(1, 0.14, 0.02), smoothstep(0.28, 0.75, age));
        const flick = texture3D(noise, vec3(headAway.add(spot).div(120), 0.5, 0.25), 0).r.mul(1.4).add(0.3);
        light.addAssign(heat.mul(exp(thread.mul(thread).negate())).mul(exp(age.mul(-3.4))).mul(wide.div(shown).sqrt()).mul(flick).mul(power.mul(0.09)));
      });
    });
    return light;
  };

  return { update, shine, pixel, power };
}

export function passedNode(distance) {
  const far = distance.max(0).toVar();
  const left = far.lessThan(FAST_FROM).select(log(far.div(REACH).add(1)).mul(BRAKING), far.sub(FAST_FROM).div(TOP_SPEED).add(FAST_FOR));
  return float(HIT_AT).sub(left);
}
