import {
  If, Loop, abs, clamp, dot, exp, float, instancedArray, int, length, max, min, mix, normalize, sin, smoothstep, texture3D, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { Vector2 } from 'three/webgpu';
import { FEEDS_FOR, JETS, LUMPS, createJets, createLumps, piecesBetween } from '../blast/jets.js';
import { HIT_POINT } from '../event/script.js';
import { createBody } from './body.js';
import { ALOFT, CELLS, WIND, boxAt, headDrift, headRing, sinceAt, skirtAt, stemAt, turnAt } from './grid.js';

const BIN = 8;
const BINS = CELLS.map((n) => n / BIN);
const SLOTS = 32;
const PER_BIN = SLOTS + 1;

const DOME = [22, 9, 22];
const EXPAND = 12;
const EXPAND_FOR = 0.35;
const SWELL = 0.022;

export function createSource(noise) {
  const jets = [...createJets(), ...createLumps()];
  const heads = instancedArray((JETS + LUMPS) * 4, 'vec4');
  const bins = instancedArray(BINS[0] * BINS[1] * BINS[2] * PER_BIN, 'uint');
  const since = uniform(0);
  const dt = uniform(1 / 60);
  const first = uniform(0);
  const ringHigh = uniform(35);
  const ringRise = uniform(20);
  const ringWide = uniform(20);
  const carriedTo = uniform(new Vector2());
  const skirtWide = uniform(100);
  const stemWide = uniform(30);
  const turning = uniform(0);
  const body = createBody(noise);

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
    const [driftX, , driftZ] = headDrift(from);
    carriedTo.value.set(driftX, driftZ);
    skirtWide.value = skirtAt(from);
    stemWide.value = stemAt(from);
    turning.value = turnAt(from);
    body.update(from);

    const { origin, cell } = boxAt(to);
    const list = bins.value.array;
    const data = heads.value.array;
    list.fill(0);
    const pieces = piecesBetween(jets, from, to);
    pieces.forEach((piece, j) => {
      const own = Math.max(piece.radius, cell * 0.9);
      data.set([...piece.a, own, ...piece.b, piece.earth, ...piece.speed, piece.heat, piece.spread, piece.seed, piece.clods, 0], j * 16);
      const radius = own + piece.spread * 1.7;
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

  const skirtOf = (q) => {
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

  const curtainAt = (q) => {
    const rad = length(q.xz).max(0.1).toVar();
    const out = q.xz.div(rad).toVar();
    const rag = rough(vec3(out.x.mul(2.3), q.y.div(46).sub(since.mul(0.55)), out.y.mul(2.3))).toVar();
    const tall = float(1).sub(exp(since.div(-1.2))).mul(rag.g.mul(110).add(6));
    const at = float(1).sub(exp(since.div(-1.1))).mul(22).add(14).add(q.y.mul(0.5)).add(rag.r.sub(0.45).mul(16)).toVar();
    const shell = smoothstep(9, 3, abs(rad.sub(at))).mul(smoothstep(tall, tall.mul(0.6), q.y)).mul(smoothstep(0.3, 0.7, since)).mul(smoothstep(3.6, 2.4, since));
    const torn = smoothstep(0.52, 0.7, rough(vec3(out.x.mul(5.1), q.y.div(24).sub(since.mul(1.1)), out.y.mul(5.1))).r);
    return vec4(out.x, shell.mul(torn), out.y, rad);
  };

  const fromAxis = (q) => q.xz.sub(carriedTo.mul(clamp(q.y.div(ringHigh), 0, 1.15)));

  const beyond = (q) => {
    const rel = fromAxis(q).toVar();
    const rad = length(rel).max(0.5).toVar();
    const out = rel.div(rad).toVar();
    const gust = rough(vec3(out.x.mul(1.3), q.y.div(120).sub(since.mul(0.03)), out.y.mul(1.3))).g.sub(0.5);
    const low = mix(skirtWide, stemWide, smoothstep(14, 70, q.y));
    const head = smoothstep(ringHigh.sub(ringWide.mul(1.7)), ringHigh.sub(ringWide.mul(0.7)), q.y);
    const wide = mix(low, ringWide.mul(2.2), head).mul(gust.mul(0.5).add(1)).toVar();
    return vec4(out.x, smoothstep(wide, wide.mul(1.4), rad), out.y, rad.sub(wide).max(0));
  };

  const eachHead = (p, cellId, use) => {
    const b = cellId.div(BIN).toVar();
    const base = b.x.add(b.y.mul(BINS[0])).add(b.z.mul(BINS[0] * BINS[1])).mul(PER_BIN).toVar();
    const count = int(bins.element(base)).toVar();
    Loop(count, ({ i }) => {
      const j = bins.element(base.add(i).add(1)).mul(4).toVar();
      const a = heads.element(j).toVar();
      const e = heads.element(j.add(1)).toVar();
      const g = heads.element(j.add(3)).toVar();
      const way = e.xyz.sub(a.xyz).toVar();
      const rel = p.sub(a.xyz).toVar();
      const k = clamp(dot(rel, way).div(dot(way, way).max(1e-4)), 0, 1);
      const off = rel.sub(way.mul(k)).toVar();
      If(length(off).lessThan(a.w.mul(1.2).add(g.x.mul(1.75))), () => {
        const most = float(0).toVar();
        Loop(int(g.z), ({ i: clod }) => {
          const n = float(clod).add(g.y).toVar();
          const aside = vec3(sin(n.mul(2.4)), sin(n.mul(4.1).add(1.7)), sin(n.mul(1.3).add(4.2))).mul(g.x);
          const size = a.w.mul(sin(n.mul(5.3)).mul(0.3).add(0.85));
          most.assign(max(most, smoothstep(size, size.mul(0.45), length(off.sub(aside)))));
        });
        If(most.greaterThan(0), () => {
          const c = heads.element(j.add(2)).toVar();
          use(most, c.xyz, e.w, c.w);
        });
      });
    });
  };

  return {
    update,
    since,
    dt,
    offAxis: (p) => length(fromAxis(p.sub(hit))),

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
        const skirt = skirtOf(q);
        v.assign(mix(v, vec3(skirt.x.mul(skirt.w), 1.5, skirt.z.mul(skirt.w)), skirt.y.mul(0.4)));
      });
      If(since.lessThan(30), () => {
        v.y.addAssign(craterAt(q).mul(exp(since.div(-9))).mul(dt).mul(14));
      });
      If(since.greaterThan(0.3).and(since.lessThan(3.6)).and(q.y.lessThan(130)), () => {
        const curtain = curtainAt(q).toVar();
        const outward = exp(since.div(-1.1)).mul(20).add(9);
        const up = exp(since.div(-1.6)).mul(52).add(6);
        v.assign(mix(v, vec3(curtain.x.mul(outward), up, curtain.z.mul(outward)), curtain.y.mul(0.8)));
      });
      // A thermal in so coarse a box smears into a column: the ring is held rolling, so that the head stays a head.
      If(since.greaterThan(1.5).and(since.lessThan(150)), () => {
        const axis = fromAxis(q).toVar();
        const rad = length(axis).max(0.5).toVar();
        const out = axis.div(rad).toVar();
        const uneven = rough(vec3(out.x.mul(0.9), since.mul(0.025), out.y.mul(0.9))).g.sub(0.5).toVar();
        const wide = ringWide.mul(uneven.mul(1.1).add(0.82)).toVar();
        const core = ringWide.mul(0.9).toVar();
        const off = vec2(rad.sub(wide), q.y.sub(ringHigh.add(uneven.mul(core).mul(1.3)))).div(core).toVar();
        const near = exp(dot(off, off).mul(-0.75)).toVar();
        const turn = turning;
        const carried = carriedTo.div(since.max(20)).add(vec2(WIND[0], WIND[2]).mul(smoothstep(30, 10, since))).toVar();
        If(near.greaterThan(0.03), () => {
          const roll = core.mul(turn).add(exp(since.div(-40)).mul(3));
          // Old heads hardly spread any more, or the middle empties and a hard ring is left.
          const radial = off.y.mul(roll).mul(smoothstep(0, wide.mul(0.7), rad)).mul(smoothstep(55, 25, since));
          // The outer side must hardly sink, or the rim of the cap hangs down in curtains.
          const lift = off.x.mul(roll).mul(off.x.greaterThan(0).select(float(0.25), float(1)));
          const target = vec3(out.x.mul(radial).add(carried.x), ringRise.sub(lift), out.y.mul(radial).add(carried.y));
          const firmness = mix(float(1), float(0.2), smoothstep(30, 70, since)).mul(smoothstep(110, 70, since).mul(0.8).add(0.2));
          v.assign(mix(v, target, near.mul(dt).mul(firmness).min(1)));
        });
        // The stem climbs faster the higher up, or the head tears off it.
        // It must be gentle across the stem, because a fast core beside still air draws the carried noise into fibres.
        const inStem = smoothstep(2.3, 0.2, rad.div(stemWide)).mul(smoothstep(ringHigh, ringHigh.sub(core), q.y));
        const climb = ringRise.mul(clamp(q.y.div(ringHigh), 0.15, 1)).add(turn.mul(core).mul(smoothstep(0, ringHigh, q.y)).mul(0.35));
        v.y.assign(mix(v.y, climb, inStem.mul(dt).mul(1.2).min(1)));
      });
      // The stem must be stilled, because stirring sums up in barely damped air to an updraft that empties it in seconds.
      If(since.greaterThan(45), () => {
        const stilled = smoothstep(45, 58, since).mul(smoothstep(ringHigh.sub(70), ringHigh.sub(170), q.y)).mul(dt).toVar();
        const carried = carriedTo.div(since).mul(clamp(q.y.div(ringHigh), 0, 1));
        v.y.assign(mix(v.y, ringRise.mul(0.7), stilled.mul(1.5).min(1)));
        v.xz.assign(mix(v.xz, carried, stilled.min(1)));
      });
      // A shear that does not change along the wind, because the pressure solve takes back any other push.
      If(since.greaterThan(70), () => {
        const along = vec2(ALOFT[0], ALOFT[2]);
        const way = normalize(along).toVar();
        const aside = dot(q.xz, vec2(way.y.negate(), way.x)).toVar();
        const broad = rough(vec3(aside.div(260), q.y.div(130), 0.21)).r.sub(0.5);
        const narrow = rough(vec3(aside.div(95), q.y.div(45), 0.67)).g.sub(0.5);
        const target = along.add(way.mul(broad.add(narrow.mul(0.9)).mul(28)));
        const old = smoothstep(70, 95, since).mul(smoothstep(ringHigh.sub(220), ringHigh.sub(90), q.y));
        v.xz.assign(mix(v.xz, target, old.mul(dt).mul(0.35).min(1)));
      });
      // Fine dust keeps its warmth long enough to shoot past the head without this.
      If(since.greaterThan(7), () => {
        const ceiling = smoothstep(ringHigh, ringHigh.add(ringWide.mul(0.7)), q.y);
        v.y.subAssign(v.y.sub(ringRise.mul(0.2)).max(0).mul(ceiling).mul(dt.mul(3).min(1)));
      });
      If(since.greaterThan(7), () => {
        const shape = beyond(q).toVar();
        // Only the foot is drawn in, because a field drawn inward loses matter that the lookup back cannot gather up.
        const firm = shape.y.mul(smoothstep(7, 12, since)).mul(smoothstep(90, 50, q.y)).toVar();
        If(firm.greaterThan(0), () => {
          const out = vec2(shape.x, shape.z).toVar();
          const low = smoothstep(60, 25, q.y).toVar();
          const back = dot(v.xz, out).max(0).add(shape.w.mul(low.mul(0.25).add(0.08)).min(10)).mul(firm).mul(dt.mul(low.mul(3).add(2)).min(1)).toVar();
          v.x.subAssign(out.x.mul(back));
          v.z.subAssign(out.y.mul(back));
        });
      });
      If(since.lessThan(FEEDS_FOR + 0.1), () => {
        // Slower than the head, so that what is left behind hangs back, widens and falls.
        eachHead(p, cellId, (w, speed) => { v.assign(mix(v, speed.mul(0.7), w)); });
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
        const skirt = skirtOf(q);
        const lumps = rough(q.div(19)).r;
        m.x.assign(max(m.x, skirt.y.mul(lumps.mul(2.2).sub(0.2).max(0)).mul(exp(since.div(-5)))));
      });
      If(since.lessThan(30), () => {
        const hot = craterAt(q).mul(dt).mul(smoothstep(30, 20, since)).toVar();
        const early = exp(since.div(-9));
        m.addAssign(vec4(hot.mul(early).mul(2.4), hot.mul(early).mul(1.7), hot.mul(exp(since.div(-3))).mul(2), hot.mul(exp(since.div(-3.5))).mul(3)));
      });
      // The skirt has to be fed, because the updraft of the stem draws the dust on the ground away.
      If(since.greaterThan(1.5).and(since.lessThan(55)).and(q.y.lessThan(24)), () => {
        const rad = length(q.xz);
        const ring = smoothstep(16, 30, rad).mul(smoothstep(skirtWide, skirtWide.mul(0.6), rad));
        const patch = smoothstep(0.38, 0.7, rough(vec3(q.x.div(31), since.mul(0.05), q.z.div(31))).r);
        const flat = smoothstep(24, 6, q.y);
        m.x.addAssign(ring.mul(patch).mul(flat).mul(dt).mul(0.4).mul(float(1.3).sub(m.x).max(0)));
      });
      If(since.greaterThan(0.3).and(since.lessThan(3.6)).and(q.y.lessThan(130)), () => {
        const dark = curtainAt(q).y.toVar();
        m.assign(vec4(max(m.x, dark.mul(0.2)), max(m.y, dark.mul(1.7)), m.z, m.w.mul(dark.mul(dt).mul(4).oneMinus())));
      });
      // Earth torn up into the fire itself, so that it never burns like petrol.
      If(since.greaterThan(0.5).and(since.lessThan(3.6)).and(m.w.greaterThan(0.05)), () => {
        const torn = smoothstep(0.47, 0.64, rough(vec3(q.x, q.y.sub(since.mul(12)), q.z).div(12)).r).toVar();
        m.y.assign(max(m.y, torn.mul(min(m.w.mul(3), 1)).mul(1.3)));
      });
      If(since.lessThan(FEEDS_FOR + 0.1), () => {
        eachHead(p, cellId, (w, speed, earth, heat) => {
          const torn = w.mul(smoothstep(0.2, 0.75, rough(p.div(7)).r).mul(1.1).add(0.35)).toVar();
          m.assign(max(m, vec4(torn.mul(earth).mul(heat.mul(0.25).add(0.12)), torn.mul(earth), w.mul(heat), torn.mul(smoothstep(1.2, 0.05, since)).mul(heat.add(0.25)).mul(1.6))));
        });
      });
      If(since.greaterThan(2).and(since.lessThan(10)), () => {
        const gone = exp(dt.mul(smoothstep(26, 50, length(q.xz))).mul(-0.2)).toVar();
        m.x.mulAssign(gone);
        m.y.mulAssign(gone);
      });
      If(since.greaterThan(8), () => {
        const rate = smoothstep(70, 30, q.y).mul(0.14);
        const gone = exp(dt.mul(beyond(q).y).mul(smoothstep(8, 14, since)).mul(rate).negate()).toVar();
        m.x.mulAssign(gone);
        m.y.mulAssign(gone);
      });
      If(body.trim.greaterThan(0), () => {
        m.assign(body.feed(m, q, fromAxis(q), since, dt, stemWide));
      });
    },

    expansion(p, m) {
      const strength = float(1).sub(since.div(EXPAND_FOR)).max(0).mul(EXPAND);
      const out = strength.mul(clamp(m.w, 0, 1)).toVar();
      If(first.greaterThan(0.5), () => { out.assign(domeAt(p.sub(hit)).mul(EXPAND)); });
      // The old head opens into veils by divergence, because a push outward alone is taken back by the pressure.
      If(since.greaterThan(58), () => {
        const uneven = rough(p.sub(hit).sub(vec3(carriedTo.x, since.mul(1.5), carriedTo.y)).div(210)).r.mul(3).sub(0.5).max(0);
        out.addAssign(smoothstep(58, 80, since).mul(smoothstep(0.03, 0.4, m.x.add(m.y))).mul(uneven).mul(SWELL));
      });
      return out;
    },
  };
}
