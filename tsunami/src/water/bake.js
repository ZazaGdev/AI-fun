import { HalfFloatType, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, StorageBufferAttribute, StorageTexture } from 'three/webgpu';
import { Fn, float, globalId, storage, textureStore, uniform, uvec2, vec2, wgslFn } from 'three/tsl';
import { randomFrom } from '../ground/noise.js';

export function tileTexture(size) {
  const made = new StorageTexture(size, size);
  made.type = HalfFloatType;
  made.format = RGBAFormat;
  made.wrapS = RepeatWrapping;
  made.wrapT = RepeatWrapping;
  made.minFilter = LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  made.anisotropy = 8;
  return made;
}

const hash = wgslFn(`
fn hash22(p: vec2f, period: f32, seed: f32) -> vec2f {
  let q = p - floor(p / period) * period;
  var h = vec2u(u32(q.x) * 1597334673u + u32(seed) * 912931u, u32(q.y) * 3812015801u + u32(seed) * 77231u);
  let n = (h.x ^ h.y) * 1597334673u;
  h = vec2u(n ^ (n >> 15u), (n * 2246822519u) ^ (n >> 13u));
  h = h * vec2u(3266489917u, 668265263u);
  h = h ^ (h >> vec2u(16u));
  return vec2f(h) / 4294967295.0;
}`);

const swirl = wgslFn(`
fn swirl(p: vec2f, period: f32, seed: f32) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var g: array<f32, 4>;
  for (var k = 0; k < 4; k++) {
    let o = vec2f(f32(k & 1), f32(k >> 1));
    let a = hash22(i + o, period, seed).x * 6.2831853;
    g[k] = dot(vec2f(cos(a), sin(a)), f - o);
  }
  return 1.5 * mix(mix(g[0], g[1], u.x), mix(g[2], g[3], u.x), u.y);
}`, [hash]);

const cells = wgslFn(`
fn cells(p: vec2f, period: f32, seed: f32) -> vec2f {
  let i = floor(p);
  let f = p - i;
  var one = 9.0;
  var two = 9.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let o = vec2f(f32(x), f32(y));
      let d = length(o + hash22(i + o, period, seed) * 0.9 + 0.05 - f);
      if (d < one) { two = one; one = d; } else if (d < two) { two = d; }
    }
  }
  return vec2f(one, two - one);
}`, [hash]);

const chop = wgslFn(`
fn chop(uv: vec2f, seed: f32) -> f32 {
  var sum = 0.0;
  var size = 1.0;
  var period = 5.0;
  let bend = vec2f(swirl(uv * 4.0, 4.0, seed + 31.0), swirl(uv * 4.0, 4.0, seed + 57.0)) * 0.05;
  for (var k = 0; k < 6; k++) {
    let n = swirl((uv + bend) * period, period, seed + f32(k));
    let ridge = 1.0 - min(1.0, abs(n) * 1.7);
    sum += size * mix(n * 0.9, ridge * ridge - 0.4, 0.6);
    size *= 0.5;
    period *= 2.0;
  }
  return sum;
}`, [swirl]);

const lace = wgslFn(`
fn lace(uv: vec2f) -> vec2f {
  let bend = vec2f(swirl(uv * 6.0, 6.0, 3.0) + 0.5 * swirl(uv * 14.0, 14.0, 4.0), swirl(uv * 6.0, 6.0, 5.0) + 0.5 * swirl(uv * 14.0, 14.0, 6.0));
  let p = uv + bend * 0.035;
  let big = cells(p * 9.0, 9.0, 11.0);
  let mid = cells(p * 23.0, 23.0, 12.0);
  let small = cells(p * 61.0, 61.0, 13.0);
  let tiny = cells((uv + bend * 0.006) * 170.0, 170.0, 14.0);
  let clump = 0.5 + 0.55 * swirl(uv * 5.0 + 0.3, 5.0, 21.0) + 0.3 * swirl(uv * 11.0, 11.0, 22.0);
  let web = max(max(1.0 - big.y * 3.4, (1.0 - mid.y * 2.6) * 0.86), (1.0 - small.y * 2.2) * 0.7);
  let value = clamp(web, 0.0, 1.0) * 0.62 + clump * 0.3 + (0.5 - tiny.x) * 0.22;
  return vec2f(clamp(value, 0.0, 1.0), clamp(1.15 - tiny.x * 1.7, 0.0, 1.0) * 0.6 + clamp(1.0 - small.x * 1.6, 0.0, 1.0) * 0.4);
}`, [swirl, cells]);

