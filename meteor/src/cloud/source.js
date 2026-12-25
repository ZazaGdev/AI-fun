import {
  If, Loop, abs, clamp, dot, exp, float, instancedArray, int, length, max, mix, normalize, smoothstep, texture3D, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { JETS, LUMPS, createJets, createLumps, piecesBetween } from '../blast/jets.js';
import { HIT_POINT } from '../event/script.js';
import { CELLS, WIND, boxAt, headRing, sinceAt } from './grid.js';

const BIN = 8;
const BINS = CELLS.map((n) => n / BIN);
const SLOTS = 16;
const PER_BIN = SLOTS + 1;

const DOME = [22, 9, 22];
const EXPAND = 12;
const EXPAND_FOR = 0.35;

export function createSource(noise) {
  const jets = [...createJets(), ...createLumps()];
  const heads = instancedArray((JETS + LUMPS) * 3, 'vec4');
  const bins = instancedArray(BINS[0] * BINS[1] * BINS[2] * PER_BIN, 'uint');
  const since = uniform(0);
  const dt = uniform(1 / 60);
  const first = uniform(0);
  const ringHigh = uniform(35);
  const ringRise = uniform(20);
  const ringWide = uniform(20);

  function update(step) {
    const from = sinceAt(step);
    const to = sinceAt(step + 1);
    since.value = from;
    dt.value = to - from;
    first.value = step === 0 ? 1 : 0;
    const ring = headRing(from);
    ringHigh.value = ring.height;
    ringRise.value = ring.rise;
    ringWide.value = ring.radius;

    const { origin, cell } = boxAt(to);
    const list = bins.value.array;
    const data = heads.value.array;
    list.fill(0);
    const pieces = piecesBetween(jets, from, to);
    pieces.forEach((piece, j) => {
      const radius = Math.max(piece.radius, cell * 0.9);
      data.set([...piece.a, radius, ...piece.b, piece.earth, ...piece.speed, piece.heat], j * 12);
      const low = [0, 1, 2].map((k) => Math.max(0, Math.floor((Math.min(piece.a[k], piece.b[k]) - radius - origin[k]) / cell / BIN)));
      const high = [0, 1, 2].map((k) => Math.min(BINS[k] - 1, Math.floor((Math.max(piece.a[k], piece.b[k]) + radius - origin[k]) / cell / BIN)));
      for (let z = low[2]; z <= high[2]; z++) {
        for (let y = low[1]; y <= high[1]; y++) {
          for (let x = low[0]; x <= high[0]; x++) {
            const base = (x + BINS[0] * (y + BINS[1] * z)) * PER_BIN;
            if (list[base] < SLOTS) list[base + 1 + list[base]++] = j;
          }
        }
      }
    });
    heads.value.needsUpdate = true;
    bins.value.needsUpdate = true;
  }

  const rough = (at) => texture3D(noise, at, 0);
  const hit = vec3(...HIT_POINT);

  const domeAt = (q) => {
    const d = length(q.div(vec3(...DOME))).add(rough(q.div(38)).r.sub(0.45).mul(0.9)).add(rough(q.div(13).add(0.31)).r.sub(0.45).mul(0.5));
    return smoothstep(1.15, 0.7, d);
  };

  const skirtAt = (q) => {
    const rad = length(q.xz).max(0.1).toVar();
    const out = q.xz.div(rad).toVar();
    const gust = rough(vec3(out.x.mul(1.7), since.mul(0.12), out.y.mul(1.7))).g.toVar();
    const reach = float(1).sub(exp(since.div(-1.1))).mul(gust.mul(44).add(30)).add(20);
    const height = gust.mul(9).add(3.5);
    const inside = smoothstep(11, 3, abs(rad.sub(reach))).mul(smoothstep(height.add(2), height.sub(3), q.y)).mul(smoothstep(5, 3, since));
    return vec4(out.x, inside, out.y, exp(since.div(-1.1)).mul(gust.mul(44).add(30)).div(1.1));
  };

  const craterAt = (q) => {
    const puff = rough(vec3(q.x.div(17), q.y.div(21).sub(since.mul(0.55)), q.z.div(17))).r;
    const disc = smoothstep(17, 9, length(q.xz)).mul(smoothstep(13, 4, q.y));
    return disc.mul(puff.mul(puff).mul(2.4));
  };

  const eachHead = (p, cellId, use) => {
    const b = cellId.div(BIN).toVar();
    const base = b.x.add(b.y.mul(BINS[0])).add(b.z.mul(BINS[0] * BINS[1])).mul(PER_BIN).toVar();
    const count = int(bins.element(base)).toVar();
    Loop(count, ({ i }) => {
      const j = bins.element(base.add(i).add(1)).mul(3).toVar();
      const a = heads.element(j).toVar();
      const e = heads.element(j.add(1)).toVar();
      const way = e.xyz.sub(a.xyz).toVar();
      const k = clamp(dot(p.sub(a.xyz), way).div(dot(way, way).max(1e-4)), 0, 1);
      const gap = length(p.sub(a.xyz).sub(way.mul(k))).toVar();
      If(gap.lessThan(a.w), () => {
        const c = heads.element(j.add(2)).toVar();
        use(smoothstep(a.w, a.w.mul(0.45), gap).toVar(), c.xyz, e.w, c.w);
      });
    });
  };

  return {
    update,
    since,
    dt,

    velocity(p, cellId, v) {
      const q = p.sub(hit).toVar();
      If(first.greaterThan(0.5), () => {
        const body = domeAt(q);
        const spread = length(q.div(vec3(...DOME))).clamp(0.2, 1);
        const way = normalize(vec3(q.x.mul(1.3), q.y.mul(1.6).add(6), q.z.mul(1.3)));
        const speed = spread.mul(rough(q.div(17).add(0.7)).r.mul(150).add(60)).min(160);
        v.assign(mix(v, way.mul(speed), body));
      });
      If(since.lessThan(5).and(q.y.lessThan(20)), () => {
        const skirt = skirtAt(q);
        v.assign(mix(v, vec3(skirt.x.mul(skirt.w), 1.5, skirt.z.mul(skirt.w)), skirt.y.mul(0.4)));
      });
      If(since.lessThan(30), () => {
        v.y.addAssign(craterAt(q).mul(exp(since.div(-9))).mul(dt).mul(14));
      });
      // A thermal in so coarse a box smears into a column: the ring is held rolling, so that the head stays a head.
      If(since.greaterThan(1.5).and(since.lessThan(150)), () => {
        // Higher up the wind is faster, so the whole column leans.
        const lean = q.y.max(0).div(250).add(1).min(2.6).mul(since);
        const rel = q.sub(vec3(lean.mul(WIND[0]), 0, lean.mul(WIND[2]))).toVar();
        const rad = length(rel.xz).max(0.5).toVar();
        const out = rel.xz.div(rad).toVar();
        const uneven = rough(vec3(out.x.mul(0.9), since.mul(0.025), out.y.mul(0.9))).g.sub(0.5).toVar();
        const wide = ringWide.mul(uneven.mul(1.3).add(1)).toVar();
        const core = ringWide.mul(0.9).toVar();
        const off = vec2(rad.sub(wide), rel.y.sub(ringHigh.add(uneven.mul(core).mul(2)))).div(core).toVar();
        const near = exp(dot(off, off).negate()).toVar();
        const hold = dt.mul(mix(float(1), float(0.55), smoothstep(8, 30, since))).toVar();
        If(near.greaterThan(0.03), () => {
          const roll = ringRise.mul(1.2).add(exp(since.div(-40)).mul(3));
          const radial = off.y.mul(roll);
          const target = vec3(out.x.mul(radial).add(WIND[0]), ringRise.sub(off.x.mul(roll)), out.y.mul(radial).add(WIND[2]));
          v.assign(mix(v, target, near.mul(hold)));
        });
        // The stem climbs faster the higher up, or the head tears off it.
        const inStem = smoothstep(1.3, 0.3, rad.div(ringWide)).mul(smoothstep(ringHigh, ringHigh.sub(core), rel.y));
        const climb = ringRise.mul(clamp(rel.y.div(ringHigh), 0.15, 1));
        v.y.assign(mix(v.y, climb, inStem.mul(hold).mul(1.4).min(1)));
      });
      If(since.lessThan(3.1), () => {
        eachHead(p, cellId, (w, speed) => { v.assign(mix(v, speed, w)); });
      });
    },

    matter(p, cellId, m) {
      const q = p.sub(hit).toVar();
      If(first.greaterThan(0.5), () => {
        const body = domeAt(q).toVar();
        const dark = smoothstep(0.46, 0.62, rough(q.div(11).add(0.13)).r).toVar();
        m.assign(max(m, vec4(body.mul(0.2), body.mul(dark.mul(2.6).add(0.1)), body.mul(1.25), body.mul(mix(float(2.4), float(0.9), dark)))));
      });
      If(since.lessThan(5).and(q.y.lessThan(20)), () => {
        const skirt = skirtAt(q);
        const lumps = rough(q.div(19)).r;
        m.x.assign(max(m.x, skirt.y.mul(lumps.mul(2.2).sub(0.2).max(0)).mul(exp(since.div(-5)))));
      });
      If(since.lessThan(30), () => {
        const hot = craterAt(q).mul(dt).mul(smoothstep(30, 20, since)).toVar();
        const early = exp(since.div(-9));
        m.addAssign(vec4(hot.mul(early).mul(2.4), hot.mul(early).mul(1.7), hot.mul(exp(since.div(-3))).mul(2), hot.mul(exp(since.div(-3.5))).mul(3)));
      });
      If(since.greaterThan(1.5).and(since.lessThan(45)).and(q.y.lessThan(5)), () => {
        const rad = length(q.xz);
        const ring = smoothstep(18, 32, rad).mul(smoothstep(85, 55, rad));
        const patch = smoothstep(0.45, 0.75, rough(vec3(q.x.div(31), since.mul(0.05), q.z.div(31))).r);
        m.x.addAssign(ring.mul(patch).mul(dt).mul(0.3).mul(float(1).sub(m.x).max(0)));
      });
      If(since.lessThan(3.1), () => {
        eachHead(p, cellId, (w, speed, earth, heat) => {
          const torn = w.mul(smoothstep(0.2, 0.75, rough(p.div(7)).r).mul(1.5).add(0.1)).toVar();
          m.assign(max(m, vec4(torn.mul(earth).mul(heat.mul(0.25).add(0.25)), torn.mul(earth), w.mul(heat), torn.mul(smoothstep(1.2, 0.05, since)).mul(heat.add(0.25)).mul(1.6))));
        });
      });
    },

    expansion(p, glow) {
      const strength = float(1).sub(since.div(EXPAND_FOR)).max(0).mul(EXPAND);
      const out = strength.mul(clamp(glow, 0, 1)).toVar();
      If(first.greaterThan(0.5), () => { out.assign(domeAt(p.sub(hit)).mul(EXPAND)); });
      return out;
    },
  };
}
