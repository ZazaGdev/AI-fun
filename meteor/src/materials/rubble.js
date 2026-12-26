import { MeshStandardNodeMaterial, Vector4 } from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cross, float, fract, int, max, mix, normalLocal, normalize, positionGeometry, positionPrevious, select, smoothstep, step, texture, transformNormalToView, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { LOOKS, PAINTED } from '../damage/debris.js';
import { RISE } from '../damage/rubble.js';
import { CORNERS } from '../damage/shapes.js';
import { dusted } from './dusted.js';
import { DEBRIS_WIDE, HEIGHTS, KINDS, SLOPES } from './debris-map.js';
import { lampLight } from './lamplight.js';
import { BRICK, PLANKS, PLASTER, ROCKS } from './library.js';

const PALE = vec3(0.34, 0.29, 0.225);
const TIMBER = vec3(0.22, 0.14, 0.07);
const GREY = vec3(0.29, 0.275, 0.245);
const CHALK = vec3(0.47, 0.43, 0.35);

// Out of the ground by the exact time, so that pause, pace, restart and jumps need nothing of their own.
function rising(material, { strike }) {
  const rise = attribute('rise', 'vec2');
  const at = (since) => {
    const k = smoothstep(rise.x, rise.x.add(RISE), since);
    return select(since.greaterThanEqual(rise.x), positionGeometry.sub(vec3(0, float(1).sub(k).mul(rise.y), 0)), vec3(0, -900, 0));
  };
  material.positionNode = Fn((_, builder) => {
    if (builder.needsPreviousData()) positionPrevious.assign(at(strike.was));
    return at(strike.since);
  })();
}

function lit(material, fields, { p, color, normal, ao, rough }) {
  // Less dust than the street takes, or the heap is one grey blanket and no rubble.
  const got = dusted(fields, { p, n: normal, color, rough, hold: 0.3 });
  material.colorNode = got.color;
  material.roughnessNode = got.rough.clamp(0.06, 1);
  material.metalnessNode = float(0);
  material.aoNode = ao;
  material.normalNode = transformNormalToView(normal);
  material.emissiveNode = got.color.mul(lampLight(fields, p, normal).irradiance).mul(ao);
}

