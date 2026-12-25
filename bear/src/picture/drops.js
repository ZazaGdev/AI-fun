// Places are in picture heights from the top left, so that a drop stays round on any screen.
import { Vector4 } from 'three/webgpu';
import { Fn, Loop, float, length, max, mix, mx_noise_float, screenSize, screenUV, smoothstep, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { randomFrom } from '../place/noise.js';

export const MOST_DROPS = 28;
const LASTS = 3;

export function createEyeDrops() {
  const drops = uniformArray(Array.from({ length: MOST_DROPS }, () => new Vector4()), 'vec4');
  const trails = uniformArray(Array.from({ length: MOST_DROPS }, () => new Vector4()), 'vec4');
  let list = [];

  function spawn({ time, count, seed }, aspect) {
    const random = randomFrom(Math.round(seed * 97) + 11);
    for (let i = 0; i < count; i++) {
      const run = i < 3;
      // Mostly towards the edges, because a drop on the middle of the eye hides the next fish.
      const side = random() < 0.5 ? -1 : 1;
      const x = aspect / 2 + side * (0.12 + random() ** 0.7 * (aspect / 2 - 0.14));
      list.push({
        from: time + random() * 0.07,
        x,
        y: 0.04 + random() * (run ? 0.3 : 0.82),
        r: run ? 0.017 + random() * 0.009 : 0.006 + random() ** 2.4 * 0.03,
        fall: run ? 0.11 + random() * 0.12 : random() ** 3 * 0.035,
        life: 1.6 + random() * (LASTS - 1.6),
        run,
        sway: random() * 6,
      });
    }
    list = list.slice(-MOST_DROPS);
  }

  return {
    spawn,
    clear() {
      list = [];
    },
    update(time) {
      list = list.filter((d) => time - d.from < d.life && time - d.from > -0.2);
      for (let i = 0; i < MOST_DROPS; i++) {
        const d = list[i];
        if (!d || time < d.from) {
          drops.array[i].set(0, -9, 0.001, 0);
          continue;
        }
        const age = time - d.from;
        const dry = age / d.life;
        const slid = d.fall * (age + (d.run ? 0.5 * age * age : 0));
        const shrink = 1 - 0.55 * dry * dry;
        drops.array[i].set(d.x + 0.004 * Math.sin(age * 5 + d.sway), d.y + slid, d.r * shrink, Math.min(1, age / 0.03) * Math.min(1, (1 - dry) * 3));
        trails.array[i].set(d.run ? Math.min(9, slid / d.r) : 0.4, d.run ? 1 : 0.3, 0, 0);
      }
      return list.length > 0;
    },

    through(sample) {
      return Fn(() => {
        const aspect = screenSize.x.div(screenSize.y);
        const at = vec2(screenUV.x.mul(aspect), screenUV.y);
        const ragged = mx_noise_float(at.mul(55)).mul(0.16);
        const bend = vec2(0, 0).toVar();
        const cover = float(0).toVar();
        const dark = float(0).toVar();
        const spark = float(0).toVar();
        Loop(MOST_DROPS, ({ i }) => {
          const d = drops.element(i);
          const trail = trails.element(i);
          const off = at.sub(d.xy).toVar();
          // Stretched upwards, because a running drop leaves water behind it.
          const tail = off.y.min(0).abs();
          const along = vec2(off.x.mul(float(1).add(tail.div(d.z).mul(0.22))), off.y.div(off.y.lessThan(0).select(trail.x.add(1), float(1.08))));
          const r = length(along).div(d.z).add(ragged);
          const inside = smoothstep(1.0, 0.82, r).mul(d.w).mul(off.y.lessThan(d.z.negate()).select(trail.y.mul(0.55), float(1)));
          // Pulled from the far side, because a drop is a lens and shows what is behind it turned over.
          bend.addAssign(off.mul(inside).mul(float(-1.5).add(r.mul(r).mul(0.6))));
          cover.assign(max(cover, inside));
          dark.addAssign(smoothstep(0.62, 0.92, r).mul(inside).mul(smoothstep(-0.6, 0.8, off.y.div(d.z).add(0.25))));
          spark.addAssign(smoothstep(0.34, 0.08, length(off.sub(vec2(d.z.mul(-0.3), d.z.mul(-0.38)))).div(d.z)).mul(inside));
          spark.addAssign(smoothstep(0.55, 0.75, r).mul(smoothstep(0.95, 0.75, r)).mul(smoothstep(0.35, 0.85, off.y.div(d.z))).mul(inside).mul(0.4));
        });
        const uv = screenUV.add(vec2(bend.x.div(aspect), bend.y));
        const bent = sample(uv).rgb;
        const clear = sample(screenUV).rgb;
        const lit = mix(clear, bent.mul(1.08).add(0.015), cover.min(1)).mul(float(1).sub(dark.min(1).mul(0.5)));
        return vec4(lit.add(vec3(spark.min(1).mul(0.75))), 1);
      })();
    },
  };
}
