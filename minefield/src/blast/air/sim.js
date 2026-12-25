import { Data3DTexture, HalfFloatType, LinearFilter, RGBAFormat, RepeatWrapping, Storage3DTexture, UnsignedByteType } from 'three/webgpu';
import {
  Fn, If, atomicAdd, atomicLoad, atomicStore, clamp, cross, exp, float, floor, globalId, instanceIndex, instancedArray, int, ivec3, length, max, min, mix, smoothstep, texture3D, texture3DLoad, textureStore, uint, uniform, uvec3, vec3, vec4,
} from 'three/tsl';
import { windNode } from '../../field/blades.js';
import { CELL, CELLS, ORIGIN, SIZE, STEP, fadeRate, stepsIn } from './grid.js';
import { createSource } from './source.js';

const [NX, NY, NZ] = CELLS;
const COUNT = NX * NY * NZ;
const GROUP = [4, 4, 4];
const ROUNDS = 16;
const OVER = 1.7;

const WIND_SPEED = 2.2;
const DRAG = 0.5;
const DRAG_FAST = 0.3;
const LIFT = 9;
const EARTH_WEIGHT = 3.2;
const DUST_WEIGHT = 0.25;
const SWIRL = 10;
const BREAK_UP = 8;
const FALL = 0.6;
const LANDS = 1.5;
const COOLS_IN = 1.2;
const GLOW_GOES = 0.06;
// So that even a box full of the thickest matter fits into the card's whole numbers.
const TALLY_SCALE = 512;

