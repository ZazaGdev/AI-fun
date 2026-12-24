import { StorageBufferAttribute } from 'three/webgpu';
import {
  Fn, If, float, globalId, instanceIndex, int, ivec2, select, sin, smoothstep, sqrt, storage, uniform, uniformArray, vec4, wgslFn,
} from 'three/tsl';
import { GRAVITY, STEP, SWELL, incoming } from '../event/script.js';

export const SUBSTEPS = 2;
const WORK = 8;

const faceFlux = wgslFn(`
fn faceFlux(a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> vec4f {
  const G = 9.81;
  const DRY = 0.002;
  let ua = select(vec2f(0.0), a.yz / max(a.x, DRY), a.x > DRY);
  let ub = select(vec2f(0.0), b.yz / max(b.x, DRY), b.x > DRY);
  let uc = select(vec2f(0.0), c.yz / max(c.x, DRY), c.x > DRY);
  let ud = select(vec2f(0.0), d.yz / max(d.x, DRY), d.x > DRY);
  let pa = vec4f(a.x, a.x + a.w, ua);
  let pb = vec4f(b.x, b.x + b.w, ub);
  let pc = vec4f(c.x, c.x + c.w, uc);
  let pd = vec4f(d.x, d.x + d.w, ud);
  var l = pb;
  var r = pc;
  if (b.x > DRY && c.x > DRY) {
    let m = pc - pb;
    if (a.x > DRY) {
      let s = pb - pa;
      l = pb + 0.5 * select(vec4f(0.0), sign(m) * min(abs(m), abs(s)), m * s > vec4f(0.0));
    }
    if (d.x > DRY) {
      let s = pd - pc;
      r = pc - 0.5 * select(vec4f(0.0), sign(m) * min(abs(m), abs(s)), m * s > vec4f(0.0));
    }
  }
  let zl = l.y - l.x;
  let zr = r.y - r.x;
  let top = max(zl, zr);
  let hl = max(0.0, l.y - top);
  let hr = max(0.0, r.y - top);
  var mass = 0.0;
  var push = 0.0;
  if (hl > 1e-6 || hr > 1e-6) {
    let cl = sqrt(G * hl);
    let cr = sqrt(G * hr);
    let us = 0.5 * (l.z + r.z) + cl - cr;
    let cs = max(0.0, 0.5 * (cl + cr) + 0.25 * (l.z - r.z));
    var sl = min(l.z - cl, us - cs);
    var sr = max(r.z + cr, us + cs);
    if (hl < 1e-6) { sl = r.z - 2.0 * cr; }
    if (hr < 1e-6) { sr = l.z + 2.0 * cl; }
    let fl = vec2f(hl * l.z, hl * l.z * l.z + 0.5 * G * hl * hl);
    let fr = vec2f(hr * r.z, hr * r.z * r.z + 0.5 * G * hr * hr);
    var f = fl;
    if (sr <= 0.0) { f = fr; }
    else if (sl < 0.0) { f = (sr * fl - sl * fr + sl * sr * vec2f(hr - hl, hr * r.z - hl * l.z)) / (sr - sl); }
    mass = f.x;
    push = f.y;
  }
  let before = push + 0.5 * G * (l.x * l.x - hl * hl) + G * b.x * (zl - b.w);
  let behind = push + 0.5 * G * (r.x * r.x - hr * hr) + G * c.x * (zr - c.w);
  return vec4f(mass, before, behind, mass * select(r.w, l.w, mass > 0.0));
}`);

const settle = wgslFn(`
fn settle(s: vec3f, z: f32, dt: f32, rough: f32) -> vec4f {
  let h = max(s.x, 0.0);
  if (h < 0.002) { return vec4f(h, 0.0, 0.0, z); }
  var u = s.yz / h;
  let fast = length(u);
  let drag = 1.0 + dt * 9.81 * rough * rough * fast / pow(max(h, 0.02), 1.3333);
  u = u / drag * min(1.0, 24.0 / max(fast / drag, 0.001));
  return vec4f(h, u * h, z);
}`);

/**
 * Shallow water on the graphics card.
 * `sea`: the left edge follows the script, otherwise it is closed. `open`: water leaves through the edges along x.
 * `held`: more friction where a cell became wet less than `seconds` ago, `share(x)` of it, because a front pushes rubbish along.
 */
