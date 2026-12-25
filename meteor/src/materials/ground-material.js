import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraPosition, cross, dFdx, dFdy, dot, float, fract, max, min, mix, normalize, positionWorld, sin, smoothstep, step, texture, transformNormalToView, varying, normalLocal, vec2, vec3 } from 'three/tsl';
import { CUT_REACH } from '../blast/crater.js';
import { cratered } from '../ground/crater-mesh.js';
import { CROSS, HARBOUR, HIT, LANES, MAIN, ROAD_END, SHORE_ROAD, SQUARE, STREET_HALF, TERRACE, TOWN, WALL_X } from '../ground/height.js';
import { dusted } from './dusted.js';
import { freshEarth } from './earth.js';
import { lampGlint, lampLight } from './lamplight.js';
import { ASPHALT, CONCRETE, DAMP, MUD, PAVING, ROCKS, SAND, blend, broken, soak } from './library.js';

const between = (v, from, to) => step(from, v).mul(step(v, to));
const hash = (v) => fract(sin(v.mul(91.7).add(4.1)).mul(43758.5453));
const bell = (v, at, wide) => v.sub(at).div(wide).pow(2).negate().exp();

function roads(x, z) {
  const mainSpan = max(between(x, SHORE_ROAD.to, SQUARE.x0 - 2.5), between(x, SQUARE.x1 + 0.5, ROAD_END));
  const main = step(abs(z.sub(MAIN.z)), MAIN.half).mul(mainSpan).toVar();
  let alongX = main;
  let across = z.sub(MAIN.z);
  let along = x;
  let half = float(MAIN.half);
  for (const c of LANES) {
    const here = step(abs(z.sub(c)), STREET_HALF).mul(between(x, SHORE_ROAD.to, CROSS.at(-1)));
    alongX = max(alongX, here);
    across = mix(across, z.sub(c), here);
    half = mix(half, float(STREET_HALF), here);
  }
  alongX = alongX.toVar();
  let alongZ = float(0);
  const shore = between(x, SHORE_ROAD.from, SHORE_ROAD.to).mul(step(abs(z), 215)).toVar();
  const middle = (SHORE_ROAD.from + SHORE_ROAD.to) / 2;
  for (const c of [...CROSS, middle]) {
    const here = c === middle ? shore : step(abs(x.sub(c)), STREET_HALF).mul(between(z, TOWN.z0, TOWN.z1));
    alongZ = max(alongZ, here);
    across = mix(across, x.sub(c), here);
    along = mix(along, z, here);
    half = mix(half, float(c === middle ? (SHORE_ROAD.to - SHORE_ROAD.from) / 2 : STREET_HALF), here);
  }
  alongZ = alongZ.toVar();
  return { mask: max(alongX, alongZ).toVar(), across: across.toVar(), along: along.toVar(), half: half.toVar(), main, shore, meet: alongX.mul(alongZ).toVar(), alongZ };
}

function roadWear(uv, chop, fine, { across, along, half }) {
  const a = abs(across).toVar();
  const wave = texture(chop, vec2(along.div(23), across.div(41))).toVar();
  const track = (at) => bell(a, at, 0.3);
  const tyres = max(track(0.75), track(2.15)).mul(wave.a.mul(0.3).add(0.75));
  const side = step(0, across).mul(57);
  const id = along.div(7.3).floor().add(side).toVar();
  const center = vec2(id.sub(side).add(hash(id).mul(0.4).add(0.3)).mul(7.3), hash(id.add(0.3)).mul(2.2).add(0.9));
  const size = vec2(hash(id.add(0.6)).mul(1.7).add(0.5), hash(id.add(0.9)).mul(0.7).add(0.35));
  const box = max(abs(along.sub(center.x)).sub(size.x), abs(a.sub(center.y)).sub(size.y)).add(fine.mul(0.012)).toVar();
  const has = step(hash(id.add(0.45)), 0.34);
  const patch = smoothstep(0.01, -0.01, box).mul(has).toVar();
  const rim = smoothstep(0.03, 0.014, abs(box)).mul(has).mul(smoothstep(-0.5, 0.2, wave.a.add(fine)));
  const shade = mix(0.68, 1.22, hash(id.add(0.77)));
  const lengthwise = abs(across.sub(hash(along.div(31).floor()).mul(4).sub(2)).add(wave.r.mul(0.5)).add(fine.mul(0.09)));
  const crosswise = abs(fract(along.div(11.7)).sub(0.5).mul(11.7).add(wave.a.mul(0.4)));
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
    seal, oil, rub: tyres.mul(-0.5), gravel: gutter.mul(fine.mul(0.3).add(0.5)).saturate().mul(0.6),
    leaves: smoothstep(0.62, 0.7, litter.add(gutter.mul(0.25))).mul(gutter).mul(0.9),
  };
}

