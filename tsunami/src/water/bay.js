import { abs, float, max, min, mix, normalize, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { CHOP_TILE, brokenAt } from './shape.js';

const CLEAR_BODY = vec3(0.021, 0.064, 0.061);
const FLOOD_BODY = vec3(0.122, 0.096, 0.067);
const FOAM_CLEAN = vec3(0.52, 0.55, 0.555);
const FOAM_DIRTY = vec3(0.41, 0.35, 0.268);

/** The sea, the wave and the first metres of beach, where clear water turns brown. Must run inside an Fn. */
export function bayLook({ shape, chop, foam, sea, here, height, at, wall, flow, fields, speed, away, part, rough, calm, breaking, wild, mud, land, base, touching }) {
  const climb = vec2(0.31, 0.83).mul(height).mul(land).toVar();
  const slope = vec2(0).toVar();
  sea.textures.forEach((tile, k) => { slope.addAssign(shape.sampled(tile, here, sea.sizes[k]).yz.mul(calm).mul(k ? 1 : 0.6)); });
  const ripple = shape.sampled(sea.textures[1], here, 4.9, null, vec2(0.37 * 4.9)).yz.mul(calm.mul(0.4).add(0.12).add(land.mul(0.13)).add(rough.mul(0.9))).mul(smoothstep(70, 8, away));
  slope.assign(slope.add(ripple).mul(mix(1, smoothstep(0, 0.45, flow.y).mul(0.9).add(0.1), land)));
  const resting = land.mul(max(smoothstep(1.9, 0.4, speed), smoothstep(1.3, 0.5, flow.y).mul(float(1).sub(fields.w)))).toVar();
  const chopSlope = (tile, tall, shift) => shape.along(chop, at, tile, null, shift).yz.mul(tall / tile).mul(at.trust);
  slope.addAssign(chopSlope(CHOP_TILE, 1, vec2(0)).mul(wild).mul(0.5));
  slope.addAssign(chopSlope(5.2, 0.34, climb).mul(wild.mul(0.85)));
  slope.addAssign(chopSlope(1.7, 0.075, climb).mul(wild.mul(0.5).add(0.05)).mul(smoothstep(60, 6, away)));

  const lace = shape.along(foam, at, 7.5, null, climb).toVar();
  const laceFine = shape.along(foam, at, 2.1, null, climb).toVar();
  const clumps = shape.along(chop, at, 31, null, climb).a.toVar();
  const broken = max(brokenAt(here.q), land).toVar();
  const tufts = shape.along(chop, at, 8.3, null, climb).r.toVar();
  const lip = smoothstep(0.62, 0.95, part.add(clumps.mul(0.12)));
  const frontFoam = breaking.mul(mix(lip.mul(0.85), mix(0.42, 1, smoothstep(0.2, 0.85, part.add(clumps.mul(0.25)))), broken).max(smoothstep(0.24, 0.03, part.add(tufts.mul(0.12))).mul(mix(smoothstep(0.01, 0.07, part), 1, land)).mul(tufts.mul(0.35).add(0.5))));
  const spotted = clumps.mul(0.2).add(tufts.mul(0.17)).toVar();
  const foamy = max(fields.x.mul(0.66), frontFoam).min(0.9).toVar();
  const whole = max(mix(foamy.add(spotted.mul(foamy)), min(foamy, 0.5).add(spotted.mul(1.35).mul(foamy.mul(1.3).min(1))), land), touching.mul(0.56).add(touching.mul(spotted))).saturate().toVar();
  const holes = float(1).sub(land).mul(smoothstep(12, 60, away)).mul(breaking).toVar();
  const heaps = clumps.mul(0.45).add(tufts.mul(0.55)).add(shape.along(chop, at, 3.1, null, climb).a.mul(0.35)).toVar();
  const seam = smoothstep(0.09, 0, abs(clumps.add(tufts.mul(0.35)))).mul(resting).mul(smoothstep(0.1, 0.3, flow.y));
  const amount = whole.mul(mix(1, smoothstep(-0.55, 0.35, heaps), holes.mul(0.8))).max(seam.mul(0.42)).toVar();
  const close = smoothstep(45, 4, away).mul(0.42).toVar();
  const pattern = mix(spotted.add(0.5), mix(lace.x, laceFine.x, close), at.trust.mul(0.8).add(0.2)).toVar();
  const line = float(1).sub(amount).mul(0.86).add(0.05);
  const cover = smoothstep(line.sub(0.04), line.add(0.14), pattern).mul(smoothstep(0.015, 0.12, amount)).toVar();
  const grain = shape.along(foam, at, 0.62, null, climb).y.toVar();
  slope.addAssign(lace.zw.mul(0.03 / 7.5).add(laceFine.zw.mul(0.016 / 2.1)).mul(cover).mul(at.trust).mul(smoothstep(45, 5, away)).mul(2));

  // Silt scatters the light below the surface, so muddy chop looks soft and dull where clear water would glitter.
  const silty = mud.mul(smoothstep(0.1, 0.45, rough.add(land.mul(0.12)))).toVar();
  slope.mulAssign(silty.mul(-0.22).add(1));
  // Light scatters inside foam and fills its hollows, so foam takes much less of the bumps than bare water.
  const tilted = normalize(base.add(vec3(0, cover.mul(0.5), 0)).sub(vec3(slope.x, 0, slope.y).mul(max(0.25, base.y.abs())).mul(float(1).sub(cover.mul(0.55)))));
  const shine = mix(float(0.045), 0.3, rough.mul(1.9).add(mud.mul(0.1)).saturate()).add(smoothstep(20, 900, away).mul(0.17)).add(silty.mul(0.24));
  const speckle = mix(0.5, grain, smoothstep(60, 8, away));
  const hollow = mix(0.66, 1.05, smoothstep(0.15, 0.85, pattern.mul(0.55).add(laceFine.y.mul(0.2)).add(speckle.mul(0.35)))).mul(mix(1, smoothstep(-0.8, 0.6, heaps).mul(0.62).add(0.38), holes));
  const froth = mix(FOAM_CLEAN, FOAM_DIRTY, mud.mul(0.85)).mul(hollow);
  const body = mix(CLEAR_BODY, FLOOD_BODY.mul(mix(mix(0.6, 0.5, resting), 1.2, clumps.mul(0.42).add(tufts.mul(0.2)).add(0.5).saturate())), mud);
  return { tilted, cover, froth, body, plain: mix(CLEAR_BODY, FLOOD_BODY, mud), rough: shine, shade: float(1), silty };
}