export function createSolver(renderer, { nx, nz, dx, x0 = 0, z0 = 0, start, sea = false, open = false, rough = () => float(0), held = null, substepsAt = () => SUBSTEPS }) {
  const cells = nx * nz;
  if (start.length !== cells * 4) throw new Error(`The solver got ${start.length} start values for ${cells} cells: pass depth, two momenta and ground height for each cell.`);
  const buffer = (array) => new StorageBufferAttribute(array, 4);
  const attributes = {
    state: buffer(start), half: buffer(new Float32Array(cells * 4)), first: buffer(start.slice()),
    faceX: buffer(new Float32Array((nx + 1) * nz * 4)), faceZ: buffer(new Float32Array(nx * (nz + 1) * 4)),
    edge: new StorageBufferAttribute(new Float32Array(2 * (nx + nz)), 1),
  };
  const node = (key, type = 'vec4') => storage(attributes[key], type, attributes[key].count);
  const [state, half, first, faceX, faceZ] = ['state', 'half', 'first', 'faceX', 'faceZ'].map((key) => node(key));
  const edge = node('edge', 'float');
  if (held) attributes.wetFor = new StorageBufferAttribute(new Float32Array(cells), 1);
  const wetFor = held && node('wetFor', 'float');

  const dt = uniform(STEP / SUBSTEPS);
  const wave = uniform(0);
  const swell = uniformArray(SWELL.map(() => 0), 'float');
  const depthAtEdge = Math.max(0.1, -start[3]);

  const at = (i, j) => j.mul(nx).add(i);
  const deepC = Math.sqrt(GRAVITY * depthAtEdge);

  const read = (source, i, j) => {
    const inside = source.element(at(i.clamp(0, nx - 1), j.clamp(0, nz - 1))).toVar();
    if (open) return inside;
    return select(j.lessThan(0).or(j.greaterThanEqual(nz)), inside.mul(vec4(1, 1, -1, 1)), inside);
  };

  const ghost = Fn(([inside, j]) => {
    if (!sea) return inside.mul(vec4(1, -1, 1, 1));
    const z = float(j).add(0.5).mul(dx).add(z0);
    // Uneven along the shore, because a wave of one height everywhere looks made by a machine.
    let level = wave.add(wave.max(0).mul(sin(z.div(41).add(1)).mul(0.09).add(sin(z.div(17).add(2.4)).mul(0.05))));
    SWELL.forEach(([a, , along], i) => { level = level.add(sin(z.mul((2 * Math.PI) / along).add(swell.element(i))).mul(a)); });
    const c = sqrt(level.add(depthAtEdge).max(0.05).mul(GRAVITY));
    const inward = c.mul(4).sub(2 * deepC);
    const outward = inside.y.div(inside.x.max(0.05)).sub(sqrt(inside.x.mul(GRAVITY)).mul(2));
    const cb = inward.sub(outward).mul(0.25).max(0);
    const h = cb.mul(cb).div(GRAVITY);
    return vec4(h, h.mul(inward.add(outward).mul(0.5)), 0, inside.w);
  });

  const flux = (source) => {
    const alongX = Fn(() => {
      const i = int(globalId.x);
      const j = int(globalId.y);
      If(i.lessThanEqual(nx).and(j.lessThan(nz)), () => {
        const a = read(source, i.sub(2), j).toVar();
        const b = read(source, i.sub(1), j).toVar();
        const c = read(source, i, j).toVar();
        const d = read(source, i.add(1), j).toVar();
        If(i.equal(0), () => { b.assign(ghost(c, j)); a.assign(b); });
        If(i.equal(1), () => { a.assign(b); });
        If(i.equal(nx), () => { c.assign(b.mul(vec4(1, -1, 1, 1))); d.assign(c); });
        faceX.element(j.mul(nx + 1).add(i)).assign(faceFlux(a, b, c, d));
      });
    })().compute([Math.ceil((nx + 1) / WORK), Math.ceil(nz / WORK)], [WORK, WORK]);
    const alongZ = Fn(() => {
      const i = int(globalId.x);
      const j = int(globalId.y);
      If(i.lessThan(nx).and(j.lessThanEqual(nz)), () => {
        const [a, b, c, d] = [-2, -1, 0, 1].map((k) => read(source, i, j.add(k)).xzyw);
        faceZ.element(j.mul(nx).add(i)).assign(faceFlux(a, b, c, d));
      });
    })().compute([Math.ceil(nx / WORK), Math.ceil((nz + 1) / WORK)], [WORK, WORK]);
    return [alongX, alongZ];
  };

  const advance = (last) => Fn(() => {
    const i = int(globalId.x);
    const j = int(globalId.y);
    If(i.lessThan(nx).and(j.lessThan(nz)), () => {
      const index = at(i, j);
      const west = faceX.element(j.mul(nx + 1).add(i));
      const east = faceX.element(j.mul(nx + 1).add(i).add(1));
      const north = faceZ.element(index);
      const south = faceZ.element(index.add(nx));
      const change = vec4(
        west.x.sub(east.x).add(north.x).sub(south.x),
        west.z.sub(east.y).add(north.w).sub(south.w),
        west.w.sub(east.w).add(north.z).sub(south.y),
        0,
      ).xyz.mul(dt.div(dx));
      const old = state.element(index).toVar();
      const x = float(i).add(0.5).mul(dx).add(x0);
      let roughness = rough(x, float(j).add(0.5).mul(dx).add(z0), ivec2(i, j));
      if (held) roughness = roughness.add(smoothstep(held.seconds, 0, wetFor.element(index)).mul(held.share(x)).mul(held.rough));
      if (last) {
        const middle = half.element(index);
        const next = settle(old.xyz.add(middle.xyz).add(change).mul(0.5), old.w, dt, roughness).toVar();
        state.element(index).assign(next);
        if (held) wetFor.element(index).assign(select(next.x.greaterThan(0.05), wetFor.element(index).add(dt), 0));
      } else half.element(index).assign(settle(old.xyz.add(change), old.w, dt, roughness));
    });
  })().compute([Math.ceil(nx / WORK), Math.ceil(nz / WORK)], [WORK, WORK]);

  // What crosses the four edges is added up, so that a check can compare it with the water inside.
  const tally = Fn(() => {
    const k = int(instanceIndex);
    const passed = float(0).toVar();
    If(k.lessThan(nz), () => { passed.assign(faceX.element(k.mul(nx + 1)).x); })
      .ElseIf(k.lessThan(2 * nz), () => { passed.assign(faceX.element(k.sub(nz).mul(nx + 1).add(nx)).x.negate()); })
      .ElseIf(k.lessThan(2 * nz + nx), () => { passed.assign(faceZ.element(k.sub(2 * nz)).x); })
      .Else(() => { passed.assign(faceZ.element(k.sub(2 * nz + nx).add(nx * nz)).x.negate()); });
    edge.element(k).addAssign(passed.mul(dt).mul(0.5 * dx));
  })().compute(2 * (nx + nz));

  const substep = [...flux(state), tally, advance(false), ...flux(half), tally, advance(true)];

  const copy = (from, to) => Fn(() => { to.element(instanceIndex).assign(from.element(instanceIndex)); })().compute(cells);
  const keepFirst = copy(state, first);
  const backToFirst = copy(first, state);
  const clearEdge = Fn(() => { edge.element(instanceIndex).assign(0); })().compute(2 * (nx + nz));
  const allDry = held ? [Fn(() => { wetFor.element(instanceIndex).assign(0); })().compute(cells)] : [];

  return {
    nx, nz, dx, x0, z0, state, wetFor, attributes,
    step(time) {
      const substeps = substepsAt(time);
      dt.value = STEP / substeps;
      for (let s = 0; s < substeps; s++) {
        const now = time + (s + 0.5) * (STEP / substeps);
        wave.value = sea ? incoming(now) : 0;
        SWELL.forEach(([, period, , begin], i) => { swell.array[i] = (2 * Math.PI * (now % (period * 100))) / period + begin; });
        renderer.compute(substep);
      }
    },
    keepFirst: () => renderer.compute([keepFirst, clearEdge]),
    restart: () => renderer.compute([backToFirst, clearEdge, ...allDry]),
  };
}
