// No flow of its own, because the time since the front arrived at a place says all of its dust.
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three/webgpu';
import { If, Loop, abs, clamp, cross, exp, float, length, max, min, mix, pow, screenUV, smoothstep, texture, texture3D, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { SKIRT, skirtRing, skirtTable } from '../blast/wave.js';
import { HIT_AT, fireAt, fireColorAt } from '../event/script.js';
import { CROSS, HIT, LANES, MAIN, ROAD_END, SHORE_ROAD, STREET_HALF, TOWN } from '../ground/height.js';
import { awayAt, rayOf } from '../picture/half.js';
import { GRID } from './street-map.js';

const SLICES = 4;
const LONGEST = 34;
const THICK = 0.15;
const ROAD_DUST = [0.43, 0.37, 0.3];
// Paler than the road's, because otherwise the sheet reads as brown stains on the pale sand.
const SAND_DUST = [0.74, 0.65, 0.52];
// More than the sky alone gives, because the dust in a shaded lane would otherwise turn black.
const SKYLIT = [0.8, 0.77, 0.82];

function kerbAway(xz) {
  const edge = (v, at, half) => abs(abs(v.sub(at)).sub(half));
  const lines = (v, list) => list.reduce((least, at) => min(least, edge(v, at, STREET_HALF)), float(9));
  const town = xz.x.greaterThan(SHORE_ROAD.to).and(xz.x.lessThan(TOWN.x1));
  const main = xz.x.greaterThan(SHORE_ROAD.to).and(xz.x.lessThan(ROAD_END)).select(edge(xz.y, MAIN.z, MAIN.half), float(9));
  const streets = town.select(min(lines(xz.x, CROSS), lines(xz.y, LANES)), float(9));
  return min(min(main, streets), edge(xz.x, (SHORE_ROAD.from + SHORE_ROAD.to) / 2, (SHORE_ROAD.to - SHORE_ROAD.from) / 2));
}

export function createSkirt({ billows, sunLight, shade, landAt }) {
  const since = uniform(0);
  const inner = uniform(0);
  const outer = uniform(0);
  const fire = uniform(vec3());
  const data = Uint16Array.from(skirtTable(), (v) => DataUtils.toHalfFloat(v));
  const table = new DataTexture(data, data.length / 4, 1, RGBAFormat, HalfFloatType);
  Object.assign(table, { magFilter: LinearFilter, minFilter: LinearFilter, generateMipmaps: false, needsUpdate: true });
  const hit = vec2(HIT.x, HIT.z);
  const cameAt = (off) => texture(table, vec2(off.div(SKIRT.reach), 0.5), 0);
  // By the cube, so that it stands to the chest near the hit and to the knee where the houses still stand.
  const heightOf = (strength) => strength.mul(strength).mul(strength).mul(2).add(0.25);

  // Not marched in steps, which were too long for so low a layer and drew it as hard stains: a few slices laid along the ray just
  // before what it hits.
  function sheet({ seen, depth, ray, jitter, phase, mu }) {
    const eye = seen.eye;
    const wall = awayAt(seen, depth, screenUV, ray).toVar();
    const out = vec4(0).toVar();
    const at = float(0).toVar();
    const hitAt = (uv) => eye.add(rayOf(seen, uv).mul(awayAt(seen, depth, uv, rayOf(seen, uv))));
    If(outer.greaterThan(0).and(wall.lessThan(1e6)), () => {
      const end = eye.add(ray.mul(wall)).toVar();
      const far = length(end.xz.sub(hit)).toVar();
      If(far.greaterThan(inner.sub(LONGEST)).and(far.lessThan(outer.add(LONGEST))), () => {
        const here = landAt(end.xz).toVar();
        const high = end.y.sub(here.r).toVar();
        // Told from the wall by its own slope, because the map's heights of the houses are too rough for that alone, and only near a
        // house's top, or every leaf and ledge would take a layer of its own.
        const roof = float(0).toVar();
        If(here.b.greaterThan(1).and(high.greaterThan(max(here.b.sub(2), 2))), () => {
          const across = hitAt(screenUV.add(vec2(1, 0).div(seen.size))).sub(end).toVar();
          const down = hitAt(screenUV.add(vec2(0, 1).div(seen.size))).sub(end).toVar();
          const facing = cross(across, down).toVar();
          roof.assign(abs(facing.y).div(max(length(facing), 1e-6)).greaterThan(0.6).select(float(1), float(0)));
        });
        const lift = high.mul(roof).toVar();
        const tall = heightOf(cameAt(far).g).mul(mix(float(2), float(1), roof)).toVar();
        // How fast the ray leaves the ground on the way back to the eye, which on a slope is not how fast it climbs.
        const back = eye.add(ray.mul(wall.sub(4))).toVar();
        const leaves = mix(back.y.sub(landAt(back.xz).r).sub(high).div(4), max(ray.y.negate(), 0), roof).toVar();
        // Capped on roofs, because otherwise a flat look along one runs through far more dust than a roof is wide.
        const most = mix(float(LONGEST), float(5), roof);
        const long = clamp(tall.sub(max(high.sub(lift), 0)).div(max(leaves, tall.div(LONGEST))), 0, min(most, wall)).toVar();
        If(long.greaterThan(0.01), () => {
          const clear = float(1).toVar();
          const sum = vec3(0).toVar();
          const deep = float(0).toVar();
          Loop(SLICES, ({ i }) => {
            const t = wall.sub(long.mul(float(SLICES - 1).sub(float(i)).add(jitter).div(SLICES))).toVar();
            const p = eye.add(ray.mul(t)).toVar();
            const off = length(p.xz.sub(hit)).toVar();
            const land = landAt(p.xz).toVar();
            const y = p.y.sub(land.r).sub(lift).toVar();
            const came = cameAt(off).toVar();
            // The two large sizes, ragged also in time, or the edge of the fresh dust would be a clean circle.
            const broad = texture3D(billows, vec3(p.x, 37, p.z).div(263), 0).w.toVar();
            const after = since.sub(came.r).sub(broad.sub(0.5).mul(0.16)).toVar();
            If(after.greaterThan(0).and(y.greaterThan(-0.6)).and(off.lessThan(SKIRT.reach)), () => {
              const outward = p.xz.sub(hit).div(max(off, 1)).toVar();
              const drift = exp(after.div(-0.45)).oneMinus().mul(came.g).mul(16).toVar();
              const q = p.xz.sub(outward.mul(drift)).toVar();
              const n = texture3D(billows, vec3(q.x, y.mul(3).sub(after.mul(5)), q.y).div(52), 0).toVar();
              const soft = n.w;
              // Read round a circle, because noise along the angle itself would leave a seam where the angle turns round.
              const streak = texture3D(billows, vec3(outward.x.mul(4), off.sub(drift).sub(since.mul(8)).div(170), outward.y.mul(4)), 0).w.toVar();
              const kerb = smoothstep(2.2, 0.3, kerbAway(p.xz));
              // The map of roofs, read between its cells, is above nothing just outside a wall.
              const foot = smoothstep(0.05, 1.5, land.b);
              const edge = max(kerb, foot).mul(roof.oneMinus()).toVar();
              // The round lobes of the noise, so that single puffs stand out of the sheet. Only near the eye and among the houses,
              // because seen from far off or over the open shore their cells show as a grid of balls.
              const lobed = smoothstep(150, 70, t).mul(smoothstep(SHORE_ROAD.from - 20, SHORE_ROAD.to, p.x)).toVar();
              // Torn by finer noise and drawn out along the way of the blast, because the cells alone are smooth ovals close by.
              const fine = vec4(0.68, 0.68, 0.68, 0.5).toVar();
              const wisp = float(0.5).toVar();
              If(lobed.greaterThan(0), () => {
                fine.assign(texture3D(billows, vec3(q.x.add(soft.mul(9)), y.mul(2.2).sub(after.mul(7)), q.y.add(streak.mul(9))).div(13), 0));
                wisp.assign(texture3D(billows, vec3(outward.x.mul(14), off.sub(drift).sub(since.mul(14)).div(70), outward.y.mul(14)).add(y.mul(0.06)), 0).w);
              });
              const torn = fine.y.sub(0.68).mul(0.55).add(fine.w.sub(0.5).mul(0.5)).add(wisp.sub(0.5).mul(0.9)).toVar();
              const puff = smoothstep(0.7, 1.02, n.y.add(torn)).mul(lobed).toVar();
              // Up and down over metres and tens of metres, because otherwise the top along a street is as level as water.
              const swell = soft.sub(0.5).mul(3).add(broad.sub(0.5).mul(2)).add(0.75).clamp(0.3, 1.8);
              const top = heightOf(came.g).mul(swell.add(puff.mul(1.2)).add(edge.mul(0.4))).mul(mix(float(1), float(0.6), roof))
                .mul(exp(after.div(-0.08)).oneMinus()).max(0.05).toVar();
              // Thinner between the puffs where they show, because otherwise they drown in the sheet close by and nothing is seen to pass.
              const amount = broad.sub(0.5).mul(1.6).add(soft.sub(0.5).mul(1.6)).add(streak.sub(0.5).mul(3.2)).add(n.z.sub(0.68).mul(lobed.mul(0.8))).add(0.8)
                .clamp(0.2, 2.2).mul(lobed.mul(-0.3).add(1)).add(puff.mul(1.7)).mul(mix(float(1), smoothstep(-0.3, 0.32, torn).mul(1.5).add(0.2), lobed));
              // Thickest just behind the front, because otherwise no line is seen to run outward.
              const fresh = exp(after.div(-0.2)).mul(1.6).add(0.7);
              const fades = smoothstep(SKIRT.hangs, SKIRT.lasts, after).oneMinus();
              const inside = min(min(p.x.sub(GRID.x0), float(GRID.x0 + GRID.cells * GRID.cell).sub(p.x)), min(p.z.sub(GRID.z0), float(GRID.z0 + GRID.cells * GRID.cell).sub(p.z)));
              const sigma = smoothstep(top, top.mul(0.2), y).mul(amount).mul(edge.mul(0.5).add(1)).mul(fresh).mul(came.g).mul(fades).mul(smoothstep(0, 0.07, after))
                .mul(smoothstep(0.02, 0.5, land.r)).mul(smoothstep(0, 24, inside)).mul(THICK);
              // Thin near the eye, because in a street it is low enough to look along the whole skirt.
              // More close by, where a look through so low a layer is short and it would hardly be seen to rush past.
              const near = smoothstep(0.5, 8, t).mul(mix(float(1.8), float(1), smoothstep(10, 45, t)));
              const share = clear.mul(exp(sigma.mul(near).mul(long.div(SLICES)).negate()).oneMinus()).toVar();
              If(share.greaterThan(0.001), () => {
                const lit = smoothstep(-1.5, 1.5, p.y.sub(land.g)).mul(shade.sunAt(p).mul(0.65).add(0.35));
                const up = y.div(top).clamp(0, 1).toVar();
                const sunlit = sunLight.mul(phase.mul(0.45).add(0.12).add(pow(mu.max(0), 4).mul(0.3))).mul(lit).mul(mix(float(0.55), float(1.2), up));
                const sky = vec3(...SKYLIT).mul(mix(float(0.72), float(1.05), up));
                const albedo = mix(vec3(...ROAD_DUST), vec3(...SAND_DUST), smoothstep(SHORE_ROAD.from, SHORE_ROAD.from - 20, p.x));
                const light = albedo.mul(sunlit.add(sky).add(fire.div(max(off.div(120), 0.6)))).mul(n.y.sub(0.68).mul(lobed.mul(0.6)).add(torn.mul(lobed.mul(0.7))).add(soft.sub(0.5).mul(0.6)).add(1));
                sum.addAssign(light.mul(share));
                deep.addAssign(t.mul(share));
                clear.mulAssign(share.div(clear).oneMinus());
              });
            });
          });
          out.assign(vec4(sum, clear.oneMinus()));
          at.assign(deep.div(max(out.a, 1e-4)));
        });
      });
    });
    return { color: out, at };
  }

  function update(time) {
    since.value = Math.max(0, time - HIT_AT);
    [inner.value, outer.value] = skirtRing(time - HIT_AT);
    fire.value.set(...fireColorAt(time)).multiplyScalar(fireAt(time) * 0.008);
  }

  return { sheet, update };
}
