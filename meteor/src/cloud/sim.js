import { Data3DTexture, HalfFloatType, LinearFilter, RGBAFormat, RepeatWrapping, Storage3DTexture, UnsignedByteType, Vector3 } from 'three/webgpu';
import {
  Fn, If, clamp, cross, dot, exp, float, floor, globalId, instancedArray, int, ivec3, length, max, min, mix, normalize, smoothstep, texture3D, texture3DLoad, textureStore, uint, uniform, uvec3,
  vec2, vec3, vec4,
} from 'three/tsl';
import { HIT_POINT } from '../event/script.js';
import { ALOFT, CELLS, WIND, WIND_TOP, boxAt, sinceAt } from './grid.js';
import { cycleOf } from './flow.js';
import { createSource } from './source.js';

const [NX, NY, NZ] = CELLS;
const COUNT = NX * NY * NZ;
const GROUP = [4, 4, 4];
const ROUNDS = 8;
const OVER = 1.75;

const LIFT = 26;
const DUST_WEIGHT = 0.35;
const EARTH_WEIGHT = 1;
const SWIRL = 5;
const BREAK_UP = 9;
const SETTLE = 0.5;
const COOLS_IN = 30;
const SPINE = 0.45;

export function createStorage(dims) {
  const texture = new Storage3DTexture(...dims);
  Object.assign(texture, { format: RGBAFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  return texture;
}

export function overCells(dims, body, group = GROUP) {
  return Fn(() => body(globalId))().compute(dims.map((n, k) => Math.ceil(n / group[k])), group);
}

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

export function createSim(renderer, noise) {
  const source = createSource(noise);
  const { since, dt } = source;
  const [velA, velB, matA, matT, matB, matBefore, spin] = Array.from({ length: 7 }, () => createStorage(CELLS));
  const pressure = instancedArray(COUNT, 'float');
  const wanted = instancedArray(COUNT, 'float');
  const swirls = curlNoise();
  const HALF = CELLS.map((n) => n / 2);
  const drift = [createStorage(HALF), createStorage(HALF)];
  const carried = createStorage(HALF);
  const keep = [uniform(1), uniform(1)];

  const oldOrigin = uniform(new Vector3());
  const newOrigin = uniform(new Vector3());
  const oldCell = uniform(1.4);
  const newCell = uniform(1.4);

  const size = vec3(NX, NY, NZ);
  const last = ivec3(NX - 1, NY - 1, NZ - 1);
  const placeOf = (c) => newOrigin.add(vec3(c).add(0.5).mul(newCell));
  const oldUvw = (p) => p.sub(oldOrigin).div(size.mul(oldCell));
  const newUvw = (p) => p.sub(newOrigin).div(size.mul(newCell));
  const sample = (map, uvw) => texture3D(map, uvw, 0);
  const load = (map, c) => texture3DLoad(map, clamp(c, ivec3(0), last));
  const put = (map, c, value) => textureStore(map, c, value).toWriteOnly();
  const index = (c) => c.x.add(c.y.mul(NX)).add(c.z.mul(NX * NY));
  const faceGap = (c) => min(min(min(c.x, int(NX - 1).sub(c.x)), min(c.z, int(NZ - 1).sub(c.z))), int(NY - 1).sub(c.y));

  const windAt = (y) => mix(vec3(...WIND), vec3(...ALOFT), smoothstep(30, WIND_TOP, y.sub(HIT_POINT[1])).mul(smoothstep(4, 20, since)));

  const hold = overCells(CELLS, (id) => { put(matBefore, id, load(matA, ivec3(id))); });

  const curl = overCells(CELLS, (id) => {
    const c = ivec3(id);
    const at = (x, y, z) => load(velA, c.add(ivec3(x, y, z))).xyz;
    const dx = at(1, 0, 0).sub(at(-1, 0, 0));
    const dy = at(0, 1, 0).sub(at(0, -1, 0));
    const dz = at(0, 0, 1).sub(at(0, 0, -1));
    const w = vec3(dy.z.sub(dz.y), dz.x.sub(dx.z), dx.y.sub(dy.x)).div(oldCell.mul(2)).toVar();
    put(spin, id, vec4(w, length(w)));
  });

  const move = overCells(CELLS, (id) => {
    const c = ivec3(id).toVar();
    const p = placeOf(c).toVar();
    const v0 = sample(velA, oldUvw(p)).xyz;
    const v1 = sample(velA, oldUvw(p.sub(v0.mul(dt.mul(0.5))))).xyz;
    const from = oldUvw(p.sub(v1.mul(dt))).toVar();
    const v = sample(velA, from).xyz.toVar();
    const m = sample(matA, from).toVar();
    const dust = m.x.add(m.y).toVar();

    // Once the clods have rained out, what stays aloft is fine dust, which hardly weighs.
    const height = p.y.sub(HIT_POINT[1]).toVar();
    const lofted = smoothstep(35, 90, height).mul(smoothstep(4, 9, since)).mul(0.85).oneMinus();
    const lying = smoothstep(30, 6, height).mul(smoothstep(8, 16, since)).toVar();
    // The heat has done its work after half a minute: left on, it throws the head out into a flat plume.
    v.y.addAssign(m.z.mul(LIFT).mul(mix(float(1), float(0.2), smoothstep(12, 36, since))).sub(min(m.x.mul(DUST_WEIGHT).add(m.y.mul(EARTH_WEIGHT)), 8).mul(lofted).mul(lying.oneMinus())).mul(dt));
    // What lies on the ground must not sink on: the floor has nothing to give back, and the skirt would drain away.
    v.y.subAssign(min(v.y, 0).mul(lying).mul(dt.mul(4).min(1)));

    const wind = windAt(p.y).toVar();
    const rel = v.sub(wind).toVar();
    // Stirred for minutes in cells this wide, the old cloud would spread itself out to nothing.
    const calm = mix(float(1), float(0.45), smoothstep(40, 75, since)).toVar();
    v.assign(wind.add(rel.div(length(rel).mul(0.0045).add(mix(float(0.22), float(0.05), calm)).mul(dt).add(1))));

    const w = sample(spin, from).toVar();
    If(w.w.greaterThan(0.02), () => {
      const step = vec3(1).div(size);
      const at = (x, y, z) => sample(spin, from.add(vec3(x, y, z).mul(step))).w;
      const rise = vec3(at(1, 0, 0).sub(at(-1, 0, 0)), at(0, 1, 0).sub(at(0, -1, 0)), at(0, 0, 1).sub(at(0, 0, -1))).toVar();
      const n = rise.div(length(rise).add(1e-5));
      v.addAssign(cross(n, w.xyz).mul(oldCell).mul(SWIRL).mul(calm).mul(dt));
    });

    If(dust.greaterThan(0.05), () => {
      const at = p.sub(vec3(...WIND).mul(since)).div(newCell.mul(34));
      const coarse = sample(swirls, at.add(vec3(0, since.mul(-0.06), 0))).xyz.sub(0.5);
      const fine = sample(swirls, at.mul(2.2).add(vec3(since.mul(0.05), since.mul(-0.14), 0.37))).xyz.sub(0.5);
      const torn = mix(float(2), float(1.2), smoothstep(36, 70, since));
      v.addAssign(coarse.add(fine.mul(0.8)).mul(min(dust, 1)).mul(BREAK_UP).mul(float(1).add(m.z.mul(2))).mul(dt).mul(torn));
    });

    source.velocity(p, c, v);

    v.assign(mix(wind, v, smoothstep(0, 7, float(faceGap(c)))));
    If(c.y.equal(0), () => { v.y.assign(0); });
    put(velB, id, vec4(v, 0));
  });

  const diverge = overCells(CELLS, (id) => {
    const c = ivec3(id).toVar();
    const at = (x, y, z) => load(velB, c.add(ivec3(x, y, z))).xyz;
    const own = at(0, 0, 0);
    const down = c.y.equal(0).select(own.y.negate(), at(0, -1, 0).y);
    const out = at(1, 0, 0).x.sub(at(-1, 0, 0).x).add(at(0, 1, 0).y.sub(down)).add(at(0, 0, 1).z.sub(at(0, 0, -1).z)).mul(0.5).toVar();
    const p = placeOf(c).toVar();
    out.subAssign(source.expansion(p, sample(matA, oldUvw(p))).mul(newCell));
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
    If(id.y.equal(0), () => { v.y.assign(0); });
    put(velA, id, vec4(v, 0));
  });

  const sinking = vec3(0, SETTLE, 0);
  const HIT_POINT_NODE = vec3(...HIT_POINT);

  const forward = overCells(CELLS, (id) => {
    const c = ivec3(id);
    const v = load(velA, c).xyz.sub(sinking);
    put(matT, id, sample(matA, oldUvw(placeOf(c).sub(v.mul(dt)))));
  });

  const correct = overCells(CELLS, (id) => {
    const c = ivec3(id).toVar();
    const p = placeOf(c).toVar();
    const v = load(velA, c).xyz.sub(sinking).toVar();
    const out = load(matT, c).toVar();
    const from = oldUvw(p.sub(v.mul(dt))).toVar();
    const onward = newUvw(p.add(v.mul(dt))).toVar();
    If(onward.x.greaterThan(0).and(onward.x.lessThan(1)).and(onward.y.greaterThan(0)).and(onward.y.lessThan(1)).and(onward.z.greaterThan(0)).and(onward.z.lessThan(1)), () => {
      const error = sample(matA, oldUvw(p)).sub(sample(matT, onward));
      const base = ivec3(floor(from.mul(size).sub(0.5))).toVar();
      const lo = load(matA, base).toVar();
      const hi = lo.toVar();
      for (let k = 1; k < 8; k++) {
        const value = load(matA, base.add(ivec3(k & 1, (k >> 1) & 1, k >> 2))).toVar();
        lo.assign(min(lo, value));
        hi.assign(max(hi, value));
      }
      out.assign(clamp(out.add(error.mul(0.5)), lo, hi));
    });
    put(matB, id, out);
  });

  const feed = overCells(CELLS, (id) => {
    const c = ivec3(id).toVar();
    const p = placeOf(c).toVar();
    const m = load(matB, c).toVar();
    source.matter(p, c, m);
    const thin = float(1).sub(clamp(m.x.add(m.y), 0, 1));
    const fades = mix(float(0.0008), float(0.0085), smoothstep(62, 100, since)).add(smoothstep(180, 220, since).mul(0.014));
    // Near the ground it clears first, so that the ruined middle comes in sight.
    const height = p.y.sub(HIT_POINT[1]);
    const low = smoothstep(45, 8, height).mul(smoothstep(8, 20, since)).mul(0.012);
    const torn = texture3D(noise, p.sub(HIT_POINT_NODE).div(260).add(0.53), 0).g.sub(0.5).mul(160);
    // The stem goes from the ground up and in rags, so that it still ties the head to the town while the middle comes in sight.
    // It must stop under the head, otherwise the whole late cloud is eaten by 150 s.
    const front = since.sub(48).clamp(0, 37).mul(7).add(40).toVar();
    const rags = smoothstep(0.38, 0.62, texture3D(noise, p.sub(HIT_POINT_NODE).sub(vec3(0, since.mul(4), 0)).div(vec3(80, 170, 80)), 0).r).mul(1.7).add(0.25);
    const clearing = smoothstep(front.add(60), front.sub(60), height.add(torn)).mul(smoothstep(48, 62, since)).mul(rags).mul(0.075);
    // Layers that do not change along the wind, so that the old head parts into long thin veils and not into round spots.
    const rel = p.sub(HIT_POINT_NODE);
    const aside = dot(rel.xz, normalize(vec2(ALOFT[2], -ALOFT[0])));
    const layer = texture3D(noise, vec3(aside.div(190), height.div(75), 0.37), 0).r;
    const parted = smoothstep(0.56, 0.4, layer).mul(smoothstep(85, 120, since)).mul(0.028);
    // Spared and fed, otherwise the head hangs tied to nothing while the wind tears it.
    const unbroken = rags.sub(0.25).div(1.7).toVar();
    const spine = smoothstep(48, 18, source.offAxis(p).add(torn.mul(0.25))).mul(smoothstep(10, 45, height)).mul(smoothstep(460, 360, height))
      .mul(smoothstep(72, 80, since)).mul(smoothstep(142, 118, since)).mul(unbroken).toVar();
    const keep = exp(dt.mul(fades.add(low.add(clearing).add(parted).mul(spine.oneMinus()))).negate());
    const fed = spine.mul(SPINE).sub(m.x.add(m.y)).max(0).mul(dt.mul(0.3)).toVar();
    m.x.addAssign(fed.mul(0.4));
    m.y.addAssign(fed.mul(0.6));
    m.assign(vec4(
      m.x.mul(keep),
      m.y.mul(keep),
      m.z.mul(exp(dt.div(-COOLS_IN))),
      m.w.mul(exp(dt.mul(thin.mul(0.55).add(0.22)).negate())),
    ));
    m.assign(clamp(m, vec4(0), vec4(5, 5, 1.6, 2.8)));
    // Veils reaching a side of the box must not end in a straight cut, so that they fade round and torn, and by time and
    // not by step, or a wide margin eats whatever stands in it within seconds: the foot of the stem and the edge of the head.
    const round = length(vec3(c).xz.add(0.5).div(size.xz).mul(2).sub(1));
    const ragged = texture3D(noise, p.sub(HIT_POINT_NODE).div(170), 0).g.sub(0.5).mul(0.5);
    const rim = smoothstep(0.74, 0.96, round.add(ragged)).mul(smoothstep(40, 60, since)).mul(spine.oneMinus());
    put(matA, id, m.mul(exp(dt.mul(rim).mul(-0.7))).mul(smoothstep(2.5, 6, float(faceGap(c)).add(0.5))));
  });

  const carry = drift.flatMap((map, set) => [
    overCells(HALF, (id) => {
      const p = newOrigin.add(vec3(id).mul(2).add(1).mul(newCell)).toVar();
      const gone = sample(velA, newUvw(p)).xyz.sub(sinking).mul(dt).toVar();
      put(carried, id, vec4(sample(map, oldUvw(p.sub(gone))).xyz.add(gone).mul(keep[set]), 0));
    }),
    overCells(HALF, (id) => { put(map, id, texture3DLoad(carried, ivec3(id))); }),
  ]);

  const empty = [
    overCells(CELLS, (id) => { put(velA, id, vec4(0)); }),
    overCells(CELLS, (id) => { put(matA, id, vec4(0)); }),
    overCells(CELLS, (id) => { put(matBefore, id, vec4(0)); }),
    overCells(CELLS, (id) => { pressure.element(index(id)).assign(0); }),
    ...drift.map((map) => overCells(HALF, (id) => { put(map, id, vec4(0)); })),
  ];

  const passes = [hold, curl, move, diverge, ...Array.from({ length: ROUNDS }, () => relax).flat(), project, forward, correct, feed, ...carry];
  let steps = 0;

  function aim(step) {
    const from = boxAt(sinceAt(step));
    const to = boxAt(sinceAt(step + 1));
    oldOrigin.value.set(...from.origin);
    oldCell.value = from.cell;
    newOrigin.value.set(...to.origin);
    newCell.value = to.cell;
    source.update(step);
    keep.forEach((one, set) => { one.value = cycleOf(sinceAt(step + 1), set) === cycleOf(sinceAt(step), set) ? 1 : 0; });
  }

  return {
    matter: matA,
    // The matter one step earlier and its box: each step adds and takes away at once, so the picture has to pass from one to the other.
    before: { matter: matBefore, origin: oldOrigin, cell: oldCell, long: dt },
    velocity: velA,
    drift,
    passes: { curl, move, diverge, relax, project, forward, correct, feed },
    get steps() { return steps; },
    step() {
      aim(steps);
      renderer.compute(passes);
      steps++;
    },
    clear() {
      renderer.compute(empty);
      steps = 0;
    },
    // Every pipeline is built while loading, or the picture stops at the hit.
    warm() {
      aim(0);
      renderer.compute(passes);
      this.clear();
    },
  };
}
