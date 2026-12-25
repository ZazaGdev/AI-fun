import { DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, NearestFilter, RGBAFormat, StorageTexture, Vector3 } from 'three/webgpu';
import {
  If, abs, atan, clamp, dot, exp, float, floor, fract, globalId, instancedArray, int, ivec2, length, max, min, mix, select, smoothstep, sqrt, textureLoad, textureStore, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { HIT_AT } from '../event/script.js';
import { HIT } from '../ground/height.js';
import { overCells } from './sim.js';
import { BURST, FEED, FOOT, GRID, LAID, drizzleAt, feedAt, feedTable, landMap, openShares } from './street-map.js';
import { setAt, sinceAtStep } from './street-phase.js';

const N = GRID.cells;
const DX = GRID.cell;
const COUNT = N * N;
const COARSE = 32;
const BLOCK = N / COARSE;
const MARGIN = BLOCK / 2;
const WIDE = 12;

const HEAVY = 4.5;
const SPREADS = 0.6;
const TAKES_IN = 0.036;
const ROUGH = 0.015;
const SLOWS = 0.045;
const DOWNHILL = 4;
const SETTLES = 0.02;
const DRAG = 0.5;
const NARROWEST = 0.25;
const DEEPEST = 20;
const FASTEST = 40;
const DRY = 0.02;
const WIND = [1.2, 0.4];
const GROUP = [8, 8, 1];
const TAU = Math.PI * 2;
// The dust on the ground is laid anew every so many steps, and by step number so that it is the same however the steps were batched.
const LAY_EVERY = 8;
const SOAKS = 2.5;
const CORNERS = 0.2;
const REACH = 4;
const THIN = 0.3;
const DEEP_OWN = 1.5;
const SIDE = [0.3, 0.95];

const dataMap = (data, type, filter, wide = N, high = N) => {
  const made = new DataTexture(data, wide, high, RGBAFormat, type);
  Object.assign(made, { magFilter: filter, minFilter: filter, generateMipmaps: false, needsUpdate: true });
  return made;
};

const storage = (size) => Object.assign(new StorageTexture(size, size), { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });

export function createStreet(renderer, boxes, sun, settled) {
  const shares = dataMap(openShares(boxes), FloatType, NearestFilter);
  const floorData = landMap(boxes, sun);
  const land = dataMap(Uint16Array.from(floorData, (v) => DataUtils.toHalfFloat(v)), HalfFloatType, LinearFilter);
  const table = feedTable();
  const feeds = dataMap(table, FloatType, NearestFilter, table.length / 4, 1);

  const [stateA, stateB, driftA, driftB] = Array.from({ length: 4 }, () => instancedArray(COUNT, 'vec4'));
  const fallen = instancedArray(COUNT, 'float');
  const cover = instancedArray(COUNT, 'float');
  const spreadMoved = instancedArray(COUNT, 'vec4');
  const spreadWeight = instancedArray(COUNT, 'vec2');
  const map = storage(N);
  const carried = storage(N);
  const coarse = storage(COARSE);

  const since = uniform(0);
  const dt = uniform(1 / 60);
  const span = uniform(1 / 30);
  const burst = uniform(0);
  const foot = uniform(0);
  const keep = uniform(new Vector3(1, 1, 0));
  const drizzle = uniform(0);

  const last = ivec2(N - 1);
  const indexOf = (c) => c.y.mul(N).add(c.x);
  const read = (buffer, c) => buffer.element(indexOf(clamp(c, ivec2(0), last)));
  const shareAt = (c) => textureLoad(shares, clamp(c, ivec2(0), last));
  const floorOf = (c) => textureLoad(land, clamp(c, ivec2(0), last)).r;

  const primOf = (s) => {
    const h = s.x.toVar();
    const wet = h.greaterThan(DRY).toVar();
    const v = select(wet, s.yz.div(h.max(DRY)), vec2(0)).toVar();
    const speed = length(v).toVar();
    const held = v.mul(min(float(1), float(FASTEST).div(speed.max(1e-3))));
    return vec4(select(wet, h, float(0)), held, select(wet, clamp(s.w.div(h.max(DRY)), 0, 1), float(0))).toVar();
  };

  const weightOf = (c) => c.mul(HEAVY).add(SPREADS);

  // HLL: it lets the front run over dry ground and never makes a height below nothing.
  const flux = (left, right, alongX) => {
    const hL = left.x, hR = right.x;
    const [unL, utL] = alongX ? [left.y, left.z] : [left.z, left.y];
    const [unR, utR] = alongX ? [right.y, right.z] : [right.z, right.y];
    const gL = weightOf(left.w).toVar(), gR = weightOf(right.w).toVar();
    const aL = sqrt(gL.mul(hL)).toVar(), aR = sqrt(gR.mul(hR)).toVar();
    const sL = select(hL.lessThan(DRY), unR.sub(aR.mul(2)), min(unL.sub(aL), unR.sub(aR))).min(0).toVar();
    const sR = select(hR.lessThan(DRY), unL.add(aL.mul(2)), max(unL.add(aL), unR.add(aR))).max(0).toVar();
    const mL = hL.mul(unL).toVar(), mR = hR.mul(unR).toVar();
    const all = sL.mul(sR).toVar();
    const over = float(1).div(sR.sub(sL).add(1e-6)).toVar();
    const blend = (fL, fR, uL, uR) => sR.mul(fL).sub(sL.mul(fR)).add(all.mul(uR.sub(uL))).mul(over);
    return vec4(
      blend(mL, mR, hL, hR),
      blend(mL.mul(unL).add(gL.mul(hL).mul(hL).mul(0.5)), mR.mul(unR).add(gR.mul(hR).mul(hR).mul(0.5)), mL, mR),
      blend(mL.mul(utL), mR.mul(utR), hL.mul(utL), hR.mul(utR)),
      blend(mL.mul(left.w), mR.mul(right.w), hL.mul(left.w), hR.mul(right.w)),
    ).toVar();
  };

  const spill = (height, roof) => select(roof.greaterThan(0), smoothstep(roof, roof.add(4), height).mul(0.5), float(0));

  const flow = (from, to) => overCells([N, N, 1], () => {
    const c = ivec2(globalId.xy).toVar();
    const i = indexOf(c).toVar();
    const own = primOf(from.element(i));
    const [east, west, south, north] = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => primOf(read(from, c.add(ivec2(x, y)))));
    const rel = vec2(c).add(0.5).mul(DX).add(vec2(GRID.x0 - HIT.x, GRID.z0 - HIT.z)).toVar();
    const r = length(rel).toVar();
    const feeding = burst.add(foot).greaterThan(0).and(r.greaterThan(FEED.inner)).and(r.lessThan(FEED.outer)).toVar();
    const near = max(max(own.x, east.x), max(max(west.x, south.x), north.x));
    const out = vec4(0).toVar();
    If(near.greaterThan(DRY).or(feeding), () => {
      const share = shareAt(c).toVar();
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => shareAt(c.add(ivec2(x, y))).toVar());
      const inside = [c.x.lessThan(N - 1), c.x.greaterThan(0), c.y.lessThan(N - 1), c.y.greaterThan(0)];
      const bare = [share.x, beside[1].x, share.y, beside[3].y];
      const open = [east, west, south, north].map((other, k) => {
        const psi = select(inside[k], bare[k], float(1)).toVar();
        return psi.add(psi.oneMinus().mul(spill(max(own.x, other.x), max(share.w, beside[k].w)))).toVar();
      });
      const phi = max(max(max(open[0], open[1]), max(open[2], open[3])), max(share.z.add(share.z.oneMinus().mul(spill(own.x, share.w))), NARROWEST)).toVar();

      const [h, u, v, load] = [own.x, own.y, own.z, own.w];
      const pressure = weightOf(load).mul(h).mul(h).mul(0.5).toVar();
      const sound = sqrt(weightOf(load).mul(h)).toVar();
      const wall = (toward) => {
        const into = toward.max(0).toVar();
        return pressure.add(h.mul(into).mul(into.add(sound)));
      };

      const fe = flux(own, east, true);
      const fw = flux(west, own, true);
      const fs = flux(own, south, false);
      const fn = flux(north, own, false);
      const through = (k, f) => open[k].mul(f);
      const shut = (k, toward) => phi.sub(open[k]).mul(wall(toward));

      const dh = through(0, fe.x).sub(through(1, fw.x)).add(through(2, fs.x)).sub(through(3, fn.x));
      const dx = through(0, fe.y).add(shut(0, u)).sub(through(1, fw.y).add(shut(1, u.negate()))).add(through(2, fs.z)).sub(through(3, fn.z));
      const dz = through(2, fs.y).add(shut(2, v)).sub(through(3, fn.y).add(shut(3, v.negate()))).add(through(0, fe.z)).sub(through(1, fw.z));
      const dc = through(0, fe.w).sub(through(1, fw.w)).add(through(2, fs.w)).sub(through(3, fn.w));

      const by = dt.div(float(DX).mul(phi)).toVar();
      const before = from.element(i).toVar();
      const height = before.x.sub(by.mul(dh)).max(0).toVar();
      const momentum = before.yz.sub(by.mul(vec2(dx, dz))).toVar();
      const pure = before.w.sub(by.mul(dc)).max(0).toVar();

      const wet = height.greaterThan(DRY).toVar();
      const velocity = select(wet, momentum.div(height.max(DRY)), vec2(0)).toVar();
      velocity.mulAssign(min(float(1), float(FASTEST).div(length(velocity).max(1e-3))));
      const dense = select(wet, clamp(pure.div(height.max(DRY)), 0, 1), float(0)).toVar();

      If(wet, () => {
        const slope = vec2(floorOf(c.add(ivec2(1, 0))).sub(floorOf(c.sub(ivec2(1, 0)))), floorOf(c.add(ivec2(0, 1))).sub(floorOf(c.sub(ivec2(0, 1))))).div(DX * 2);
        velocity.subAssign(slope.mul(dense).mul(DOWNHILL).mul(dt));

        const speed = length(velocity).toVar();
        // Without the slow rise the standing haze would stay below the roofs, and the town would look clear again at once.
        const still = smoothstep(9, 24, since).mul(0.36).mul(smoothstep(15, 10, height)).mul(smoothstep(0.3, 1.5, height));
        const grow = speed.mul(TAKES_IN).mul(smoothstep(0.05, 1, height)).mul(smoothstep(17, 14, height)).add(still).mul(dt).toVar();
        dense.assign(dense.mul(height).div(height.add(grow)));
        height.addAssign(grow);
        const rough = textureLoad(land, c).a.toVar();
        velocity.divAssign(dt.mul(speed.mul(ROUGH).div(height.max(1)).add(SLOWS).add(rough.mul(DRAG))).add(1));
        velocity.addAssign(vec2(...WIND).sub(velocity).mul(dt.mul(0.05).mul(smoothstep(15, 40, since))));
        // Over water the fine dust is caught, or the flat sea would draw the whole cloud out to itself.
        const wet = select(floorOf(c).lessThan(0.05).and(rel.x.lessThan(-HIT.x)), float(0.18), float(0));
        const settling = float(SETTLES).div(height.mul(0.3).max(1)).add(wet).add(rough.mul(0.07)).add(smoothstep(85, 150, since).mul(0.045));
        const borne = dense.mul(height).toVar();
        dense.mulAssign(exp(dt.mul(settling).negate()));
        height.mulAssign(exp(dt.mul(wet).mul(-0.7)));
        fallen.element(i).addAssign(borne.sub(dense.mul(height)).max(0));
      });

      If(feeding, () => {
        const turn = atan(rel.y, rel.x).div(TAU).add(0.5).toVar();
        const shape = textureLoad(feeds, ivec2(int(floor(turn.mul(table.length / 4))).clamp(0, table.length / 4 - 1), 0)).toVar();
        const surge = since.mul(5.2).add(shape.y).sin().mul(0.3).add(since.mul(11.3).add(shape.y.mul(2.3)).sin().mul(0.12)).add(1).toVar();
        const ring = smoothstep(FEED.inner, 28, r).mul(smoothstep(FEED.outer, 32, r));
        const thick = max(burst.mul(BURST.thick), foot.mul(FOOT.thick)).mul(shape.x).mul(surge).mul(ring).toVar();
        If(thick.greaterThan(height), () => {
          const first = burst.greaterThan(0.05);
          const pace = select(first, float(BURST.speed).mul(shape.x.mul(0.4).add(0.6)).mul(burst.mul(0.25).add(0.75)), float(FOOT.speed)).mul(surge);
          const rate = dt.mul(14).min(1).toVar();
          height.assign(mix(height, thick, rate));
          velocity.assign(mix(velocity, rel.div(r.max(1)).mul(pace), rate));
          dense.assign(mix(dense, select(first, float(1), float(FOOT.load)), rate));
        });
      });

      height.assign(min(height, DEEPEST));
      // Otherwise what is left inside a house after the dust has gone over it stays for good, having no way out.
      height.mulAssign(select(height.lessThan(share.w), exp(dt.mul(-1.5).mul(smoothstep(0.3, 0, share.z))), float(1)));
      out.assign(select(height.greaterThan(DRY), vec4(height, velocity.mul(height), dense.mul(height)), vec4(0)));
    });
    to.element(i).assign(out);
  }, GROUP);

  const between = (buffer, at) => {
    const base = ivec2(floor(at)).toVar();
    const f = fract(at).toVar();
    const one = (x, y) => read(buffer, base.add(ivec2(x, y))).toVar();
    return mix(mix(one(0, 0), one(1, 0), f.x), mix(one(0, 1), one(1, 1), f.x), f.y);
  };
  const drift = overCells([N, N, 1], () => {
    const c = ivec2(globalId.xy).toVar();
    const gone = primOf(stateA.element(indexOf(c))).yz.mul(span).toVar();
    const old = between(driftA, vec2(c).sub(gone.div(DX))).toVar();
    driftB.element(indexOf(c)).assign(vec4(old.xy.add(gone).mul(keep.x), old.zw.add(gone).mul(keep.y)));
  }, GROUP);
  const driftBack = overCells([N, N, 1], () => {
    const i = indexOf(ivec2(globalId.xy));
    driftA.element(i).assign(driftB.element(i));
  }, GROUP);

  const nearby = (axis, sum) => {
    const c = ivec2(globalId.xy).toVar();
    for (let k = -REACH; k <= REACH; k++) sum(clamp(c.add(ivec2(axis[0] * k, axis[1] * k)), ivec2(0), last), 1 - Math.abs(k) / (REACH + 1));
  };
  // Summed along x here and along z in the picture pass, which is far cheaper than a square of reads.
  const spread = overCells([N, N, 1], () => {
    const [moved, weights, open] = [vec4(0).toVar(), float(0).toVar(), float(0).toVar()];
    nearby([1, 0], (at, near) => {
      const weight = read(stateA, at).x.mul(near).toVar();
      moved.addAssign(read(driftA, at).mul(weight));
      weights.addAssign(weight);
      open.addAssign(shareAt(at).z.mul(near));
    });
    const i = indexOf(ivec2(globalId.xy));
    spreadMoved.element(i).assign(moved);
    spreadWeight.element(i).assign(vec2(weights, open));
  }, GROUP);

  // Cells under a house take their neighbours' dust, or the dust would thin out before every wall in the picture.
  const picture = overCells([N, N, 1], () => {
    const c = ivec2(globalId.xy).toVar();
    const own = primOf(stateA.element(indexOf(c)));
    const open = shareAt(c).z.toVar();
    const out = vec4(own.x, own.w, own.y, own.z).toVar();
    If(open.lessThan(0.6), () => {
      const sum = vec4(0).toVar();
      const weights = float(1e-4).toVar();
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const at = c.add(ivec2(x, y));
        const other = primOf(read(stateA, at));
        const weight = shareAt(at).z.toVar();
        sum.addAssign(vec4(other.x, other.w, other.y, other.z).mul(weight));
        weights.addAssign(weight);
      }
      out.assign(mix(sum.div(weights), out, smoothstep(0, 0.6, open)));
    });
    const [moved, weights, opened] = [vec4(0).toVar(), float(0).toVar(), float(0).toVar()];
    nearby([0, 1], (at, near) => {
      moved.addAssign(read(spreadMoved, at).mul(near));
      weights.addAssign(spreadWeight.element(indexOf(at)).x.mul(near));
      opened.addAssign(spreadWeight.element(indexOf(at)).y.mul(near));
    });
    // Lower beside dry open ground, or the side stands as a cut face. Houses do not count, or every street would slope in from its walls.
    const inward = weights.div(opened.max(1e-3)).div(out.x.max(DRY));
    out.x.mulAssign(smoothstep(...SIDE, inward));
    textureStore(map, c, out).toWriteOnly();
    // Because a jump from the wet displacement to none squeezes the noise into upright streaks, dry and thin cells borrow their neighbours'.
    const stands = driftA.element(indexOf(c)).toVar();
    const around = mix(stands, moved.div(weights.max(1e-4)), smoothstep(0, THIN, weights));
    textureStore(carried, c, mix(around, stands, smoothstep(THIN, DEEP_OWN, own.x))).toWriteOnly();
  }, GROUP);

  // Each block with a margin round it, so that the march can leap over empty air; and a much wider window, so that a haze lies over the
  // houses, whose own cells are empty.
  const tops = overCells([COARSE, COARSE, 1], () => {
    const corner = ivec2(globalId.xy).mul(BLOCK);
    const base = corner.sub(MARGIN).toVar();
    const deepest = float(0).toVar();
    for (let y = 0; y < BLOCK + MARGIN * 2; y += 2) {
      for (let x = 0; x < BLOCK + MARGIN * 2; x += 2) {
        const at = base.add(ivec2(x, y));
        deepest.assign(max(deepest, max(read(stateA, at).x, read(stateA, at.add(ivec2(1, 1))).x)));
      }
    }
    const [top, loaded, sum] = [float(0).toVar(), float(0).toVar(), float(0).toVar()];
    const across = (BLOCK + WIDE * 2) / 4;
    for (let y = 0; y < across; y++) {
      for (let x = 0; x < across; x++) {
        const at = corner.add(ivec2(x * 4 - WIDE + 1, y * 4 - WIDE + 1));
        const cell = read(stateA, at).toVar();
        const wet = cell.x.greaterThan(0.3);
        top.assign(max(top, select(cell.x.greaterThan(DRY), floorOf(at).add(cell.x), float(0))));
        loaded.assign(max(loaded, select(wet, cell.w.div(cell.x.max(DRY)).min(1), float(0))));
        sum.addAssign(cell.x.min(8));
      }
    }
    textureStore(coarse, ivec2(globalId.xy), vec4(deepest, top, loaded, sum.div(across * across))).toWriteOnly();
  }, GROUP);

  const laidAt = (r) => LAID.slice(1).reduce((v, [at, value], k) => mix(v, float(value), clamp(r.sub(LAID[k][0]).div(at - LAID[k][0]), 0, 1)), float(LAID[0][1]));
  // A roof holds no dust of its own, so it takes what fell in the open air round it, from the farther the deeper it lies in a house.
  const AROUND = [[1, 0.6, 0], [3, 0.02, 0.35], [6, 0.01, 0.2], [10, 0, 0.08]];
  const lay = overCells([N, N, 1], () => {
    const c = ivec2(globalId.xy).toVar();
    const open = shareAt(c).z.toVar();
    const sum = read(fallen, c).mul(open.mul(2)).toVar();
    const weights = open.mul(2).add(1e-3).toVar();
    const walled = float(0).toVar();
    for (const [reach, always, ifShut] of AROUND) {
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const at = c.add(ivec2(x, y).mul(int(reach)));
        const share = shareAt(at).z.toVar();
        const weight = share.mul(open.oneMinus().mul(ifShut).add(always)).toVar();
        sum.addAssign(read(fallen, at).mul(weight));
        weights.addAssign(weight);
        if (reach === 1 && x * y === 0) walled.addAssign(share.oneMinus().mul(0.25));
      }
    }
    const r = length(vec2(c).add(0.5).mul(DX).add(vec2(GRID.x0 - HIT.x, GRID.z0 - HIT.z)));
    const came = exp(sum.div(weights).add(drizzle).mul(-SOAKS)).oneMinus();
    const lies = laidAt(r).mul(came).mul(walled.mul(open).mul(CORNERS).add(1)).min(1).toVar();
    cover.element(indexOf(c)).assign(lies);
    textureStore(settled, c, vec4(lies, 0, 0, 1)).toWriteOnly();
  }, GROUP);

  const passes = [flow(stateA, stateB), flow(stateB, stateA), drift, driftBack, spread, picture, tops];
  const empty = [
    ...[stateA, stateB, driftA, driftB].map((buffer) => overCells([N, N, 1], () => { buffer.element(indexOf(ivec2(globalId.xy))).assign(vec4(0)); }, GROUP)),
    overCells([N, N, 1], () => { fallen.element(indexOf(ivec2(globalId.xy))).assign(0); }, GROUP),
    spread, picture, tops, lay,
  ];
  let steps = 0;

  function aim(step) {
    const from = sinceAtStep(step);
    const to = sinceAtStep(step + 1);
    since.value = from;
    span.value = to - from;
    dt.value = (to - from) / 2;
    const feed = feedAt(from);
    burst.value = feed.burst;
    foot.value = feed.foot;
    keep.value.set(setAt(to, 0).cycle === setAt(from, 0).cycle ? 1 : 0, setAt(to, 1).cycle === setAt(from, 1).cycle ? 1 : 0, 0);
  }

  const timeAt = (step) => HIT_AT + sinceAtStep(step);
  const clear = () => {
    drizzle.value = 0;
    renderer.compute(empty);
    steps = 0;
  };

  return {
    map, carried, coarse, land,
    get steps() { return steps; },
    get since() { return sinceAtStep(steps); },
    timeAt,
    advanceTo(time) {
      while (timeAt(steps) < time - 1e-6) {
        aim(steps);
        renderer.compute(passes);
        steps++;
        if (steps % LAY_EVERY === 0) {
          drizzle.value = drizzleAt(sinceAtStep(steps));
          renderer.compute(lay);
        }
      }
    },
    clear,
    warm() {
      aim(0);
      renderer.compute(passes);
      clear();
    },
    async probe() {
      const [state, moved, laid, raw] = await Promise.all([stateA, driftA, cover, fallen].map(async (buffer) => new Float32Array(await renderer.getArrayBufferAsync(buffer.value))));
      const every = (all) => all.filter((_, k) => Math.floor(k / 4) % 2 === 0 && Math.floor(k / 4 / N) % 2 === 0);
      return { steps, state: every(state), drift: every(moved), laid, raw };
    },
  };
}
