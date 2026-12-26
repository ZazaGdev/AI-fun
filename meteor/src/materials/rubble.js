import { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, attribute, cameraPosition, float, int, mix, normalize, positionGeometry, positionPrevious, select, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3 } from 'three/tsl';
import { RISE } from '../damage/rubble.js';
import { dusted } from './dusted.js';
import { DEBRIS_WIDE } from './debris-map.js';
import { lampLight } from './lamplight.js';
import { BRICK, CONCRETE, PLANKS, PLASTER } from './library.js';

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

function lit(material, fields, { color, normal, ao, rough }) {
  const p = varying(positionGeometry);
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
  lit(material, fields, { color: color.mul(mix(float(1), ao, 0.55)), normal: bent, ao: mix(float(1), ao, 0.8), rough: float(0.95) });
  return material;
}

export function createLumpMaterial(fields, library) {
  const material = new MeshStandardNodeMaterial();
  const { chop } = fields;
  rising(material, fields);
  const p = varying(positionGeometry);
  const n = normalize(varying(attribute('normal', 'vec3'))).toVar();
  const core = varying(attribute('core', 'vec3'));
  const paint = varying(attribute('paint', 'vec3'));
  const local = varying(attribute('local', 'vec3'));
  const code = int(local.z.add(0.5)).toVar();
  const face = step(3.5, local.z).toVar();
  const stuff = code.sub(int(face).mul(4)).toVar();
  const layer = select(face.greaterThan(0.5), int(PLASTER), select(stuff.equal(1), int(CONCRETE), select(stuff.equal(2), int(PLANKS), int(BRICK)))).toVar();
  const mean = (i) => vec3(...library.means[i]);
  const tex = library.layer(layer, local.xy.add(p.xz.mul(0.13)), 1.3);
  const base = select(face.greaterThan(0.5), mean(PLASTER), select(stuff.equal(1), mean(CONCRETE), select(stuff.equal(2), mean(PLANKS), mean(BRICK))));
  const grain = mix(vec3(1), tex.color.div(base), 0.85);
  const patches = texture(chop, p.xz.div(1.7).add(p.y.mul(0.31))).toVar();
  let color = select(face.greaterThan(0.5), paint, core).mul(grain).toVar();
  const laid = smoothstep(0.35, 0.95, n.y).mul(smoothstep(-0.55, 0.35, patches.r.add(patches.a.mul(0.4)))).mul(0.62).add(0.28).toVar();
  color = mix(color, PALE.mul(patches.a.mul(0.3).add(1)), laid).toVar();
  const slope = tex.slope.mul(float(1).sub(laid)).mul(0.9);
  const bent = normalize(n.add(vec3(slope.x, slope.y.mul(0.5), slope.y)).add(vec3(patches.a, patches.r, patches.g).mul(0.08))).toVar();
  lit(material, fields, { color, normal: bent, ao: mix(float(0.75), float(1), smoothstep(-0.4, 0.6, n.y)), rough: float(0.93) });
  return material;
}
