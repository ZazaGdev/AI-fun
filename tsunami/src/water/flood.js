import { If, dot, float, max, mix, normalize, smoothstep, sqrt, vec2, vec3, vec4 } from 'three/tsl';

const BODY = vec3(0.034, 0.0285, 0.0215);
const SILTY = vec3(0.066, 0.0535, 0.0385);
const FOAM = vec3(0.34, 0.302, 0.25);
const FOAM_FRESH = vec3(0.4, 0.345, 0.275);
const AIRY = vec3(0.108, 0.086, 0.059);

/**
 * Brown water in and before the town. It is drawn as what it is, water: mud darkens and colours what comes from below, and the
 * surface over it mirrors the sky like any other. Must run inside an Fn.
 */
export function floodLook({ shape, chop, foam, sea, at, wall, skin, flow, fields, speed, away, part, rolling, base, jump, tumbles, touching }) {
  const along = smoothstep(0.3, 0.7, flow.z.mul(flow.z).div(flow.z.mul(flow.z).add(flow.w.mul(flow.w)).add(0.02))).toVar();
  // By the drawn slope and not by the front alone, because a pattern seen from above that lies on anything steep is pulled into hairs.
  const standing = smoothstep(mix(0.88, 0.97, rolling), mix(0.66, 0.86, rolling), base.y).toVar();
  const facing = mix(base.xz, jump.zw, rolling);
  const turn = smoothstep(0.3, 0.7, facing.x.mul(facing.x).div(dot(facing, facing).max(1e-4))).toVar();
  // Two patterns laid over each other are weaker than either, so without this all bumps and foam would pulse with the change of phase.
  const evened = sqrt(at.share.mul(at.share).add(at.share.oneMinus().mul(at.share.oneMinus()))).reciprocal().toVar();

  const lying = (source, tile, stretch = 1) => {
    if (stretch === 1) return shape.flowing(source, at, tile);
    const sum = vec4(0).toVar();
    const less = mix(1 / stretch, 1, rolling);
    const pulled = (x, z) => shape.flowing(source, shape.squeezed(at, vec2(x, z)), tile);
    If(along.greaterThan(0.01), () => { sum.addAssign(pulled(less, 1).mul(along)); });
    If(along.lessThan(0.99), () => { sum.addAssign(pulled(1, less).mul(along.oneMinus())); });
    return sum;
  };
  const upright = (source, tile, stretch = 1) => shape.upWall(source, { ...shape.lengthened(skin, mix(1 / stretch, 1, rolling)), turn }, tile);
  const both = (source, tile, stretch) => {
    const sum = vec4(0).toVar();
    If(standing.lessThan(0.99), () => { sum.addAssign(lying(source, tile, stretch).mul(standing.oneMinus())); });
    If(standing.greaterThan(0.01), () => { sum.addAssign(upright(source, tile, stretch).mul(standing)); });
    return sum;
  };

  // Waves of water and not ridges, because ridges on brown water are read as clods of earth.
  const lively = smoothstep(0.2, 7, speed).mul(0.75).add(fields.z.mul(0.35)).add(0.12).mul(smoothstep(0, 0.7, flow.y)).toVar();
  const slope = vec2(0).toVar();
  const lifted = vec3(0).toVar();
  const waves = (source, tile, height) => {
    If(standing.lessThan(0.99), () => { slope.addAssign(shape.flowing(source, at, tile).yz.mul(evened).mul(standing.oneMinus()).mul(at.trust.mul(0.6).add(0.4)).mul(height)); });
    If(standing.greaterThan(0.01), () => {
      const s = upright(source, tile).yz.mul(standing).mul(height).toVar();
      lifted.addAssign(vec3(s.x.mul(turn.oneMinus()), s.y, s.x.mul(turn)));
    });
  };
  waves(sea.textures[0], 21, 2.2);
  waves(sea.textures[1], 4.1, 3);
  If(away.lessThan(40), () => { waves(sea.textures[1], 1.27, smoothstep(40, 12, away).mul(1.6)); });
  slope.mulAssign(lively);
  lifted.mulAssign(1.7);

  const noise = both(chop, 17).toVar();
  const spots = noise.a.mul(0.5).add(noise.r.mul(0.35)).toVar();
  const heaped = float(0).toVar();
  If(rolling.greaterThan(0.01), () => { heaped.assign(shape.heapsOf(wall, () => float(0))); });

  const streaks = both(foam, 9, 2.6).toVar();
  const fine = vec4(0.45, 0.4, 0, 0).toVar();
  If(away.lessThan(45), () => { fine.assign(mix(fine, both(foam, 2.3, 1.6), smoothstep(45, 12, away))); });
  const clumps = vec4(0).toVar();
  If(rolling.greaterThan(0.01), () => { clumps.assign(both(foam, 27)); });

  const high = part.add(heaped.mul(0.4)).add(noise.r.mul(0.08));
  const flat = smoothstep(0.9, 0.98, base.y).mul(smoothstep(0.75, 0.95, part));
  const crest = smoothstep(0.6, 0.92, high).mul(flat.mul(-0.4).add(1));
  const foot = smoothstep(0.24, 0.06, part.add(heaped.mul(0.2)).add(noise.r.mul(0.08)));
  const front = max(max(crest.mul(0.82), foot.mul(0.7)), smoothstep(-0.27, 0.48, spots).mul(0.62));
  // Also where it breaks at this moment, because foam that is only made there appears far up the slope, behind a dark smooth foot.
  const lain = smoothstep(0.12, 0.85, max(fields.x, tumbles.mul(spots.mul(0.5).add(0.62))).mul(spots.mul(0.5).add(0.9)));
  const amount = max(mix(lain.mul(0.86), front, rolling), touching.mul(spots.mul(0.3).add(0.5))).saturate().toVar();
  const web = mix(spots.mul(0.25).add(0.44), streaks.x.mul(0.62).add(fine.x.mul(0.38)).sub(0.42).mul(evened).mul(1.25).add(0.44), max(at.trust, standing)).toVar();
  // Blurred there, because on water piled up at a house the bare net of the foam is read as veins.
  const piled = standing.mul(rolling.oneMinus()).toVar();
  const ragged = web.mul(0.5).add(fine.y.sub(0.4).mul(0.5)).add(noise.r.mul(0.3)).add(0.23);
  const pattern = mix(mix(web, ragged, piled), clumps.y.mul(0.32).add(web.mul(0.72)), rolling).toVar();
  const line = amount.oneMinus().mul(0.86).add(0.05);
  const soft = piled.mul(spots.mul(0.3).add(0.2).saturate());
  const cover = smoothstep(line.sub(soft.mul(0.5).add(0.05)), line.add(soft).add(0.17), pattern).mul(smoothstep(0.02, 0.14, amount)).toVar();

  const bubbles = streaks.zw.mul(0.03 / 9).add(fine.zw.mul(0.014 / 2.3)).add(clumps.zw.mul(0.1 / 27)).mul(cover).mul(smoothstep(45, 5, away)).mul(max(at.trust, standing));
  const tilted = normalize(base.sub(lifted).sub(vec3(slope.x, 0, slope.y).mul(max(0.25, base.y.abs())).mul(cover.mul(-0.5).add(1))).sub(vec3(bubbles.x, 0, bubbles.y)));

  const hollow = mix(0.62, 1.04, smoothstep(0.2, 0.8, pattern.mul(0.7).add(fine.y.mul(0.35))));
  const froth = mix(FOAM, FOAM_FRESH, rolling).mul(hollow);
  const body = mix(BODY, SILTY, spots.mul(0.6).add(0.4).saturate()).toVar();
  body.assign(mix(body, AIRY.mul(heaped.mul(0.4).add(spots.mul(0.4)).add(0.85)), rolling.mul(0.7)));
  const rough = mix(0.14, 0.3, lively.saturate()).add(smoothstep(20, 500, away).mul(0.16));
  const under = smoothstep(0.5, 0.2, part.add(heaped.mul(0.4)));
  const shade = mix(1, smoothstep(-0.7, 0.3, heaped).mul(0.25).add(0.75).mul(under.mul(-0.2).add(1)), rolling);
  return { tilted, cover, froth, body, plain: body, rough, shade, silty: float(0.6) };
}