// The picture of fine rubble laid on from above and from both sides, because laid on from above alone a steep side draws
// its pieces out into long fibres.
export function createHeapMaterial(fields, debris) {
  const material = new MeshStandardNodeMaterial();
  const { chop } = fields;
  rising(material, fields);
  const p = varying(positionGeometry);
  const n = normalize(varying(attribute('normal', 'vec3'))).toVar();
  const core = varying(attribute('core', 'vec3'));
  const paint = varying(attribute('paint', 'vec3'));

  const read = (uv) => {
    const at = (layer) => texture(debris, uv).depth(int(layer));
    return { kinds: at(KINDS).toVar(), slopes: at(SLOPES).toVar(), heights: at(HEIGHTS).toVar() };
  };
  const top = read(p.xz.div(DEBRIS_WIDE));
  // Once more, turned and larger, so that the eye finds no repeat and the big pieces lie over the small.
  const turned = read(vec2(p.x.mul(0.8).sub(p.z.mul(0.6)), p.x.mul(0.6).add(p.z.mul(0.8))).div(DEBRIS_WIDE * 1.73).add(0.37));
  const sideX = read(p.zy.div(DEBRIS_WIDE));
  const sideZ = read(p.xy.div(DEBRIS_WIDE).add(0.5));

  const patches = texture(chop, p.xz.div(7.3)).toVar();
  const over = smoothstep(-0.05, 0.05, turned.heights.x.sub(top.heights.x).add(patches.a.mul(0.12)).sub(0.04)).toVar();
  const larger = (name) => mix(top[name], turned[name], over);
  const upper = { kinds: larger('kinds').toVar(), slopes: larger('slopes').toVar(), heights: larger('heights').toVar() };
  // Sharp, so that there is no broad band where two sides show through each other.
  const share = abs(n).pow(vec3(7)).toVar();
  const weighed = vec3(share.y, share.x, share.z).mul(vec3(upper.heights.x, sideX.heights.x, sideZ.heights.x).add(0.3));
  const w = weighed.div(weighed.x.add(weighed.y).add(weighed.z)).toVar();
  const blended = (name) => upper[name].mul(w.x).add(sideX[name].mul(w.y)).add(sideZ[name].mul(w.z));
  const kinds = blended('kinds').toVar();
  const lot = select(w.x.greaterThan(w.y.max(w.z)), upper.heights.z, select(w.y.greaterThan(w.z), sideX.heights.z, sideZ.heights.z)).toVar();
  const high = blended('heights').x.toVar();
  const open = blended('heights').y.toVar();

  // From further off less between one piece and the next and more between the patches, or far mounds are pale speckle.
  const away = p.sub(cameraPosition).length();
  const far = smoothstep(35, 110, away).toVar();
  const tone = mix(blended('slopes').z.mul(1.6).pow(1.5), float(0.92), far.mul(0.7));
  const own = mix(lot, float(0.5), far);

  const bricks = smoothstep(-0.12, 0.12, patches.r).toVar();
  const timbers = smoothstep(0.22, 0.34, patches.a).toVar();
  const mortar = mix(mix(GREY, PALE, own), CHALK.mul(0.85), smoothstep(0.75, 0.9, own));
  const masonry = mix(mix(GREY.mul(0.8), PALE, own), core.mul(own.mul(0.9).add(0.62)), bricks);
  const plaster = mix(paint.mul(own.mul(0.5).add(0.85)), CHALK, smoothstep(0.55, 0.65, own).mul(float(1).sub(bricks.mul(0.6))));
  const timber = TIMBER.mul(own.mul(0.9).add(0.55));
  const rest = float(1).sub(kinds.r).sub(kinds.g).sub(kinds.b).max(0);
  let color = masonry.mul(kinds.r).add(plaster.mul(kinds.g)).add(timber.mul(kinds.b)).add(mortar.mul(rest));
  color = mix(color, timber, timbers.mul(smoothstep(0.55, 0.3, own)).mul(0.85));
  color = mix(color, color.mul(core.mul(1.6).add(0.45)), bricks.mul(rest).mul(0.45));
  const broad = texture(chop, p.xz.div(29).add(0.2)).a;
  color = color.mul(tone).mul(broad.mul(0.2).add(1).add(patches.r.mul(far).mul(0.3))).toVar();

  // Flat tops and hollows hold the dust, the edges of pieces that stand up do not.
  const grain = texture(chop, p.xz.add(p.y.mul(0.7)).div(0.53)).toVar();
  const up = smoothstep(0.7, 1, n.y);
  const laid = smoothstep(0.35, 0.9, patches.g.mul(0.01).add(grain.a.mul(0.35)).add(patches.a.mul(0.3)).add(float(0.85).sub(high))).mul(up.mul(0.7).add(0.3)).toVar();
  color = mix(color, PALE.mul(broad.mul(0.2).add(1)), laid.mul(0.55).add(0.06)).toVar();

  const slope = (slopes) => slopes.xy.sub(0.5).mul(3);
  const [a, b, c] = [slope(upper.slopes).toVar(), slope(sideX.slopes).toVar(), slope(sideZ.slopes).toVar()];
  const rise = vec3(a.x, 0, a.y).mul(w.x).add(vec3(0, b.y, b.x).mul(w.y)).add(vec3(c.x, c.y, 0).mul(w.z));
  const close = smoothstep(130, 25, away);
  const relief = mix(float(1), float(0.5), laid).mul(close.mul(0.65).add(0.35));
  const bent = normalize(n.sub(rise.mul(relief)).add(vec3(grain.r, 0, grain.a).mul(0.14).mul(close))).toVar();
  const deep = mix(float(1), open, float(1).sub(laid.mul(0.4)).mul(far.mul(-0.4).add(1)));
  lit(material, fields, { p, color: color.mul(mix(float(1), deep, 0.6)), normal: bent, ao: mix(float(1), deep, 0.75), rough: float(0.95) });
  return material;
}

