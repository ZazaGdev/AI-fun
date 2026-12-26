// Places are in picture heights from the top left, so that a drop stays round on any screen.
import { Vector4 } from 'three/webgpu';
import { Fn, Loop, atan, float, length, max, mix, screenSize, screenUV, sin, smoothstep, uniform, uniformArray, vec2, vec4 } from 'three/tsl';
import { randomFrom } from '../place/noise.js';

export const MOST_DROPS = 28;
const LASTS = 3;

// Gone before the lids begin to move, because the picture with the lids has no drops in it.
export const dropsLeft = ({ phase, phaseTime }) => (phase === 'sunset' ? Math.max(0, 1 - phaseTime) : 1);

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
    update(time, left = 1) {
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
        drops.array[i].set(d.x + 0.004 * Math.sin(age * 5 + d.sway), d.y + slid, d.r * shrink, left * Math.min(1, age / 0.03) * Math.min(1, (1 - dry) * 3));
        trails.array[i].set(d.run ? Math.min(9, slid / d.r) : 0.4, d.run ? 1 : 0.3, 0, 0);
      }
      return left > 0 && list.length > 0;
    },

    through(sample) {
      return Fn(() => {
        const aspect = screenSize.x.div(screenSize.y);
        const at = vec2(screenUV.x.mul(aspect), screenUV.y);
        const bend = vec2(0, 0).toVar();
        const cover = float(0).toVar();
        const dark = float(0).toVar();
        Loop(MOST_DROPS, ({ i }) => {
          const d = drops.element(i);
          const trail = trails.element(i);
          const off = at.sub(d.xy).toVar();
          // Stretched upwards, because a running drop leaves water behind it.
          const tail = off.y.min(0).abs();
          const along = vec2(off.x.mul(float(1).add(tail.div(d.z).mul(0.22))), off.y.div(off.y.lessThan(0).select(trail.x.add(1), float(1.12))));
          // Out of round by a different amount for each, so that no two have one outline.
          const own = d.z.mul(1700);
          const turn = atan(along.y, along.x);
          const uneven = sin(turn.mul(2).add(own)).mul(0.11).add(sin(turn.mul(3).add(own.mul(2.3))).mul(0.07)).add(1);
          const r = length(along).div(d.z.mul(uneven));
          const streak = mix(float(1), trail.y.mul(0.55), smoothstep(d.z.mul(0.7), d.z.mul(2.6), tail));
          // Soft all round, because water this near the eye is never sharp.
          const inside = smoothstep(1.12, 0.68, r).mul(d.w).mul(streak);
          // Pulled from the far side, because a drop is a lens and shows what is behind it turned over.
          bend.addAssign(off.mul(inside).mul(float(-2.3).add(r.mul(r).mul(0.9))));
          cover.assign(max(cover, inside));
          // A thin dark edge below, where the light is thrown out of the drop.
          dark.addAssign(smoothstep(0.66, 0.9, r).mul(smoothstep(1.1, 0.9, r)).mul(d.w).mul(streak).mul(smoothstep(-0.2, 0.8, off.y.div(d.z))));
          dark.addAssign(smoothstep(0.55, 0.95, r).mul(inside).mul(0.1));
        });
        const uv = screenUV.add(vec2(bend.x.div(aspect), bend.y));
        const bent = sample(uv).rgb;
        const clear = sample(screenUV).rgb;
        const lit = mix(clear, bent.mul(1.1).add(0.012), cover.min(1)).mul(float(1).sub(dark.min(1).mul(0.55)));
        return vec4(lit, 1);
      })();
    },
  };
}
