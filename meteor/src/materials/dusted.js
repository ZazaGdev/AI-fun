import { HalfFloatType, LinearFilter, StorageTexture } from 'three/webgpu';
import { abs, float, max, mix, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { GRID } from '../cloud/street-map.js';
import { HIT, WALL_X } from '../ground/height.js';

export const DUST_COLOR = vec3(0.34, 0.275, 0.2);
const SCORCH_COLOR = vec3(0.018, 0.015, 0.013);
const DRY_EARTH = vec3(0.28, 0.205, 0.135);
const DAMP_EARTH = vec3(0.12, 0.082, 0.052);
const SPAN = GRID.cells * GRID.cell;

// Made before the street dust that fills it, because the materials that read it are made first.
export function createDustMap() {
  const map = new StorageTexture(GRID.cells, GRID.cells);
  Object.assign(map, { type: HalfFloatType, magFilter: LinearFilter, minFilter: LinearFilter, generateMipmaps: false });
  return { map };
}

export const dustUv = (xz) => xz.sub(vec2(GRID.x0, GRID.z0)).div(SPAN);

function thrownEarth({ chop, strike }, p) {
  const off = p.xz.sub(vec2(HIT.x, HIT.z)).toVar();
  const r = off.length().toVar();
  // Noise over the direction and not the angle, which would leave a seam where the angle turns round.
  const way = off.div(r.max(1e-3)).toVar();
  const broad = texture(chop, way.mul(0.34).add(0.13).add(r.mul(0.0006))).level(3).r.toVar();
  const narrow = texture(chop, way.mul(2.1).add(r.div(190))).level(2).toVar();
  const patches = texture(chop, p.xz.div(19).add(0.21)).toVar();
  const clods = texture(chop, p.xz.div(3.4).add(0.7)).toVar();

  const far = r.sub(broad.mul(85)).sub(narrow.a.mul(24)).toVar();
  const density = smoothstep(122, 46, far).toVar();
  const torn = patches.a.mul(0.6).add(narrow.r.mul(float(1).sub(density)).mul(0.8)).add(clods.r.mul(0.35));
  // Not in the hole, which is fresh earth of its own and would lose its layers and stones under this.
  const cover = smoothstep(-0.12, 0.18, density.mul(1.65).sub(0.9).add(torn)).mul(smoothstep(134, 96, r.sub(broad.mul(48)))).mul(smoothstep(25, 38, r));
  const arrives = r.sub(30).div(100).saturate().mul(5).add(3.4).add(narrow.a.mul(0.6));
  const laid = smoothstep(arrives.sub(0.7), arrives.add(0.9), strike.since);

  const damp = smoothstep(62, 30, r.add(patches.r.mul(12))).toVar();
  const tone = mix(DRY_EARTH, DAMP_EARTH, damp).mul(clods.a.mul(0.45).add(patches.r.mul(0.25)).add(1).max(0.45));
  return { amount: cover.mul(laid).mul(0.95).toVar(), tone, rough: mix(float(0.97), float(0.78), damp), r, patches, clods, rays: narrow.r };
}

// In drifts and bare patches, or the town would be painted in one tone.
function settledDust({ dust }, p, n, { r, patches, clods, rays }, gather) {
  // The texture ends where the grid does and would repeat its last value on and on.
  const past = max(abs(p.x.sub(HIT.x)), abs(p.z.sub(HIT.z))).sub(SPAN / 2 - 2);
  const marks = texture(dust.map, dustUv(p.xz), 0).toVar();
  const lying = smoothstep(0.1, 0.9, n.y).mul(0.75).add(0.25);
  const drifts = patches.r.mul(0.6).add(patches.a.mul(0.34)).add(clods.a.mul(0.2)).add(rays.mul(0.18)).add(1).max(0.25).toVar();
  // Otherwise the fresh earth at the hole goes pale, and dust would lie on what the sea washes.
  const dry = smoothstep(-0.15, 0.25, p.y).max(step(WALL_X, p.x));
  const fresh = smoothstep(24, 48, r).mul(0.6).add(0.4);
  const amount = marks.r.mul(gather.mul(0.22).add(1)).mul(lying).mul(drifts).mul(smoothstep(40, 0, past)).mul(dry).mul(fresh).min(0.93).toVar();
  const tone = DUST_COLOR.mul(patches.a.mul(0.22).add(clods.r.mul(0.18)).add(1).clamp(0.65, 1.4));
  return { amount, tone, burnt: marks.g };
}

// One function for ground, walls, cars and leaves, so that their dust meets at the same place.
export function dusted(fields, { p, n, color, rough, hold = 1, gather = float(0) }) {
  const earth = thrownEarth(fields, p);
  const buried = earth.amount.mul(smoothstep(0.3, 0.8, n.y)).mul(hold).toVar();
  const laid = settledDust(fields, p, n, earth, gather);
  // Less on the thrown earth, otherwise its rays are lost under one tone.
  const dirt = laid.amount.mul(buried.mul(0.3).oneMinus()).mul(hold).saturate().toVar();
  const burnt = laid.burnt.mul(hold).saturate().toVar();
  return {
    dirt, burnt,
    color: mix(mix(mix(color, earth.tone, buried), laid.tone, dirt), SCORCH_COLOR, burnt.mul(0.85)),
    rough: mix(mix(mix(rough, earth.rough, buried), float(0.95), dirt), float(0.8), burnt.mul(0.6)),
  };
}