export function createPieceMaterial(fields, library, table) {
  const material = new MeshStandardNodeMaterial();
  const { chop, strike } = fields;
  const shapes = uniformArray(Array.from({ length: table.length / 4 }, (_, i) => new Vector4().fromArray(table, i * 4)), 'vec4');
  const means = uniformArray(library.means.map(([r, g, b]) => new Vector4(r, g, b, 0)), 'vec4');
  const [place, turn, size, tint, coat] = [0, 1, 2, 3, 4].map((i) => attribute(`row${i}`, 'vec4'));
  const turned = (v) => v.add(cross(turn.xyz, cross(turn.xyz, v).add(v.mul(turn.w))).mul(2));
  const row = int(place.w.add(0.5));
  const local = shapes.element(row.add(int(positionGeometry.x))).xyz.mul(size.xyz);
  // Divided by the size before it is turned, or a face of a stretched piece would be lit as if it lay otherwise.
  const own = normalize(shapes.element(row.add(int(positionGeometry.y)).add(CORNERS)).xyz.div(size.xyz));
  const world = place.xyz.add(turned(local));
  const sunk = (since) => vec3(0, float(1).sub(smoothstep(tint.w, tint.w.add(RISE), since)).mul(coat.w), 0);
  const at = (since) => select(since.greaterThanEqual(tint.w), world.sub(sunk(since)), vec3(0, -900, 0));
  material.positionNode = Fn((_, builder) => {
    if (builder.needsPreviousData()) positionPrevious.assign(at(strike.was));
    normalLocal.assign(turned(own));
    return at(strike.since);
  })();

  const up = abs(own.y).greaterThanEqual(max(abs(own.x), abs(own.z)));
  const side = abs(own.x).greaterThan(abs(own.z));
  const flat = select(up, local.xz, select(side, local.zy, local.xy));
  const along = select(up, vec3(1, 0, 0), select(side, vec3(0, 0, 1), vec3(1, 0, 0)));
  const across = select(up, vec3(0, 0, 1), vec3(0, 1, 0));
  const code = int(size.w.add(0.5));
  const wood = code.mod(PAINTED).equal(LOOKS.wood);
  // The boards of the picture stand upright, so their length has to be laid along v.
  const uv = varying(select(wood, flat.yx, flat).add(fract(turn.xz.mul(37.1).add(size.xz.mul(11.3))).mul(3)));
  const tangent = normalize(varying(turned(select(wood, across, along))));
  const bitangent = normalize(varying(turned(select(wood, along, across))));
  const look = varying(float(code));
  const outer = varying(positionGeometry.z);
  const high = varying(local.y.div(size.y));
  const color = varying(tint.xyz);
  const paint = varying(coat.xyz);
  const p = varying(world.sub(sunk(strike.since)));
  const n = normalize(varying(turned(own))).toVar();

  const kind = int(look.add(0.5)).toVar();
  const stuff = kind.mod(PAINTED).toVar();
  const face = step(float(PAINTED).sub(0.5), look).mul(step(0.5, outer)).toVar();
  const patches = texture(chop, uv.div(1.9)).toVar();
  // Plaster came off in patches and shows the brick under it.
  const bare = smoothstep(0.12, 0.2, patches.r.add(patches.a.mul(0.4)).sub(0.25)).mul(face).toVar();
  const plastered = face.mul(float(1).sub(bare)).toVar();
  const masonry = stuff.equal(LOOKS.masonry).or(bare.greaterThan(0.5));
  const layer = select(plastered.greaterThan(0.5), int(PLASTER), select(masonry, int(BRICK), select(stuff.equal(LOOKS.grain), int(ROCKS), select(stuff.equal(LOOKS.wood), int(PLANKS), int(PLASTER))))).toVar();
  const metres = select(masonry.and(plastered.lessThan(0.5)), float(1.9), select(stuff.equal(LOOKS.wood), float(1.8), float(1.4)));
  const tex = library.layer(layer, uv, metres);
  const grain = tex.color.div(means.element(layer).xyz).toVar();
  // Brick keeps the colours of its picture, everything else takes its own colour and only the grain of one.
  const brick = select(masonry, tex.color.mul(select(bare.greaterThan(0.5), vec3(1), color)).mul(1.15), color.mul(mix(vec3(1), grain, select(stuff.equal(LOOKS.grain), float(0.45), float(0.8)))));
  // Fresh breaks are paler than what the weather had.
  const surface = mix(brick, paint.mul(mix(vec3(1), grain, 0.8)), plastered).mul(float(1).add(float(1).sub(outer).mul(0.08))).toVar();
  const dirt = texture(chop, p.xz.div(1.7).add(p.y.mul(0.31))).toVar();
  const laid = smoothstep(0.45, 1, n.y).mul(smoothstep(-0.35, 0.45, dirt.r.add(dirt.a.mul(0.4)))).mul(0.6).add(0.14).toVar();
  const dusty = mix(surface, PALE.mul(dirt.a.mul(0.3).add(1)), laid);
  const weak = float(1).sub(laid).mul(select(plastered.greaterThan(0.5), float(0.5), float(0.9)));
  const away = p.sub(cameraPosition).length();
  const bent = normalize(n.add(tangent.mul(tex.slope.x).add(bitangent.mul(tex.slope.y)).mul(weak).mul(smoothstep(90, 25, away)))).toVar();
  // Dark where a piece meets the heap, or it looks set on top of it.
  const ao = mix(float(0.6), float(1), smoothstep(-0.45, 0.25, high)).mul(mix(float(0.75), float(1), smoothstep(-0.4, 0.6, n.y))).mul(mix(float(1), tex.ao, 0.6));
  lit(material, fields, { p, color: dusty, normal: bent, ao, rough: float(0.93) });
  return material;
}