function markings(x, z, road) {
  const a = abs(road.across);
  const lined = max(max(road.main, road.shore), road.alongZ);
  const dashes = step(fract(road.along.div(6)), 0.5).mul(step(a, 0.065)).mul(lined);
  const sides = road.shore.mul(between(a, road.half.sub(0.42), road.half.sub(0.3)));
  const zebra = max(between(x, SQUARE.x0 - 12, SQUARE.x0 - 9.5), between(x, SQUARE.x1 + 11, SQUARE.x1 + 13.5)).mul(road.main).mul(step(a, MAIN.half - 0.6)).mul(step(fract(z.div(1.1)), 0.5));
  return min(1, max(dashes.mul(float(1).sub(max(road.meet, zebra))), sides.mul(float(1).sub(road.meet))).add(zebra));
}

// With crater it is the material of the round patch that stands in the hole cut out of this one, so that no seam shows.
export function createGroundMaterial(library, fields, { crater = false } = {}) {
  const material = new MeshStandardNodeMaterial();
  const { chop } = fields;
  const p = positionWorld;
  const uv = p.xz;
  const [x, z] = [p.x, p.z];
  const wide = texture(chop, uv.div(83)).r.mul(0.5).add(0.5).saturate().toVar();
  const patchy = smoothstep(0.3, 0.7, texture(chop, uv.div(31).add(0.3)).a.mul(0.5).add(0.5)).toVar();
  const fine = texture(chop, uv.div(5.3)).r.toVar();
  const kind = varying(attribute('kind', 'vec3'));

  const dry = broken(library, SAND, uv, 4.2, patchy);
  const damp = broken(library, DAMP, uv, 2.6, patchy);
  let all = blend(dry, damp, smoothstep(0.75, 0.05, p.y.add(wide.mul(0.5))));
  const grey = all.color.dot(vec3(0.3, 0.59, 0.11));
  all.color = mix(vec3(grey), all.color, 0.6).mul(mix(vec3(1.2, 1.12, 0.98), vec3(1.5, 1.4, 1.22), wide));
  const reef = smoothstep(0.35, 0.75, kind.x.add(fine.mul(0.12))).toVar();
  all = blend(all, broken(library, ROCKS, uv, 2.9, patchy), reef);
  const weed = smoothstep(0.35, 0.8, fine.add(wide)).mul(reef).mul(smoothstep(0, -1, p.y));
  all.color = mix(all.color, vec3(0.045, 0.05, 0.018), weed.mul(0.75));

  const mud = broken(library, MUD, uv, 2.4, patchy);
  const land = kind.y;
  all = blend(all, mud, land);
  all.color = mix(all.color, mix(mix(vec3(0.13, 0.12, 0.055), vec3(0.22, 0.18, 0.095), wide), vec3(0.05, 0.062, 0.026).mul(fine.mul(0.35).add(1)), kind.z), land.mul(0.9));

  const promenade = between(x, WALL_X - 0.02, SHORE_ROAD.from).toVar();
  const town = between(x, SHORE_ROAD.to, TOWN.x1 + 2).mul(between(z, TOWN.z0 - 2, TOWN.z1 + 2)).toVar();
  const paving = broken(library, PAVING, uv, 2.2, patchy);
  // Walked and driven surfaces are polished, which lets them carry a sheen of the bright sky.
  paving.rough = paving.rough.mul(mix(1, 0.74, smoothstep(0.35, 0.85, wide)));
  paving.color = paving.color.mul(mix(0.62, 0.92, patchy)).mul(mix(vec3(0.95, 0.93, 0.9), vec3(1.05, 1.0, 0.94), wide));
  all = blend(all, paving, max(promenade, town));
  const earth = town.mul(smoothstep(0.62, 0.72, texture(chop, uv.div(57).add(0.41)).a.mul(0.5).add(0.5).add(fine.mul(0.04))));
  all.color = mix(all.color, mud.color.mul(0.9), earth.mul(0.55));
  // Laid in bands of two stones, because one even field reads as poured concrete.
  const band = promenade.mul(step(fract(z.div(6)), 0.12).add(between(x, WALL_X + 0.6, WALL_X + 1.1)).min(1));
  all.color = mix(all.color, all.color.mul(vec3(0.62, 0.5, 0.42)), band);

  const square = between(x, SQUARE.x0, SQUARE.x1).mul(between(z, SQUARE.z0, SQUARE.z1)).toVar();
  const terrace = between(x, TERRACE.x0, TERRACE.x1).mul(between(z, TERRACE.z0, TERRACE.z1));
  const stone = library.layer(PAVING, uv, 3.4);
  const cell = vec2(x.div(0.85).floor(), z.div(0.85).add(x.div(0.85).floor().mul(0.5)).floor());
  const tone = hash(cell.x.mul(3.7).add(cell.y.mul(13.3)));
  stone.color = stone.color.mul(vec3(1.02, 0.9, 0.74)).mul(tone.mul(0.3).add(0.8));
  const ring = abs(fract(uv.sub(vec2(138, 14)).length().div(3.2)).sub(0.5));
  const rim = min(min(x.sub(SQUARE.x0), float(SQUARE.x1).sub(x)), min(z.sub(SQUARE.z0), float(SQUARE.z1).sub(z)));
  stone.color = mix(stone.color, stone.color.mul(vec3(0.55, 0.45, 0.4)), max(between(rim, 1.6, 2.3), step(0.45, ring).mul(step(uv.sub(vec2(138, 14)).length(), 11))));
  all = blend(all, stone, max(square, terrace));

  const road = roads(x, z);
  const asphalt = broken(library, ASPHALT, uv, 1.7, patchy);
  const worn = roadWear(uv, chop, fine, road);
  const tar = vec3(0.021, 0.021, 0.022);
  asphalt.color = vec3(mix(float(0.062), asphalt.color.dot(vec3(0.3, 0.59, 0.11)), 0.55)).mul(mix(1.15, 1.6, wide)).mul(vec3(1.02, 1, 0.96)).mul(worn.tone);
  asphalt.color = mix(asphalt.color, vec3(0.55, 0.53, 0.47), markings(x, z, road).mul(smoothstep(-0.45, 0.35, fine.add(worn.rub)).mul(0.82)));
  asphalt.color = mix(asphalt.color, tar, worn.seal.mul(0.68));
  asphalt.color = mix(asphalt.color, tar, worn.oil);
  asphalt.color = mix(asphalt.color, vec3(0.17, 0.145, 0.11), worn.gravel);
  asphalt.color = mix(asphalt.color, mix(vec3(0.16, 0.09, 0.03), vec3(0.09, 0.1, 0.03), wide), worn.leaves);
  // Under a sun this low, a seam glossier or flatter than the road around it shines as a bright yellow line.
  asphalt.rough = asphalt.rough.mul(float(1).sub(worn.oil.mul(0.12))).mul(mix(1, 0.8, smoothstep(0.35, 0.8, patchy))).add(worn.seal.mul(0.15)).min(1);
  asphalt.slope = asphalt.slope.mul(float(1).sub(worn.seal.mul(0.25)));
  all = blend(all, asphalt, road.mask);

  const face = normalize(cross(dFdx(p), dFdy(p))).toVar();
  const up = face.mul(dot(face, cameraPosition.sub(p)).sign()).toVar();
  // Kerbs and quays are too steep for a picture laid from above, which would be drawn out into stripes on them.
  const steep = smoothstep(0.7, 0.4, abs(up.y)).toVar();
  const quay = between(x, -200, WALL_X + 0.1).mul(between(z, HARBOUR.z0 - 0.1, HARBOUR.z1 + 0.1)).toVar();
  const side = library.layer(CONCRETE, vec2(x.add(z), p.y), 2.6);
  side.color = side.color.mul(mix(0.3, 0.75, smoothstep(-0.2, 0.9, p.y)));
  all = blend(all, side, steep.mul(max(quay, town)));
  all.color = mix(all.color, all.color.mul(vec3(0.35, 0.4, 0.36)), quay.mul(smoothstep(-1.5, -2.8, p.y)));

  const wet = max(smoothstep(0.35, -0.3, p.y.add(fine.mul(0.06))), float(0)).mul(step(x, WALL_X - 0.1)).toVar();
  const flat = vec3(all.slope.x, 0, all.slope.y).mul(float(1).sub(steep));
  const smooth = varying(normalLocal);
  let normal = normalize(mix(smooth.add(flat.mul(0.9)), up, steep));
  let color = soak(all.color, wet).mul(mix(1, all.ao, 0.7));
  let rough = mix(all.rough, all.rough.mul(0.35), wet);
  const dug = crater ? freshEarth(library, fields, p, smooth) : null;
  if (dug) {
    normal = normalize(mix(normal, dug.normal, dug.weight));
    color = mix(color, dug.color, dug.weight);
    rough = mix(rough, dug.rough, dug.weight);
  }
  // More along the kerbs, because dust drifts against them.
  const gather = road.mask.mul(smoothstep(1.4, 0.2, road.half.sub(abs(road.across))));
  const got = dusted(fields, { p, n: dug ? smooth : vec3(0, 1, 0), color, rough, gather });
  const lamp = lampLight(fields, p, normal);
  const lit = got.color.mul(lamp.irradiance).add(lampGlint(lamp, p, normal, got.rough).mul(smoothstep(300, 80, p.sub(cameraPosition).length())));
  material.colorNode = got.color;
  material.roughnessNode = got.rough;
  material.metalnessNode = float(0);
  material.normalNode = transformNormalToView(normal);
  material.emissiveNode = dug ? lit.add(dug.glow.mul(dug.weight)) : lit;
  if (dug) {
    material.aoNode = mix(float(1), dug.ao, dug.weight);
    material.positionNode = cratered(fields.strike);
  } else {
    material.maskNode = fields.strike.since.lessThan(0).or(p.xz.sub(vec2(HIT.x, HIT.z)).length().greaterThanEqual(CUT_REACH));
  }
  return material;
}
