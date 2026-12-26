import { MeshStandardNodeMaterial, Vector4 } from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cross, float, fract, int, max, mix, normalLocal, normalize, positionGeometry, positionPrevious, select, smoothstep, step, texture, transformNormalToView, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { LOOKS, PAINTED } from '../damage/debris.js';
import { RISE } from '../damage/rubble.js';
import { CORNERS } from '../damage/shapes.js';
import { dusted } from './dusted.js';
import { DEBRIS_WIDE } from './debris-map.js';
import { lampLight } from './lamplight.js';
import { BRICK, PLANKS, PLASTER, ROCKS } from './library.js';

const PALE = vec3(0.34, 0.29, 0.225);
const TIMBER = vec3(0.2, 0.125, 0.065);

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

export function createHeapMaterial(fields, debris) {
  const material = new MeshStandardNodeMaterial();
  const { chop } = fields;
  rising(material, fields);
  const p = varying(positionGeometry);
  const smooth = normalize(varying(attribute('normal', 'vec3'))).toVar();
  const core = varying(attribute('core', 'vec3'));
  const paint = varying(attribute('paint', 'vec3'));

  const uv = p.xz.div(DEBRIS_WIDE).toVar();
  // Again, turned and finer, so that the eye finds no repeat.
  const other = vec2(uv.x.mul(0.8).sub(uv.y.mul(0.6)), uv.x.mul(0.6).add(uv.y.mul(0.8))).mul(2.7).add(0.37).toVar();
  const big = texture(debris.colors, uv).toVar();
  const small = texture(debris.colors, other).toVar();
  const patches = texture(chop, p.xz.div(5.3)).toVar();
  const fineOnTop = smoothstep(-0.12, 0.12, small.a.mul(0.9).sub(big.a).add(patches.r.mul(0.35))).toVar();
  const piece = mix(big, small, fineOnTop).toVar();
  const shapeBig = texture(debris.shapes, uv).toVar();
  const shapeSmall = texture(debris.shapes, other).toVar();
  const shape = mix(shapeBig, shapeSmall, fineOnTop).toVar();
  const tilt = mix(shapeBig.xy.sub(0.5), vec2(shapeSmall.x.sub(0.5).mul(0.8).add(shapeSmall.y.sub(0.5).mul(0.6)), shapeSmall.y.sub(0.5).mul(0.8).sub(shapeSmall.x.sub(0.5).mul(0.6))), fineOnTop).mul(-2.4).toVar();

  const dustHue = PALE.mul(patches.a.mul(0.25).add(1)).toVar();
  const rest = float(1).sub(piece.r).sub(piece.g).sub(piece.b).max(0);
  // Paint and brick lie in patches as the walls came down, not evenly mixed.
  const painted = smoothstep(-0.1, 0.45, texture(chop, p.xz.div(3.1).add(0.63)).r).toVar();
  const brickish = mix(core, paint.mul(0.9), painted.mul(0.45));
  let color = brickish.mul(piece.r).add(paint.mul(1.1).mul(piece.g)).add(TIMBER.mul(piece.b)).add(dustHue.mul(0.85).mul(rest));
  // Further apart than the picture has them, because dust and a low sun take most of the contrast again.
  color = color.mul(shape.z.mul(1.4).pow(1.7));
  const up = smoothstep(0.55, 1, smooth.y);
  const laid = smoothstep(0.4, 1, patches.a.mul(0.5).add(0.5).add(texture(chop, p.xz.div(1.3)).a.mul(0.3)).sub(piece.a.sub(0.45).mul(1.1))).mul(up.mul(0.7).add(0.3)).toVar();
  color = mix(color, dustHue, laid.mul(0.7).add(0.04)).toVar();

  const grain = texture(chop, p.xz.div(0.47)).toVar();
  const away = p.sub(cameraPosition).length();
  const close = smoothstep(120, 25, away);
  const relief = mix(float(1), float(0.45), laid).mul(close.mul(0.7).add(0.3));
  const bent = normalize(smooth.add(vec3(tilt.x, 0, tilt.y).mul(relief)).add(vec3(grain.r, 0, grain.a).mul(0.16).mul(close))).toVar();
  const ao = mix(float(1), shape.a, float(1).sub(laid.mul(0.5))).mul(mix(float(0.8), float(1), piece.a)).toVar();
  lit(material, fields, { p, color: color.mul(mix(float(1), ao, 0.55)), normal: bent, ao: mix(float(1), ao, 0.8), rough: float(0.95) });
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
  const at = (since) => {
    const k = smoothstep(tint.w, tint.w.add(RISE), since);
    return select(since.greaterThanEqual(tint.w), world.sub(vec3(0, float(1).sub(k).mul(coat.w), 0)), vec3(0, -900, 0));
  };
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
  const p = varying(world.sub(vec3(0, float(1).sub(smoothstep(tint.w, tint.w.add(RISE), strike.since)).mul(coat.w), 0)));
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
  const brick = select(masonry, tex.color.mul(select(bare.greaterThan(0.5), vec3(1), color)).mul(1.15), color.mul(mix(vec3(1), grain, select(stuff.equal(LOOKS.grain), float(0.5), float(0.8)))));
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
