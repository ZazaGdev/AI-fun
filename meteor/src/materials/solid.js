import { DoubleSide, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraPosition, float, fract, int, max, mix, normalize, positionWorld, sin, smoothstep, step, texture, transformNormalToView, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { BRICK, CONCRETE, PAVING, PLANKS, PLASTER, ROCKS, RUST, SHEET, TILES, WORN } from './library.js';
import { dusted } from './dusted.js';
import { lampLight } from './lamplight.js';
import { shaken } from './shaken.js';

// Eight numbers a row, because they reach the card as two vec4: layer, metres per tile, relief, metal, then roughness
// factor, roughness added, share of the picture, wear.
const TABLE = {
  plaster: [PLASTER, 2.4, 0.8, 0, 1, 0.05, 1, 1],
  concrete: [CONCRETE, 2.6, 0.8, 0, 1, 0, 1, 0.5],
  brick: [BRICK, 1.9, 1, 0, 1, 0.1, 1, 0],
  planks: [PLANKS, 2, 1, 0, 1, 0.05, 1, 0.5],
  siding: [PLANKS, 2.3, 0.6, 0, 1, 0.1, 0.42, 0.5],
  tilesX: [TILES, 2.5, 1.2, 0, 1, 0, 1, 0],
  tilesZ: [TILES, 2.5, 1.2, 0, 1, 0, 1, 0],
  sheetX: [SHEET, 2.7, 1.3, 0.35, 0.9, 0, 1, 0],
  sheetZ: [SHEET, 2.7, 1.3, 0.35, 0.9, 0, 1, 0],
  metal: [RUST, 2.2, 0.25, 0, 0, 0.6, 0.25, 2],
  smooth: [CONCRETE, 1.4, 0.1, 0, 0, 0.42, 0.25, 0.3],
  cloth: [PLASTER, 0.8, 0.35, 0, 0, 0.92, 0.35, 0],
  rubber: [CONCRETE, 0.9, 0.25, 0, 0, 0.85, 0.4, 0],
  chrome: [CONCRETE, 1.7, 0.03, 1, 0, 0.22, 0.1, 0.1],
  gloss: [CONCRETE, 1.4, 0.02, 0, 0, 0.14, 0.05, 0],
  paving: [PAVING, 2.2, 0.8, 0, 1, 0, 1, 0],
  dyed: [PLASTER, 0.8, 0.35, 0, 0, 0.92, 0.35, 0],
  dyedHard: [CONCRETE, 1.4, 0.1, 0, 0, 0.45, 0.25, 0.3],
  leafy: [ROCKS, 3.1, 2.6, 0, 0, 0.95, 1, 0],
  rock: [ROCKS, 3.4, 1.6, 0, 1, 0, 1, 0],
  lamp: [CONCRETE, 1.4, 0.02, 0, 0, 0.12, 0, 0],
  glow: [CONCRETE, 1.4, 0.02, 0, 0, 0.3, 0, 0],
};
// Added to a kind for surfaces inside a room whose lights are on.
export const LIT = 64;
export const KIND = Object.fromEntries(Object.keys(TABLE).map((name, i) => [name, i]));

export function createSolidMaterial(library, fields, pieces, { paint = false } = {}) {
  const material = paint ? new MeshPhysicalNodeMaterial() : new MeshStandardNodeMaterial();
  material.shadowSide = DoubleSide;
  const { chop } = fields;
  const nodes = pieces.nodes(fields.strike);
  material.positionNode = nodes.position(shaken(fields, nodes));

  const rows = Object.values(TABLE);
  const first = uniformArray(rows.flatMap((r) => r.slice(0, 4)).reduce(four, []), 'vec4');
  const second = uniformArray(rows.flatMap((r) => r.slice(4)).reduce(four, []), 'vec4');
  const means = uniformArray(library.means.map(([r, g, b]) => ({ x: r, y: g, z: b, w: 0, isVector4: true })), 'vec4');

  const look = varying(attribute('look', 'vec4'));
  const code = int(look.w.mul(255).add(0.5)).toVar();
  const indoors = step(LIT - 0.5, float(code)).toVar();
  const kind = code.sub(int(indoors).mul(LIT)).toVar();
  const [a, b] = [first.element(kind).toVar(), second.element(kind).toVar()];
  const n = normalize(nodes.normal).toVar();
  const plain = varying(attribute('normal', 'vec4').xyz);
  const face = abs(plain);
  const q = nodes.rest;
  const p = positionWorld;

  const level = step(max(face.x, face.z), face.y).toVar();
  const sideX = step(face.z, face.x).toVar();
  const wall = vec2(mix(q.x, q.z, sideX), q.y.negate());
  const swap = step(0.5, kind.equal(KIND.tilesX).or(kind.equal(KIND.sheetX)).select(1, 0)).toVar();
  const lying = mix(q.xz, q.zx, swap);
  const flat = mix(wall, lying, level).toVar();
  // The boards of the picture stand upright, those of a timber house lie.
  const isSiding = step(abs(float(kind).sub(KIND.siding)), 0.5).toVar();
  const base = library.layer(int(a.x), mix(flat, flat.yx, isSiding).add(nodes.seed.mul(3)), a.y);
  const pure = look.rgb.mul(look.rgb);
  const isGloss = step(abs(float(kind).sub(KIND.gloss)), 0.5).toVar();
  const painted = mix(vec3(1), nodes.tint, step(0.99, look.r.min(look.g).min(look.b))).mul(mix(vec3(pure.dot(vec3(0.3, 0.59, 0.11))), pure, 0.74).mul(vec3(0.9, 0.87, 0.82))).toVar();
  const grain = mix(vec3(1), base.color.div(means.element(int(a.x)).xyz), b.z);

  const wide = texture(chop, flat.div(9).add(nodes.seed)).r.mul(0.5).add(0.5).saturate().toVar();
  const fine = texture(chop, flat.div(2.1).add(0.4)).a.toVar();
  const drips = texture(chop, vec2(flat.x.div(4.3), flat.y.div(31)).add(nodes.seed)).r.mul(0.5).add(0.5).toVar();
  let color = painted.mul(grain).mul(mix(1, mix(0.78, 1.1, wide), b.z)).toVar();
  let rough = base.rough.mul(b.x).add(b.y).toVar();
  let slope = base.slope.mul(a.z).toVar();

  const isPlaster = step(abs(float(kind).sub(KIND.plaster)), 0.5);
  const isMetal = step(abs(float(kind).sub(KIND.metal)), 0.5);
  const grime = smoothstep(0.42, 0.95, drips.add(fine.mul(0.12))).mul(float(1).sub(level)).mul(b.w.min(1)).toVar();
  color = mix(color, color.mul(vec3(0.42, 0.39, 0.34)), grime.mul(0.42)).toVar();
  color = mix(color, color.mul(vec3(0.5, 0.48, 0.44)), level.mul(smoothstep(0.35, 0.75, wide.add(fine.mul(0.2)))).mul(b.w.min(1)).mul(0.8)).toVar();
  const large = texture(chop, flat.div(21).add(nodes.seed.mul(5))).a.mul(0.5).add(0.5);
  // Walls that came loose show what is behind their plaster, because the fall knocks it off.
  const knocked = nodes.soil.min(0.55).toVar();
  const torn = smoothstep(0.78, 0.81, large.add(fine.mul(0.09)).add(knocked.mul(0.42)).add(smoothstep(2.2, 0, q.y.sub(2.8)).mul(0.09))).mul(isPlaster).mul(float(1).sub(level)).toVar();
  const under = library.layer(WORN, flat, 1.85);
  const bricks = library.layer(BRICK, flat, 1.9);
  color = mix(color, mix(under.color.mul(0.75), bricks.color.mul(0.8), smoothstep(0.05, 0.3, knocked)), torn).toVar();
  slope = mix(slope, under.slope.mul(1.2), torn).toVar();
  const rust = smoothstep(0.62, 0.8, wide.mul(0.6).add(fine.mul(0.3)).add(drips.mul(0.35))).mul(isMetal).toVar();
  color = mix(color, vec3(0.13, 0.055, 0.026).mul(fine.mul(0.35).add(1)), rust).toVar();
  rough = mix(rough, 0.9, rust).toVar();

  const isPlanks = step(abs(float(kind).sub(KIND.planks)), 0.5).mul(0.4).add(isSiding).toVar();
  const board = texture(chop, vec2(flat.x.div(2.7), flat.y.div(0.17).floor().mul(0.37).add(nodes.seed))).a;
  const peeled = smoothstep(isSiding.mul(-0.12).add(0.86), isSiding.mul(-0.12).add(0.92), large.mul(0.75).add(fine.mul(0.16)).add(board.mul(0.2)).add(knocked.mul(0.3)).add(smoothstep(1.6, 0, q.y.sub(2.8)).mul(0.1))).mul(isPlanks).toVar();
  color = mix(color.mul(board.mul(isPlanks).mul(0.12).add(1)), vec3(0.17, 0.145, 0.12).mul(grain), peeled.mul(0.85)).toVar();
  rough = mix(rough, 0.92, peeled).toVar();

  // Only on roofs that came down, because the fall knocks tiles loose.
  const isTiles = step(0.5, kind.equal(KIND.tilesX).or(kind.equal(KIND.tilesZ)).select(1, 0)).mul(level).mul(step(0.05, nodes.soil)).toVar();
  const cell = flat.div(vec2(0.42, 0.33)).floor();
  const lot = fract(sin(cell.x.mul(12.99).add(cell.y.mul(78.23))).mul(43758.5));
  const thin = smoothstep(0.5, 0.72, texture(chop, flat.div(13).add(nodes.seed.mul(3))).a.mul(0.5).add(0.5).add(fine.mul(0.1)));
  const missing = step(lot, thin.mul(0.6).add(0.05)).mul(isTiles).toVar();
  const loose = step(0.93, lot).mul(isTiles);
  color = mix(color.mul(loose.mul(0.45).add(1)), vec3(0.055, 0.044, 0.033).mul(grain), missing).toVar();
  slope = mix(slope, vec2(slope.x.add(0.35), slope.y.sub(0.25)), loose).mul(float(1).sub(missing.mul(0.7))).toVar();

  const inside = smoothstep(0.35, 0.1, nodes.shade);
  const dusty = smoothstep(0.55, 1, n.y).mul(isGloss.mul(0.1).add(b.w.mul(0.1)));
  color = mix(color, vec3(0.3, 0.27, 0.22), dusty.min(0.3)).toVar();

  const got = dusted(fields, { p, n, color, rough });
  const upright = mix(vec3(slope.x, slope.y.negate(), 0), vec3(0, slope.y.negate(), slope.x), sideX);
  const bump = mix(upright, mix(vec3(slope.x, 0, slope.y), vec3(slope.y, 0, slope.x), swap), level);
  const away = p.sub(cameraPosition).length();
  // Dust fills joints and grain, so what lies under it loses its relief.
  const filled = got.dirt.mul(0.6).oneMinus().toVar();
  const bent = normalize(n.add(bump.mul(smoothstep(140, 30, away)).mul(filled)));
  const shown = got.color.mul(mix(1, base.ao, b.z.mul(0.7).mul(filled)));
  material.colorNode = shown;
  material.roughnessNode = got.rough.clamp(0.06, 1);
  material.metalnessNode = a.w.mul(float(1).sub(got.dirt)).mul(float(1).sub(rust));
  // Rooms are shaded for closed walls, so without this they stay black once those walls are torn out.
  material.aoNode = max(nodes.shade.mul(nodes.shade.mul(0.3).add(0.7)), nodes.soil.mul(nodes.shade.add(0.3)));
  const glows = step(abs(float(kind).sub(KIND.glow)), 0.5);
  const on = fields.lamps.on(p.xz);
  material.emissiveNode = shown.mul(lampLight(fields, p, n).irradiance).mul(nodes.shade)
    .add(pure.mul(glows.mul(GLOW)).add(roomLight(shown, p, n).mul(indoors)).mul(on));
  material.normalNode = transformNormalToView(bent);
  if (paint) {
    material.clearcoatNode = isGloss.mul(float(1).sub(got.dirt)).mul(0.9).mul(float(1).sub(inside));
    material.clearcoatNormalNode = transformNormalToView(n);
    material.clearcoatRoughnessNode = float(0.03).add(wide.mul(0.04));
    material.roughnessNode = mix(got.rough, max(got.rough, 0.5), isGloss).clamp(0.06, 1);
    // Without this the rough layer under the clear coat mirrors the whole sky and turns red paint pink at flat angles.
    material.specularIntensityNode = mix(1, 0.2, isGloss);
  }
  return material;
}

const GLOW = 7;
const WARM = vec3(1, 0.68, 0.4);

// Ceiling lamps on a grid, as cheap as one distance: no light source, only what their light would leave on a surface.
function roomLight(color, p, n) {
  const off = fract(p.xz.div(2.4)).sub(0.5).mul(2.4).length();
  const under = float(1).div(off.mul(off).mul(0.7).add(1));
  const ceiling = smoothstep(-0.5, -0.8, n.y);
  const fitting = ceiling.mul(smoothstep(0.24, 0.18, off)).mul(5);
  const facing = mix(float(0.55).add(n.y.max(0).mul(0.45)), float(0.45), ceiling);
  return WARM.mul(color.mul(under.mul(4).add(1.6).mul(facing)).add(fitting));
}

function four(rows, v, i) {
  if (i % 4 === 0) rows.push({ x: v, y: 0, z: 0, w: 0, isVector4: true });
  else rows.at(-1)['xyzw'[i % 4]] = v;
  return rows;
}