export function bakeChop(renderer, size = 1024) {
  const target = tileTexture(size);
  renderer.compute(Fn(() => {
    const uv = vec2(globalId.xy).add(0.5).div(size).toVar();
    const e = 1 / size;
    const mid = chop(uv, float(1)).toVar();
    const right = chop(uv.add(vec2(e, 0)), float(1));
    const down = chop(uv.add(vec2(0, e)), float(1));
    textureStore(target, uvec2(globalId.xy), vec2(mid, right.sub(mid).div(e)).toVec4(down.sub(mid).div(e), chop(uv.add(0.37), float(9)))).toWriteOnly();
  })().compute([size / 8, size / 8], [8, 8]));
  return target;
}

export function bakeFoam(renderer, size = 1024) {
  const target = tileTexture(size);
  renderer.compute(Fn(() => {
    const uv = vec2(globalId.xy).add(0.5).div(size).toVar();
    const e = 1 / size;
    const relief = (v) => v.x.add(v.y.mul(0.35));
    const mid = lace(uv).toVar();
    const right = lace(uv.add(vec2(e, 0))).toVar();
    const down = lace(uv.add(vec2(0, e))).toVar();
    textureStore(target, uvec2(globalId.xy), mid.toVec4(relief(right).sub(relief(mid)).div(e), relief(down).sub(relief(mid)).div(e))).toWriteOnly();
  })().compute([size / 8, size / 8], [8, 8]));
  return target;
}

const WAVES = 44;
const sumWaves = wgslFn(`
fn sumWaves(uv: vec2f, list: ptr<storage, array<vec4f>, read>, begin: i32, count: i32, time: f32, tile: f32) -> vec4f {
  var sum = vec4f(0.0);
  for (var i = begin; i < begin + count; i++) {
    let w = (*list)[i];
    let k = w.xy * 6.2831853 / tile;
    let size = length(k);
    let phase = dot(w.xy, uv) * 6.2831853 + w.w - sqrt(9.81 * size) * time;
    let s = sin(phase);
    let c = cos(phase);
    sum += vec4f(w.z * (s + 0.35 * w.z * size * (1.0 - 2.0 * c * c) * 3.0), k * w.z * c, size * size * w.z * s);
  }
  return sum;
}`);

export function createSeaTiles(renderer, tiles = [[97, 0.16, 1, 11], [17, 0.032, 2, 15]], size = 256) {
  const random = randomFrom(77);
  const list = new Float32Array(tiles.length * WAVES * 4);
  tiles.forEach(([tile, height, low, high], t) => {
    let power = 0;
    const waves = [];
    for (let i = 0; i < WAVES; i++) {
      const size = low + (high - low) * ((i + random()) / WAVES) ** 1.5;
      const turn = (random() + random() + random() - 1.5) * 1.25 + 0.35;
      const [kx, kz] = [Math.round(Math.cos(turn) * size), Math.round(Math.sin(turn) * size)];
      const k = (Math.hypot(kx, kz) || 1) * ((2 * Math.PI) / tile);
      const amount = kx || kz ? k ** -1.35 : 0;
      power += amount * amount * 0.5;
      waves.push([kx, kz, amount, random() * 6.283]);
    }
    const scale = height / Math.sqrt(power);
    waves.forEach(([kx, kz, amount, start], i) => list.set([kx, kz, amount * scale, start], (t * WAVES + i) * 4));
  });
  const waves = storage(new StorageBufferAttribute(list, 4), 'vec4', tiles.length * WAVES).toReadOnly();
  const time = uniform(0);
  const textures = tiles.map(() => tileTexture(size));
  const passes = tiles.map(([tile], t) => Fn(() => {
    const uv = vec2(globalId.xy).add(0.5).div(size);
    textureStore(textures[t], uvec2(globalId.xy), sumWaves(uv, waves, t * WAVES, WAVES, time, float(tile))).toWriteOnly();
  })().compute([size / 8, size / 8], [8, 8]));
  return {
    textures,
    sizes: tiles.map(([tile]) => tile),
    heights: tiles.map(([, height]) => height),
    update(now) {
      time.value = now + 200;
      renderer.compute(passes);
    },
  };
}
