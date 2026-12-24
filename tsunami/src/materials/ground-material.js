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
    const kind = varying(attribute('kind', 'vec2'));

    const inGrid = between(uv.x, GRID.x0, GRID.x0 + GRID.nx * GRID.dx).mul(between(uv.y, GRID.z0, GRID.z0 + GRID.nz * GRID.dx));
    const marks = texture(dress.marks, gridUv(uv), 0).toVar();
    const wetNow = marks.y.mul(inGrid);
    const seaBed = smoothstep(0.35, -0.5, p.y.add(fine.mul(0.06)));
    const wet = max(wetNow, seaBed.mul(0.92)).toVar();
    const flooded = smoothstep(0, 0.15, marks.x.sub(p.y)).mul(inGrid);

    const dry = broken(library, SAND, uv, 4.2, patchy);
    const damp = broken(library, DAMP, uv, 2.6, patchy);
    const rocks = broken(library, ROCKS, uv, 2.9, patchy);
    let all = blend(dry, damp, smoothstep(0.75, 0.05, p.y.add(wide.mul(0.5))));
    const grey = all.color.dot(vec3(0.3, 0.59, 0.11));
    all.color = mix(vec3(grey), all.color, 0.45).mul(mix(vec3(1.25, 1.16, 1.02), vec3(1.6, 1.5, 1.32), wide));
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
    const asphalt = broken(library, ASPHALT, uv, 3.1, patchy);
    asphalt.color = mix(vec3(asphalt.color.dot(vec3(0.3, 0.59, 0.11))).mul(mix(0.5, 0.85, wide)), vec3(0.62, 0.61, 0.57), markings(uv).mul(smoothstep(-0.7, 0.2, fine).mul(0.85)));
    all = blend(all, asphalt, road);

    const mud = broken(library, MUD, uv, 2.4, patchy);
    const land = kind.y;
    all = blend(all, mud, land);
    all.color = mix(all.color, mix(vec3(0.075, 0.1, 0.035), vec3(0.16, 0.15, 0.07), wide), land.mul(0.9));
    const silt = flooded.mul(smoothstep(0, 1, p.x.div(20))).mul(smoothstep(0.02, 0.3, marks.z.add(fine.mul(0.06)))).toVar();
    all = blend(all, mud, silt.mul(0.85));
    all.color = mix(all.color, MUD_COLOR.mul(1.5), silt.mul(0.5));

    const puddle = wetNow.mul(smoothstep(0.35, 0.95, wide.mul(0.7).add(wetNow.mul(0.75)).sub(fine.mul(0.1)))).mul(city)
      .add(seaBed.mul(smoothstep(0.15, 0.7, wide.sub(fine.mul(0.25)).add(cos(groove.mul(6.283)).mul(0.03)).sub(sin(comb.mul(6.283)).mul(ribs).mul(0.09)))).mul(0.85)).saturate().toVar();
    const flat = puddle.mul(0.85);
    const rough = mix(mix(all.rough, all.rough.mul(0.5).min(0.42), wet), 0.07, puddle);
    const normal = normalize(varying(normalLocal).add(vec3(all.slope.x, 0, all.slope.y).mul(float(1).sub(flat)).mul(0.9)));
    return {
      color: soak(all.color, wet).mul(mix(1, all.ao, 0.7)), rough, normal,
    };
  };
  const { color, rough, normal } = parts();
  material.colorNode = color;
  material.roughnessNode = rough;
  material.metalnessNode = float(0);
  material.normalNode = transformNormalToView(normal);
  return material;
}

function asphaltMask(uv) {
  const street = abs(fract(uv.y.div(STREET_STEP).add(0.5)).sub(0.5)).mul(STREET_STEP);
  let mask = max(between(uv.x, SHORE_ROAD.from, SHORE_ROAD.to), step(street, STREET_HALF).mul(step(SHORE_ROAD.to, uv.x)));
  for (const { from, to } of CROSS_STREETS) mask = max(mask, between(uv.x, from, to));
  return mask;
}

function markings(uv) {
  const middle = (SHORE_ROAD.from + SHORE_ROAD.to) / 2;
  const dashes = step(fract(uv.y.div(6)), 0.5);
  const shore = between(uv.x, middle - 0.06, middle + 0.06).mul(dashes);
  const sides = max(between(uv.x, SHORE_ROAD.from + 0.3, SHORE_ROAD.from + 0.42), between(uv.x, SHORE_ROAD.to - 0.42, SHORE_ROAD.to - 0.3));
  const street = abs(fract(uv.y.div(STREET_STEP).add(0.5)).sub(0.5)).mul(STREET_STEP);
  const inland = step(street, 0.06).mul(step(fract(uv.x.div(6)), 0.5)).mul(step(SHORE_ROAD.to + 3, uv.x));
  return min(1, shore.add(sides).add(inland));
}
