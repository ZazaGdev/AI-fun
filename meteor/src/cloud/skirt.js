// No flow of its own, because the time since the front arrived at a place says all of its dust.
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three/webgpu';
import { If, exp, float, length, max, mix, smoothstep, texture, texture3D, uniform, vec2, vec3 } from 'three/tsl';
import { SKIRT, skirtRing, skirtTable } from '../blast/wave.js';
import { HIT_AT, fireAt, fireColorAt } from '../event/script.js';
import { HIT } from '../ground/height.js';

const CEILING = 32;
const THICK = 0.55;
const ROAD_DUST = [0.43, 0.37, 0.3];
// More than the sky alone gives, because the dust in a shaded lane would otherwise turn black.
const SKYLIT = [0.8, 0.77, 0.82];

export function createSkirt({ billows, sunLight, shade }) {
  const since = uniform(0);
  const inner = uniform(0);
  const outer = uniform(0);
  const fire = uniform(vec3());
  const data = Uint16Array.from(skirtTable(), (v) => DataUtils.toHalfFloat(v));
  const table = new DataTexture(data, data.length / 4, 1, RGBAFormat, HalfFloatType);
  Object.assign(table, { magFilter: LinearFilter, minFilter: LinearFilter, generateMipmaps: false, needsUpdate: true });
  const hit = vec2(HIT.x, HIT.z);

  const at = (p) => p.y.lessThan(CEILING).and(length(p.xz.sub(hit)).sub(inner.add(outer).mul(0.5)).abs().lessThan(outer.sub(inner).mul(0.5).add(4)))
    .and(outer.greaterThan(0));

  function puff(p, land, phase) {
    const sigma = float(0).toVar();
    const light = vec3(0).toVar();
    const off = length(p.xz.sub(hit)).toVar();
    // Above the roof where there is one, so that roofs raise their own dust.
    const h = p.y.sub(land.r).sub(land.b).toVar();
    If(h.greaterThan(-0.4).and(h.lessThan(5)).and(off.lessThan(SKIRT.reach)), () => {
      const came = texture(table, vec2(off.div(SKIRT.reach), 0.5), 0).toVar();
      const outward = p.xz.sub(hit).div(max(off, 1)).toVar();
      const rough = texture3D(billows, vec3(p.x, 0.37, p.z).div(47), 0).w.toVar();
      // Ragged by some metres, or the edge of the fresh dust would be a clean circle.
      const after = since.sub(came.r).sub(rough.sub(0.5).mul(0.14)).toVar();
      If(after.greaterThan(0), () => {
        const rise = exp(after.div(-0.14)).oneMinus().toVar();
        const drift = outward.mul(exp(after.div(-0.6)).oneMinus().mul(came.g).mul(5)).toVar();
        const q = p.xz.sub(drift).toVar();
        const lumps = texture3D(billows, vec3(q.x, h.mul(3).sub(rise.mul(3)).sub(after.mul(2)), q.y).div(34), 0).w.toVar();
        const patch = texture3D(billows, vec3(q.x, after.mul(1.5), q.y).div(73).add(vec3(0.31, 0.6, 0.13)), 0).w.toVar();
        const top = came.g.mul(1.5).add(0.5).mul(rise).mul(lumps.sub(0.5).mul(4.5).add(patch.sub(0.5).mul(2)).add(0.8).clamp(0.15, 1.6)).toVar();
        const torn = smoothstep(0.54, 0.68, lumps.add(patch.sub(0.5).mul(0.6)));
        const dry = smoothstep(0.02, 0.5, land.r);
        const fades = smoothstep(SKIRT.hangs, SKIRT.lasts, after).oneMinus();
        sigma.assign(smoothstep(top, top.mul(0.3), h).mul(torn).mul(came.g).mul(smoothstep(0, 0.06, after)).mul(fades).mul(dry).mul(THICK));
        const lit = smoothstep(-1.5, 1.5, p.y.sub(land.g)).mul(shade.sunAt(p).mul(0.65).add(0.35));
        const tall = h.div(max(top, 0.3)).clamp(0, 1).toVar();
        const sunlit = sunLight.mul(phase.mul(0.45).add(0.12)).mul(lit).mul(mix(float(0.35), float(1.15), tall));
        const sky = vec3(...SKYLIT).mul(mix(float(0.6), float(1), tall));
        light.assign(vec3(...ROAD_DUST).mul(sunlit.add(sky).add(fire.div(max(off.div(120), 0.6)))).mul(lumps.mul(0.9).add(0.55)));
      });
    });
    return { sigma, light };
  }

  function update(time) {
    since.value = Math.max(0, time - HIT_AT);
    [inner.value, outer.value] = skirtRing(time - HIT_AT);
    fire.value.set(...fireColorAt(time)).multiplyScalar(fireAt(time) * 0.008);
  }

  return { at, puff, update, outer };
}