export function createStorage(dims) {
  const texture = new Storage3DTexture(...dims);
  Object.assign(texture, { format: RGBAFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  return texture;
}

export const overCells = (dims, body) => Fn(() => body(globalId))().compute(dims.map((n, k) => Math.ceil(n / GROUP[k])), GROUP);

function curlNoise(size = 32, cells = 5) {
  const hash = (x, y, z, salt) => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(salt, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const ease = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const potential = (salt) => (i, j, k) => {
    const p = [i, j, k].map((v) => (((v % size) + size) % size) * (cells / size));
    const [x, y, z] = p.map(Math.floor);
    const [fx, fy, fz] = p.map((v) => ease(v - Math.floor(v)));
    const at = (a, b, c) => hash((x + a) % cells, (y + b) % cells, (z + c) % cells, salt);
    const face = (c) => lerp(lerp(at(0, 0, c), at(1, 0, c), fx), lerp(at(0, 1, c), at(1, 1, c), fx), fy);
    return lerp(face(0), face(1), fz);
  };
  const [a, b, c] = [potential(3), potential(11), potential(29)];
  const data = new Uint8Array(size ** 3 * 4);
  const byte = (v) => Math.round(Math.min(1, Math.max(0, v * 2 + 0.5)) * 255);
  for (let k = 0, at = 0; k < size; k++) {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        data[at++] = byte(c(i, j + 1, k) - c(i, j - 1, k) - b(i, j, k + 1) + b(i, j, k - 1));
        data[at++] = byte(a(i, j, k + 1) - a(i, j, k - 1) - c(i + 1, j, k) + c(i - 1, j, k));
        data[at++] = byte(b(i + 1, j, k) - b(i - 1, j, k) - a(i, j + 1, k) + a(i, j - 1, k));
        data[at++] = 255;
      }
    }
  }
  const map = new Data3DTexture(data, size, size, size);
  Object.assign(map, { format: RGBAFormat, type: UnsignedByteType, magFilter: LinearFilter, minFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping, needsUpdate: true });
  return map;
}

export function createSim(renderer) {
  const source = createSource();
  const { since } = source;
  const fade = uniform(1);
  const dt = float(STEP);
  const [velA, velB, matA, matT, matB, spin] = Array.from({ length: 6 }, () => createStorage(CELLS));
  const pressure = instancedArray(COUNT, 'float');
  const wanted = instancedArray(COUNT, 'float');
  const swirls = curlNoise();

  // Because carrying matter backwards along the flow makes and loses some at every step: counted and put right.
  const tally = instancedArray(4, 'uint').toAtomic();
  const share = instancedArray(2, 'float');
  const none = Fn(() => { atomicStore(tally.element(instanceIndex), uint(0)); })().compute(4);
  const ratio = (before, after) => float(atomicLoad(tally.element(before))).div(float(atomicLoad(tally.element(after))).max(1)).clamp(0.96, 1.04);
  const weigh = Fn(() => {
    share.element(0).assign(ratio(0, 2));
    share.element(1).assign(ratio(1, 3));
  })().compute(1);
  const counted = (value) => uint(value.mul(TALLY_SCALE).add(0.5));

  const size = vec3(...CELLS);
  const last = ivec3(NX - 1, NY - 1, NZ - 1);
  const origin = vec3(...ORIGIN);
  const placeOf = (c) => origin.add(vec3(c).add(0.5).mul(CELL));
  const uvwOf = (p) => p.sub(origin).div(vec3(...SIZE));
  const sample = (map, uvw) => texture3D(map, uvw, 0);
  const load = (map, c) => texture3DLoad(map, clamp(c, ivec3(0), last));
  const put = (map, c, value) => textureStore(map, c, value).toWriteOnly();
  const index = (c) => c.x.add(c.y.mul(NX)).add(c.z.mul(NX * NY));
  const faceGap = (c) => min(min(min(c.x, int(NX - 1).sub(c.x)), min(c.z, int(NZ - 1).sub(c.z))), int(NY - 1).sub(c.y));

  const curl = overCells(CELLS, (id) => {
    const c = ivec3(id);
    const at = (x, y, z) => load(velA, c.add(ivec3(x, y, z))).xyz;
    const dx = at(1, 0, 0).sub(at(-1, 0, 0));
    const dy = at(0, 1, 0).sub(at(0, -1, 0));
    const dz = at(0, 0, 1).sub(at(0, 0, -1));
    const w = vec3(dy.z.sub(dz.y), dz.x.sub(dx.z), dx.y.sub(dy.x)).div(2 * CELL).toVar();
    put(spin, id, vec4(w, length(w)));
  });

  const move = overCells(CELLS, (id) => {
    const c = ivec3(id).toVar();
    const p = placeOf(c).toVar();
    const v0 = sample(velA, uvwOf(p)).xyz;
    const v1 = sample(velA, uvwOf(p.sub(v0.mul(STEP / 2)))).xyz;
    const from = uvwOf(p.sub(v1.mul(STEP))).toVar();
    const v = sample(velA, from).xyz.toVar();
    const m = sample(matA, from).toVar();
    const dust = m.x.add(m.y).toVar();

    v.y.addAssign(m.z.mul(LIFT).sub(min(m.y, 1.5).mul(EARTH_WEIGHT)).sub(min(m.x, 1).mul(DUST_WEIGHT)).mul(dt));

    // The wind's own clock starts with the blast, or the same second would not give the same air twice.
    const gusts = windNode(p.x, p.z, since.add(13));
    const wind = vec3(gusts.x, 0, gusts.z).mul(WIND_SPEED).mul(smoothstep(0, 1.8, p.y.sub(ORIGIN[1])).mul(0.75).add(0.25)).toVar();
    const rel = v.sub(wind).toVar();
    const still = smoothstep(0.02, 0.2, dust).oneMinus();
    v.assign(wind.add(rel.div(length(rel).mul(DRAG_FAST).add(still.mul(1.5)).add(DRAG).mul(dt).add(1))));

    const w = sample(spin, from).toVar();
    If(w.w.greaterThan(0.2), () => {
      const step = vec3(1).div(size);
      const at = (x, y, z) => sample(spin, from.add(vec3(x, y, z).mul(step))).w;
      const rise = vec3(at(1, 0, 0).sub(at(-1, 0, 0)), at(0, 1, 0).sub(at(0, -1, 0)), at(0, 0, 1).sub(at(0, 0, -1))).toVar();
      const n = rise.div(length(rise).add(1e-5));
      v.addAssign(cross(n, w.xyz).mul(CELL * SWIRL).mul(dt));
    });

    If(dust.greaterThan(0.03), () => {
      const at = p.sub(wind.mul(since));
      const coarse = sample(swirls, at.div(4.5).add(vec3(0, since.mul(-0.07), 0))).xyz.sub(0.5);
      const fine = sample(swirls, at.div(1.9).add(vec3(since.mul(0.09), since.mul(-0.2), 0.37))).xyz.sub(0.5);
      const torn = sample(swirls, at.div(0.85).add(vec3(0.61, since.mul(-0.45), since.mul(0.17)))).xyz.sub(0.5);
      v.addAssign(coarse.add(fine.mul(0.8)).add(torn.mul(0.8)).mul(min(dust, 1)).mul(BREAK_UP * 2).mul(dt));
    });

    source.velocity(p, v);

    v.assign(mix(wind, v, smoothstep(0, 6, float(faceGap(c)))));
    If(c.y.equal(0), () => { v.y.assign(max(v.y, 0)); });
    put(velB, id, vec4(v, 0));
  });

  const diverge = overCells(CELLS, (id) => {
    const c = ivec3(id).toVar();
    const at = (x, y, z) => load(velB, c.add(ivec3(x, y, z))).xyz;
    const own = at(0, 0, 0);
    const below = c.y.equal(0).select(own.y.negate(), at(0, -1, 0).y);
    const out = at(1, 0, 0).x.sub(at(-1, 0, 0).x).add(at(0, 1, 0).y.sub(below)).add(at(0, 0, 1).z.sub(at(0, 0, -1).z)).mul(0.5);
    wanted.element(index(id)).assign(out);
  });

  // Outside the sides and the top the pressure is nothing (open air), below the floor it mirrors (no way through).
  const around = (c, i) => {
    const side = (inside, offset) => inside.select(pressure.element(offset), float(0));
    const own = pressure.element(i);
    return {
      xl: side(c.x.greaterThan(0), i.sub(1)),
      xr: side(c.x.lessThan(NX - 1), i.add(1)),
      yl: c.y.greaterThan(0).select(pressure.element(i.sub(NX)), own),
      yr: side(c.y.lessThan(NY - 1), i.add(NX)),
      zl: side(c.z.greaterThan(0), i.sub(NX * NY)),
      zr: side(c.z.lessThan(NZ - 1), i.add(NX * NY)),
    };
  };

  const relax = [0, 1].map((colour) => overCells([NX / 2, NY, NZ], (id) => {
    const x = id.x.mul(2).add(id.y.add(id.z).add(colour).bitAnd(uint(1)));
    const c = uvec3(x, id.y, id.z).toVar();
    const i = index(c).toVar();
    const n = around(c, i);
    const sum = n.xl.add(n.xr).add(n.yl).add(n.yr).add(n.zl).add(n.zr);
    const own = pressure.element(i).toVar();
    pressure.element(i).assign(mix(own, sum.sub(wanted.element(i)).div(6), OVER));
  }));

  const project = overCells(CELLS, (id) => {
    const i = index(id).toVar();
    const n = around(id, i);
    const slope = vec3(n.xr.sub(n.xl), n.yr.sub(n.yl), n.zr.sub(n.zl)).mul(0.5);
    const v = load(velB, ivec3(id)).xyz.sub(slope).toVar();
    If(id.y.equal(0), () => { v.y.assign(max(v.y, 0)); });
    put(velA, id, vec4(v, 0));
  });

  const falling = (p) => vec3(0, smoothstep(0.05, 0.3, p.y.sub(ORIGIN[1])).mul(FALL), 0);

  const forward = overCells(CELLS, (id) => {
    const c = ivec3(id);
    const p = placeOf(c).toVar();
    const v = load(velA, c).xyz.toVar();
    const carried = sample(matA, uvwOf(p.sub(v.mul(STEP)))).toVar();
    carried.y.assign(sample(matA, uvwOf(p.sub(v.sub(falling(p)).mul(STEP)))).y);
    put(matT, id, carried);
  });

  const correct = overCells(CELLS, (id) => {
    const c = ivec3(id).toVar();
    const p = placeOf(c).toVar();
    const v = load(velA, c).xyz.toVar();
    const out = load(matT, c).toVar();
    const sunk = v.sub(falling(p)).toVar();
    const onward = uvwOf(p.add(v.mul(STEP))).toVar();
    If(onward.x.greaterThan(0).and(onward.x.lessThan(1)).and(onward.y.greaterThan(0)).and(onward.y.lessThan(1)).and(onward.z.greaterThan(0)).and(onward.z.lessThan(1)), () => {
      const back = sample(matT, onward).toVar();
      back.y.assign(sample(matT, uvwOf(p.add(sunk.mul(STEP)))).y);
      const error = load(matA, c).sub(back);
      const base = ivec3(floor(uvwOf(p.sub(v.mul(STEP))).mul(size).sub(0.5))).toVar();
      const lo = load(matA, base).toVar();
      const hi = lo.toVar();
      for (let k = 1; k < 8; k++) {
        const value = load(matA, base.add(ivec3(k & 1, (k >> 1) & 1, k >> 2))).toVar();
        lo.assign(min(lo, value));
        hi.assign(max(hi, value));
      }
      out.assign(clamp(out.add(error.mul(0.5)), lo, hi));
    });
    const old = load(matA, c).toVar();
    atomicAdd(tally.element(0), counted(old.x));
    atomicAdd(tally.element(1), counted(old.y));
    atomicAdd(tally.element(2), counted(out.x));
    atomicAdd(tally.element(3), counted(out.y));
    put(matB, id, out);
  });

  const feed = overCells(CELLS, (id) => {
    const c = ivec3(id).toVar();
    const p = placeOf(c).toVar();
    const m = load(matB, c).toVar();
    m.x.mulAssign(share.element(0));
    m.y.mulAssign(share.element(1));
    source.matter(p, m);
    const landed = c.y.equal(0).select(float(Math.exp(-LANDS * STEP)), float(1));
    m.assign(vec4(
      m.x.mul(fade),
      m.y.mul(fade).mul(landed),
      m.z.mul(exp(float(-STEP / COOLS_IN))),
      m.w.mul(exp(float(-STEP / GLOW_GOES))),
    ));
    put(matA, id, m.mul(smoothstep(0, 3, float(faceGap(c)).add(0.5))));
  });

  const empty = [
    overCells(CELLS, (id) => { put(velA, id, vec4(0)); }),
    overCells(CELLS, (id) => { put(velB, id, vec4(0)); }),
    overCells(CELLS, (id) => { put(spin, id, vec4(0)); }),
    overCells(CELLS, (id) => { put(matA, id, vec4(0)); }),
    overCells(CELLS, (id) => { pressure.element(index(id)).assign(0); }),
  ];

  const passes = [curl, move, diverge, ...Array.from({ length: ROUNDS }, () => relax).flat(), project, none, forward, correct, weigh, feed];
  let steps = 0;

  return {
    source,
    matter: matA,
    velocity: velA,
    get steps() { return steps; },
    step(blasts) {
      since.value = (steps + 1) * STEP;
      fade.value = Math.exp(-fadeRate(blasts[0].at + since.value - blasts[blasts.length - 1].at) * STEP);
      renderer.compute(passes);
      steps++;
    },
    ends: stepsIn,
    clear() {
      renderer.compute(empty);
      source.reset();
      steps = 0;
    },
    // Because a pipeline built at the first blast would stop the picture.
    warm() {
      renderer.compute(passes);
      this.clear();
    },
  };
}
