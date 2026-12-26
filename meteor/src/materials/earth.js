import { DoubleSide, MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraPosition, dot, float, floor, fract, int, max, mix, normalize, positionGeometry, positionWorld, sin, smoothstep, step, texture, transformNormalToView, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { HIT, SHORE_ROAD, WALL_TOP } from '../ground/height.js';
import { dusted } from './dusted.js';
import { createFlying } from './flying.js';
import { lampLight } from './lamplight.js';
import { MUD, ROCKS } from './library.js';

const hash3 = (cell) => fract(sin(vec3(
  dot(cell, vec3(12.9898, 78.233, 37.719)), dot(cell, vec3(39.346, 11.135, 83.155)), dot(cell, vec3(73.156, 52.235, 9.151)),
)).mul(43758.5453));
const bell = (v, at, wide) => v.sub(at).div(wide).pow(2).negate().exp();
// The town's slope, because the depth below the old ground decides which layer of the soil the wall cuts through.
const oldGround = (x) => x.sub(SHORE_ROAD.to).div(300 - SHORE_ROAD.to).saturate().mul(14 - WALL_TOP).add(WALL_TOP);

function triplanar(library, index, p, w, size) {
  const [a, b, c] = [library.layer(index, p.zy, size), library.layer(index, p.xz, size), library.layer(index, p.xy, size)];
  return {
    color: a.color.mul(w.x).add(b.color.mul(w.y)).add(c.color.mul(w.z)),
    slope: vec3(0, a.slope.y, a.slope.x).mul(w.x).add(vec3(b.slope.x, 0, b.slope.y).mul(w.y)).add(vec3(c.slope.x, c.slope.y, 0).mul(w.z)),
    ao: a.ao.mul(w.x).add(b.ao.mul(w.y)).add(c.ao.mul(w.z)),
  };
}

const weights = (n) => {
  const w = abs(n).pow(4).toVar();
  return w.div(w.x.add(w.y).add(w.z));
};

// Stones as lumps in a grid of cells that the surface cuts, because that needs one look and leaves no seam on any slope.
function stones(p, size, share, warp, gone) {
  const q = p.div(size).toVar();
  const cell = floor(q).toVar();
  const lot = hash3(cell).toVar();
  const from = q.sub(cell.add(0.5).add(lot.sub(0.5).mul(0.4))).add(warp).toVar();
  const radius = lot.x.mul(0.2).add(0.17);
  // Between flat faces at angles that differ from stone to stone, because a plain distance draws every stone round.
  const lean = lot.sub(0.5).mul(2);
  const faces = max(max(abs(dot(from, normalize(vec3(1, lean.x, 0.3)))), abs(dot(from, normalize(vec3(lean.y, 1, -0.4))))), abs(dot(from, normalize(vec3(-0.35, lean.z, 1))))).toVar();
  const far = max(faces.mul(1.2), from.length().mul(0.8));
  const there = smoothstep(radius, radius.mul(0.45), far).mul(step(lot.y, share)).mul(smoothstep(gone, gone * 0.35, p.sub(cameraPosition).length())).toVar();
  return { there, out: from.div(radius).mul(there), tone: lot.z };
}

/** Light thrown back by the lit landward wall onto what faces it, because without it the hole is black. */
function bounced(color, n, h) {
  const inside = smoothstep(-0.3, -5, h);
  return color.mul(vec3(1, 0.68, 0.47)).mul(inside.mul(max(0, n.x).mul(0.55).add(max(0, n.y).mul(0.3)).add(0.2))).mul(1.25);
}

export function freshEarth(library, fields, p, geometryNormal) {
  const { chop, strike } = fields;
  const n = normalize(geometryNormal).toVar();
  const w = weights(n);
  const off = p.xz.sub(vec2(HIT.x, HIT.z)).toVar();
  const r = off.length().toVar();
  const h = p.y.sub(oldGround(p.x)).toVar();
  const steep = smoothstep(0.93, 0.7, n.y).toVar();
  const broad = texture(chop, p.xz.add(p.y.mul(0.7)).div(27)).r.toVar();
  const mid = texture(chop, p.xz.add(p.y.mul(1.3)).div(7.3)).a.toVar();
  const fine = texture(chop, p.xz.add(p.y.mul(1.1)).div(2.1)).r.toVar();

  const mud = triplanar(library, MUD, p, w, 3.1);
  const rock = triplanar(library, ROCKS, p, w, 6.7);
  const detail = mud.color.div(vec3(...library.means[MUD].map((v) => Math.max(v, 0.01)))).clamp(0.45, 1.8);
  let color = mix(vec3(0.1, 0.069, 0.045), vec3(0.2, 0.142, 0.09), smoothstep(-0.25, 0.45, broad.add(mid.mul(0.6)))).toVar();
  color = mix(color, vec3(0.062, 0.043, 0.03), smoothstep(0.05, 0.5, mid.negate().add(fine.mul(0.3))).mul(0.85)).toVar();

  // Wavy and torn, because even bands read as paint and not as soil.
  const depth = h.negate().add(broad.mul(1.1)).add(fine.mul(0.25)).toVar();
  const torn = smoothstep(-0.45, 0.15, mid.add(fine.mul(0.4)));
  const cut = steep.mul(torn);
  color = mix(color, vec3(0.27, 0.185, 0.1), bell(depth, 1.5, 0.55).mul(cut)).toVar();
  color = mix(color, vec3(0.21, 0.195, 0.165), bell(depth, 4.3, 0.5).mul(cut)).toVar();
  color = mix(color, vec3(0.175, 0.098, 0.056), bell(depth, 6.6, 0.4).mul(cut)).toVar();

  const bent = vec3(fine, mid, broad.sub(fine)).mul(0.32).toVar();
  const big = stones(p, 1.15, float(0.2), bent, 600);
  const small = stones(p.add(31.7), 0.37, float(0.2).add(mid.mul(0.2)), bent.zxy, 130);
  color = color.mul(detail).toVar();
  // Toned from the soil round them and not on their own, because pale ones read as dots painted on it.
  color = mix(color, mix(color.mul(1.25), vec3(0.2, 0.17, 0.13).mul(rock.color.g.mul(2.4).add(0.55)), big.tone), big.there.mul(0.85)).toVar();
  color = mix(color, color.mul(small.tone.mul(1.1).add(0.75)), small.there.mul(float(1).sub(big.there))).toVar();

  const floorOf = smoothstep(-7.5, -10, h).toVar();
  const crack = smoothstep(0.06, 0.0, abs(texture(chop, p.xz.div(3.7)).a.add(fine.mul(0.05)))).mul(smoothstep(-0.05, 0.3, texture(chop, p.xz.div(11).add(0.4)).r)).toVar();
  const heat = smoothstep(1, 2.5, strike.since).mul(smoothstep(40, 9, strike.since));
  const flicker = sin(strike.since.mul(5.3).add(mid.mul(21))).mul(0.25).add(0.75);
  const glow = vec3(1, 0.23, 0.035).mul(crack.mul(floorOf).mul(heat).mul(flicker).mul(9));

  const bumped = normalize(n
    .add(mud.slope.mul(1.1)).add(rock.slope.mul(1.2))
    .add(big.out.mul(0.9)).add(small.out.mul(0.6))
    .add(vec3(fine.mul(0.25), 0, mid.mul(0.25))));
  const ao = mix(float(1), 0.72, smoothstep(0.5, -10, h)).mul(mix(1, mud.ao, 0.55)).mul(float(1).sub(crack.mul(floorOf).mul(0.5)));
  const bounce = bounced(color.mul(mud.ao.mul(0.5).add(0.5)), bumped, h);

  const ragged = r.add(broad.mul(7)).add(mid.mul(3));
  const weight = max(max(smoothstep(37, 31.5, ragged), steep), smoothstep(0.15, 0.55, mid.add(fine.mul(0.5))).mul(smoothstep(45, 34, ragged))).mul(smoothstep(45.6, 42, r));
  return {
    weight: weight.toVar(), color, normal: bumped, ao, glow: glow.add(bounce),
    rough: mix(float(0.93), float(0.62), smoothstep(0.1, 0.5, mid.negate()).mul(floorOf.oneMinus())),
  };
}

export function createEjectaMaterial(library, fields) {
  const material = new MeshStandardNodeMaterial();
  material.side = DoubleSide;
  const { strike, chop } = fields;
  const tone = varying(attribute('tone', 'vec4'));
  const p = positionWorld;
  const flying = createFlying(strike);
  material.positionNode = flying.position;
  // Of the piece as it lies, or its picture would swim over it as it tumbles.
  const lain = varying(positionGeometry);
  // The library's own layer number, so that each stone and slab takes the picture of what it is made of.
  const layer = int(tone.w.add(0.5)).toVar();
  const means = uniformArray(library.means.map(vec3Of), 'vec3').element(layer);
  const still = normalize(varying(attribute('normal', 'vec3'))).toVar();
  const seen = triplanar(library, layer, lain, weights(still), 1.9);
  const fine = texture(chop, lain.xz.add(lain.y).div(1.7)).r.toVar();
  const detail = seen.color.div(means).clamp(0.4, 2);
  const color = tone.rgb.mul(mix(vec3(1), detail, 0.8)).mul(fine.mul(0.3).add(1));
  const n = normalize(flying.turned(still)).toVar();
  // Or a stone in the air would wear the dust of the street far below it.
  const got = dusted(fields, { p, n, color, rough: float(0.92), hold: flying.down.mul(0.55) });
  const bumped = normalize(flying.turned(normalize(still.add(seen.slope.mul(1.1)))));
  material.colorNode = got.color;
  material.roughnessNode = got.rough;
  material.metalnessNode = float(0);
  const h = p.y.sub(oldGround(p.x));
  material.aoNode = mix(float(1), seen.ao, 0.7).mul(mix(float(1), 0.72, smoothstep(0, -10, h)));
  material.normalNode = transformNormalToView(bumped);
  material.emissiveNode = got.color.mul(lampLight(fields, p, bumped).irradiance).add(bounced(got.color, bumped, h));
  return material;
}

const vec3Of = ([x, y, z]) => ({ x: Math.max(x, 0.01), y: Math.max(y, 0.01), z: Math.max(z, 0.01), isVector3: true });
