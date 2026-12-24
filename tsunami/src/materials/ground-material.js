import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraPosition, cos, float, fract, max, min, mix, normalize, positionWorld, sin, smoothstep, step, texture, transformNormalToView, varying, normalLocal, vec2, vec3 } from 'three/tsl';
import { CITY_END, CROSS_STREETS, GRID, SHORE_ROAD, STREET_HALF, STREET_STEP, WALL_X } from '../ground/height.js';
import { ASPHALT, DAMP, MUD, MUD_COLOR, PAVING, ROCKS, SAND, blend, broken, soak } from './library.js';

const between = (v, from, to) => step(from, v).mul(step(v, to));

export const gridUv = (xz) => xz.sub(vec2(GRID.x0, GRID.z0)).div(vec2(GRID.nx * GRID.dx, GRID.nz * GRID.dx));

export function createGroundMaterial(library, dress, chop) {
  const material = new MeshStandardNodeMaterial();
  const parts = () => {
    const p = positionWorld;
    const uv = p.xz;
    const wide = texture(chop, uv.div(83)).r.mul(0.5).add(0.5).saturate().toVar();
    const patchy = smoothstep(0.3, 0.7, texture(chop, uv.div(31).add(0.3)).a.mul(0.5).add(0.5)).toVar();
    const fine = texture(chop, uv.div(5.3)).r.toVar();
    const kind = varying(attribute('kind', 'vec3'));

    const inGrid = between(uv.x, GRID.x0, GRID.x0 + GRID.nx * GRID.dx).mul(between(uv.y, GRID.z0, GRID.z0 + GRID.nz * GRID.dx));
    const marks = texture(dress.marks, gridUv(uv), 0).toVar();
    const wetNow = marks.y.mul(inGrid);
    const seaBed = smoothstep(0.35, -0.5, p.y.add(fine.mul(0.06)));
    const wet = max(wetNow, seaBed.mul(0.92)).toVar();
    // The highest of five places, because beside a house the smooth reading mixes in its dry cells and left a clean strip there.
    const highest = [[0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].reduce((most, [a, b]) => max(most, texture(dress.marks, gridUv(uv.add(vec2(a, b))), 0).x), marks.x);
    const flooded = smoothstep(-0.02, 0.1, highest.sub(p.y)).mul(inGrid);

    const dry = broken(library, SAND, uv, 4.2, patchy);
    const damp = broken(library, DAMP, uv, 2.6, patchy);
    const rocks = broken(library, ROCKS, uv, 2.9, patchy);
    let all = blend(dry, damp, smoothstep(0.75, 0.05, p.y.add(wide.mul(0.5))));
    const grey = all.color.dot(vec3(0.3, 0.59, 0.11));
    all.color = mix(vec3(grey), all.color, 0.53).mul(mix(vec3(1.25, 1.16, 1.02), vec3(1.6, 1.5, 1.32), wide));
    const reef = smoothstep(0.35, 0.75, kind.x.add(fine.mul(0.12))).toVar();
    all = blend(all, rocks, reef);
    const weed = smoothstep(0.35, 0.8, fine.add(wide)).mul(reef).mul(smoothstep(0, -1, p.y));
    all.color = mix(all.color, vec3(0.045, 0.05, 0.018), weed.mul(0.75));

    const eyeAway = positionWorld.sub(cameraPosition).length();
    const wander = fine.mul(0.12).add(wide.mul(1.5));
    const comb = uv.x.mul(0.94).add(uv.y.mul(0.34)).div(0.078).add(wander.mul(5));
    const groove = uv.x.mul(0.3).add(uv.y).div(1.9).add(wander.mul(1.3));
    const bare = smoothstep(1.2, 0.1, p.y).mul(smoothstep(12, -4, uv.x)).mul(float(1).sub(reef)).toVar();
    const ribs = bare.mul(smoothstep(15, 3, eyeAway)).mul(patchy.mul(0.7).add(0.3)).toVar();
    all.slope = all.slope.add(vec2(0.94, 0.34).mul(cos(comb.mul(6.283)).mul(0.3).mul(ribs))).add(vec2(0.3, 1).mul(cos(groove.mul(6.283)).mul(0.035).mul(bare)));
    all.color = all.color.mul(mix(1, sin(comb.mul(6.283)).mul(0.035).add(0.97), ribs));

    const city = between(uv.x, WALL_X, CITY_END).toVar();
    const road = asphaltMask(uv).mul(city).toVar();
    const paving = library.layer(PAVING, uv, 2.2);
    paving.color = paving.color.mul(mix(0.62, 0.9, patchy));
    all = blend(all, paving, city);
    const asphalt = broken(library, ASPHALT, uv, 1.7, patchy);
    const worn = roadWear(uv, chop, fine);
    const tar = vec3(0.021, 0.021, 0.022);
    asphalt.color = vec3(mix(float(0.062), asphalt.color.dot(vec3(0.3, 0.59, 0.11)), 0.55)).mul(mix(1.15, 1.6, wide)).mul(vec3(1.02, 1, 0.96)).mul(worn.tone);
    asphalt.color = mix(asphalt.color, vec3(0.5, 0.49, 0.45), markings(uv).mul(smoothstep(-0.45, 0.35, fine.add(worn.rub)).mul(0.82)));
    asphalt.color = mix(asphalt.color, tar, worn.seal.mul(0.68));
    asphalt.color = mix(asphalt.color, tar, worn.oil);
    asphalt.color = mix(asphalt.color, vec3(0.17, 0.145, 0.11), worn.dust);
    asphalt.color = mix(asphalt.color, mix(vec3(0.16, 0.09, 0.03), vec3(0.09, 0.1, 0.03), wide), worn.leaves);
    asphalt.rough = asphalt.rough.mul(float(1).sub(worn.seal.mul(0.45)).sub(worn.oil.mul(0.5)));
    asphalt.slope = asphalt.slope.mul(float(1).sub(worn.seal.mul(0.8)));
    all = blend(all, asphalt, road);

    const mud = broken(library, MUD, uv, 2.4, patchy);
    const land = kind.y;
    all = blend(all, mud, land);
    all.color = mix(all.color, mix(mix(vec3(0.12, 0.125, 0.055), vec3(0.2, 0.175, 0.095), wide), vec3(0.052, 0.066, 0.028).mul(fine.mul(0.35).add(1)), kind.z), land.mul(0.9));
    const silt = flooded.mul(smoothstep(0, 1, p.x.div(20))).mul(smoothstep(0.02, 0.3, marks.z.add(fine.mul(0.06)))).toVar();
    const lines = texture(chop, vec2(uv.x.div(17), uv.y.add(sin(uv.x.div(6)).mul(0.5)).div(1.35))).r.toVar();
    const lee = worn.gutter.mul(road).add(float(1).sub(road).mul(0.35)).mul(city);
    const drift = smoothstep(-0.35, 0.65, lines.mul(0.38).add(texture(chop, uv.div(6.7).add(0.17)).a.mul(0.7)).add(lee.mul(0.5))).toVar();
    all = blend(all, mud, silt.mul(mix(0.68, 0.97, drift)));
    const pale = mix(1.6, 1.2, smoothstep(0.1, 0.55, wetNow));
    all.color = mix(all.color, MUD_COLOR.mul(mix(1.35, 2.2, drift)).mul(pale).mul(lines.mul(0.1).add(1)), silt.mul(mix(0.62, 0.92, drift)));
    all.slope = all.slope.add(texture(chop, uv.div(6.7).add(0.17)).yz.mul(silt).mul(0.012));

    const puddle = smoothstep(0.3, 0.8, wetNow).mul(smoothstep(0.62, 0.7, wide.add(fine.mul(0.05)).sub(drift.mul(0.12)))).mul(city)
      .add(seaBed.mul(smoothstep(0.15, 0.7, wide.sub(fine.mul(0.25)).add(cos(groove.mul(6.283)).mul(0.03)).sub(sin(comb.mul(6.283)).mul(ribs).mul(0.09)))).mul(0.85)).saturate().toVar();
    const flat = puddle.mul(0.85);
    const film = wet.mul(city).mul(float(1).sub(puddle)).toVar();
    const rough = mix(mix(all.rough, mix(all.rough.mul(0.5).min(0.42), mix(0.62, 0.85, silt), city), wet), 0.07, puddle);
    const normal = normalize(varying(normalLocal).add(vec3(all.slope.x, 0, all.slope.y).mul(float(1).sub(flat)).mul(mix(0.9, 0.4, film))));
    return {
      color: soak(all.color, wet.mul(mix(1, 0.55, silt))).mul(mix(1, all.ao, 0.7)), rough, normal,
      // Because at flat angles every bump mirrors the bright sky, while in real silt the grains behind it stand in the way.
      shade: mix(1, mix(0.3, 1, silt), film),
    };
  };
  const { color, rough, normal, shade } = parts();
  material.aoNode = shade;
  material.colorNode = color;
  material.roughnessNode = rough;
  material.metalnessNode = float(0);
  material.normalNode = transformNormalToView(normal);
  return material;
}

export function asphaltMask(uv) {
  const street = abs(fract(uv.y.div(STREET_STEP).add(0.5)).sub(0.5)).mul(STREET_STEP);
  let mask = max(between(uv.x, SHORE_ROAD.from, SHORE_ROAD.to), step(street, STREET_HALF).mul(step(SHORE_ROAD.to, uv.x)));
  for (const { from, to } of CROSS_STREETS) mask = max(mask, between(uv.x, from, to));
  return mask;
}

const hash = (v) => fract(sin(v.mul(91.7).add(4.1)).mul(43758.5453));

function roadWear(uv, chop, fine) {
  const street = fract(uv.y.div(STREET_STEP).add(0.5)).sub(0.5).mul(STREET_STEP);
  let seaside = between(uv.x, WALL_X, SHORE_ROAD.to);
  let middle = float((SHORE_ROAD.from + SHORE_ROAD.to) / 2);
  for (const { from, to } of CROSS_STREETS) {
    const here = between(uv.x, from, to);
    seaside = max(seaside, here);
    middle = mix(middle, float((from + to) / 2), here);
  }
  const across = mix(street, uv.x.sub(middle), seaside).toVar();
  const along = mix(uv.x, uv.y, seaside).toVar();
  const half = mix(float(STREET_HALF), mix(float(3.5), 4.5, step(uv.x, SHORE_ROAD.to)), seaside);
  const a = abs(across).toVar();
  const wave = texture(chop, vec2(along.div(23), across.div(41))).toVar();
  const track = (at) => sub2(a, at, 0.3);
  const tyres = max(track(0.75), track(2.15)).mul(wave.a.mul(0.3).add(0.75));

  const id = along.div(7.3).floor().add(step(0, across).mul(57)).add(seaside.mul(130)).toVar();
  const center = vec2(id.sub(step(0, across).mul(57)).sub(seaside.mul(130)).add(hash(id).mul(0.4).add(0.3)).mul(7.3), hash(id.add(0.3)).mul(2.2).add(0.9));
  const size = vec2(hash(id.add(0.6)).mul(1.7).add(0.5), hash(id.add(0.9)).mul(0.7).add(0.35));
  const box = max(abs(along.sub(center.x)).sub(size.x), abs(a.sub(center.y)).sub(size.y)).add(fine.mul(0.012)).toVar();
  const has = step(hash(id.add(0.45)), 0.34);
  const patch = smoothstep(0.01, -0.01, box).mul(has).toVar();
  const rim = smoothstep(0.03, 0.014, abs(box)).mul(has).mul(smoothstep(-0.5, 0.2, wave.a.add(fine)));
  const shade = mix(0.68, 1.22, hash(id.add(0.77)));

  const lengthwise = abs(across.sub(hash(along.div(31).floor()).mul(4).sub(2)).add(wave.r.mul(0.5)).add(fine.mul(0.09)));
  const crosswise = abs(fract(along.div(11.7)).sub(0.5).mul(11.7).add(wave.a.mul(0.4)).add(texture(chop, vec2(across.div(6), 0.7)).r.mul(0.35)));
  const net = abs(texture(chop, uv.div(9)).a);
  const damaged = smoothstep(0.35, 0.7, texture(chop, uv.div(47).add(0.6)).r.mul(0.5).add(0.5));
  const line = (d, width) => smoothstep(width, width * 0.5, d);
  const seal = max(max(line(lengthwise, 0.035).mul(step(0.5, hash(along.div(31).floor().add(0.2)))), line(crosswise, 0.03).mul(step(a, half))), rim);
  const cracks = line(net, 0.016).mul(damaged).mul(float(1).sub(patch));

  const spot = along.div(5.6).floor().add(step(0, across).mul(31));
  const from = vec2(along.sub(spot.sub(step(0, across).mul(31)).add(hash(spot).mul(0.5).add(0.25)).mul(5.6)), a.sub(half.sub(1.1)).sub(hash(spot.add(0.2)).sub(0.5).mul(0.7)));
  const oil = smoothstep(1, 0.35, from.length().div(hash(spot.add(0.7)).mul(0.32).add(0.12)).add(fine.mul(0.35))).mul(0.62);
  const gutter = smoothstep(0.75, 0.05, half.sub(a).add(wave.r.mul(0.25)));
  const litter = texture(chop, uv.div(0.83)).a;
  return {
    tone: mix(float(1), 0.74, tyres).mul(mix(float(1), shade, patch)).mul(float(1).sub(cracks.mul(0.6))),
    seal, oil, gutter, rub: tyres.mul(-0.5), dust: gutter.mul(fine.mul(0.3).add(0.5)).saturate().mul(0.75),
    leaves: smoothstep(0.62, 0.7, litter.add(gutter.mul(0.25))).mul(gutter).mul(0.9),
  };
}

const sub2 = (v, at, wide) => v.sub(at).div(wide).pow(2).negate().exp();

function markings(uv) {
  const middle = (SHORE_ROAD.from + SHORE_ROAD.to) / 2;
  const dashes = step(fract(uv.y.div(6)), 0.5);
  const shore = between(uv.x, middle - 0.06, middle + 0.06).mul(dashes);
  const sides = max(between(uv.x, SHORE_ROAD.from + 0.3, SHORE_ROAD.from + 0.42), between(uv.x, SHORE_ROAD.to - 0.42, SHORE_ROAD.to - 0.3));
  const street = abs(fract(uv.y.div(STREET_STEP).add(0.5)).sub(0.5)).mul(STREET_STEP);
  const inland = step(street, 0.06).mul(step(fract(uv.x.div(6)), 0.5)).mul(step(SHORE_ROAD.to + 3, uv.x));
  return min(1, shore.add(sides).add(inland));
}
