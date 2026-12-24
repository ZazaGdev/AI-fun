import { DoubleSide, InstancedBufferGeometry, Mesh, MeshStandardNodeMaterial, StorageBufferAttribute, Vector4 } from 'three/webgpu';
import {
  Break, Fn, If, Loop, cos, cross, float, hash, instanceIndex, int, max, mix, min, mx_noise_float, normalize, positionGeometry, positionPrevious, select, sin, smoothstep, sqrt, storage, texture, transformNormalToView, uint, uniform, uniformArray, varying, vec2, vec3, vec4, normalGeometry,
} from 'three/tsl';
import { STEP } from '../event/script.js';
import { GRID, STREET_STEP, groundHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { gridUv } from '../water/shape.js';
import { createWriter } from '../city/writer.js';
import { torn } from '../city/rubble.js';

const { nx, nz, dx, x0, z0 } = GRID;
const BURSTS = 24;
/** In metres: the load of a front lies this deep behind its edge, and every piece keeps to a place of its own in there. */
const LOAD = 14;
const LOOK = 18;
const FOOT = 2.6;
const STEEPEST = 0.6;
const CLIMB = 4;
export const DUST = { glass: 0, wood: 1, brick: 2, pale: 3 };
const [WAITING, AFLOAT, LYING, FLYING] = [0, 1, 2, 3];

const plate = (points, thick) => (w) => {
  const top = points.map(([x, z]) => w.point([x, thick, z], [0, 1, 0]));
  const low = points.map(([x, z]) => w.point([x, -thick, z], [0, -1, 0]));
  for (let k = 1; k < points.length - 1; k++) { w.triangle(top[0], top[k + 1], top[k]); w.triangle(low[0], low[k], low[k + 1]); }
  points.forEach(([x, z], k) => { const [a, b] = points[(k + 1) % points.length]; w.quad([[x, -thick, z], [a, -thick, b], [a, thick, b], [x, thick, z]], [x + a, 0, z + b]); });
};
// All boards are one long unit and get their size from the card, so nails and teeth are drawn at their share of it.
const board = (seed, wide, thick, nails = 0) => (w) => {
  const random = randomFrom(seed);
  torn(w, random, 1, wide, thick);
  for (let k = 0; k < nails; k++) {
    const [x, z] = [(random() - 0.5) * 0.7, (random() - 0.5) * wide * 0.6];
    w.box([x - 0.0016, thick / 2, z - 0.0016], [x + 0.0016, thick / 2 + 0.02 + random() * 0.02, z + 0.0016]);
  }
};
function brokenFurniture(w) {
  w.box([-0.5, -0.16, -0.2], [0.42, -0.135, 0.2]);
  w.box([-0.5, -0.135, -0.2], [-0.475, 0.2, 0.17]);
  w.box([0.02, -0.135, -0.2], [0.045, 0.13, 0.2]);
  w.quad([[-0.475, -0.135, -0.2], [0.42, -0.135, -0.2], [0.26, 0.17, -0.2], [-0.475, 0.2, -0.2]], [0, 0, -1]);
  w.quad([[-0.475, -0.135, -0.19], [0.42, -0.135, -0.19], [0.26, 0.17, -0.19], [-0.475, 0.2, -0.19]], [0, 0, 1]);
  for (const [x, z] of [[-0.46, -0.17], [0.36, 0.16]]) w.box([x, -0.34, z], [x + 0.03, -0.16, z + 0.03]);
}

const SHAPES = [
  { count: 7000, size: [0.3, 2.6], look: 0, write: board(3, 0.085, 0.017) },
  { count: 6000, size: [0.25, 2.1], look: 0, write: board(5, 0.032, 0.024, 3) },
  { count: 4000, size: [0.4, 1.7], look: 0, write: board(9, 0.15, 0.014, 2) },
  { count: 12000, size: [0.12, 0.75], look: 1, write: plate([[-0.5, -0.09], [0.1, -0.16], [0.5, -0.03], [0.2, 0.12], [-0.38, 0.15]], 0.02) },
  { count: 13000, size: [0.3, 1.5], look: 2, write: (w) => w.tube([[-0.5, 0, 0], [-0.1, 0.02, 0.03], [0.5, 0, -0.02]], [0.007, 0.011, 0.005], 4) },
  { count: 11000, size: [0.05, 0.22], look: 3, write: plate([[-0.5, 0], [-0.2, -0.3], [0.3, -0.24], [0.5, 0.05], [0.1, 0.32], [-0.3, 0.2]], 0.012) },
  { count: 3200, size: [0.12, 0.75], look: 4, write: plate([[-0.5, -0.3], [0.35, -0.34], [0.5, 0.2], [0.05, 0.36], [-0.42, 0.25]], 0.06) },
  { count: 1800, size: [0.2, 0.3], look: 5, write: (w) => w.lathe([0, -0.5, 0], [[0, 0], [0.13, 0.01], [0.14, 0.1], [0.14, 0.62], [0.05, 0.85], [0.05, 1], [0, 1]], 7) },
  { count: 1200, size: [0.35, 1.05], look: 6, write: brokenFurniture },
  { count: 7000, size: [0.04, 0.2], look: 7, write: plate([[-0.5, -0.2], [0.2, -0.42], [0.5, 0.1], [-0.1, 0.45]], 0.035), shard: true },
];
const LOOSE = SHAPES.filter((s) => !s.shard).reduce((n, s) => n + s.count, 0);
const BOARDS = SHAPES.slice(0, 3).reduce((n, s) => n + s.count, 0);
const TOTAL = SHAPES.reduce((n, s) => n + s.count, 0);

export function rubbishHomes(buildings, count, seed = 71) {
  const random = randomFrom(seed);
  const out = new Float32Array(count * 4);
  const inWall = (x, z) => buildings.some((b) => x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3);
  for (let k = 0; k < count;) {
    // Some of it on the beach and the promenade, or the wall of water that crosses them is clean until the first street.
    const early = random() < 0.16;
    const x = early ? 30 + random() * 35 : 48 - 75 * Math.log(1 - random() * 0.93);
    const near = !early && random() < 0.72;
    // Most of it starts in the streets and the more so in the middle one, because the front gathers what lies on its way.
    const street = random() < 0.24 ? 0 : Math.floor(random() * 5) - 2;
    const z = near ? street * STREET_STEP + (random() - 0.5) * 11 : (random() - 0.5) * 290;
    if (x > 280 || inWall(x, z)) continue;
    out.set([x, groundHeight(x, z), z, random()], k * 4);
    k++;
  }
  return out;
}

export function createRubbish(renderer, { sim, shape, buildings, scene }) {
  const buffer = (width = 4, data = new Float32Array(TOTAL * width)) => new StorageBufferAttribute(data, width);
  const homes = new Float32Array(TOTAL * 4);
  homes.set(rubbishHomes(buildings, LOOSE));
  const attributes = { rubbish: buffer(), rubbishSpeed: buffer() };
  const [home, place, speed] = [buffer(4, homes), attributes.rubbish, attributes.rubbishSpeed].map((a) => storage(a, 'vec4', TOTAL));
  const drawn = [buffer(), buffer(), buffer(), buffer()];
  const [pose, turn, poseBefore, turnBefore] = drawn.map((a) => storage(a, 'vec4', TOTAL));
  const [poseSeen, turnSeen, poseWas, turnWas] = drawn.map((a) => storage(a, 'vec4', TOTAL).toReadOnly());
  const { state } = sim.solver;
  const step = uniform(0, 'uint');
  const now = uniform(0);
  const bursts = [0, 1, 2].map(() => uniformArray(Array.from({ length: BURSTS }, () => new Vector4()), 'vec4'));
  const queued = uniform(0, 'int');
  let waiting = [];
  let nextShard = 0;

  const cellAt = (xz) => state.element(xz.y.sub(z0).div(dx).toInt().clamp(0, nz - 1).mul(nx).add(xz.x.sub(x0).div(dx).toInt().clamp(0, nx - 1)));
  const me = uint(instanceIndex);
  const seedOf = (k) => hash(me.mul(uint(7)).add(uint(k)));

  const move = Fn(() => {
    const p = place.element(instanceIndex).toVar();
    const v = speed.element(instanceIndex).toVar();
    const base = home.element(instanceIndex).toVar();
    const isShard = int(instanceIndex).greaterThanEqual(LOOSE);
    If(isShard, () => {
      Loop({ start: int(0), end: queued, type: 'int', name: 'k' }, ({ k }) => {
        const a = bursts[0].element(k).toVar();
        const b = bursts[1].element(k).toVar();
        const c = bursts[2].element(k).toVar();
        const mine = float(int(instanceIndex).sub(LOOSE));
        If(mine.greaterThanEqual(a.w).and(mine.lessThan(b.w)), () => {
          const r = (n) => hash(me.mul(uint(31)).add(uint(n)).add(step.mul(uint(977)))).sub(0.5);
          p.assign(vec4(a.xyz.add(vec3(r(1), r(2), r(3)).mul(c.xyz)), FLYING));
          v.assign(vec4(b.xyz.mul(r(4).add(1)).add(vec3(r(5), r(6).add(0.3), r(7)).mul(2.6)), c.w));
        });
      });
    }).Else(() => {
      If(p.w.lessThan(0.5), () => {
        // Half of it comes up later, because timber is torn loose under water for as long as the flood runs.
        const late = base.w.mul(7).fract().sub(0.5).max(0).mul(90);
        If(cellAt(base.xz).x.greaterThan(0.14), () => {
          p.y.addAssign(STEP);
          If(p.y.greaterThan(late), () => {
            p.assign(vec4(base.xyz, AFLOAT));
            v.assign(vec4(0, select(late.greaterThan(0), -1.5, 0), 0, 0));
          });
        });
      });
    });
    const here = cellAt(p.xz).toVar();
    const level = here.x.add(here.w).toVar();
    If(p.w.greaterThan(FLYING - 0.5), () => {
      v.y.subAssign(9.81 * STEP);
      v.xyz.mulAssign(1 - 0.5 * STEP);
      p.xyz.addAssign(v.xyz.mul(STEP));
      // Inside a falling house the ground still stands high for a moment, and splinters must not come to lie on top of it.
      const inWreck = here.w.greaterThan(p.y.add(0.5));
      If(inWreck, () => { v.y.assign(max(v.y, -1.2)); });
      If(inWreck.not().and(p.y.lessThan(level)), () => { p.w.assign(select(here.x.greaterThan(0.1), select(v.w.greaterThan(0.5).and(v.w.lessThan(1.5)), AFLOAT, LYING), LYING)); p.y.assign(max(level, here.w)); });
    }).ElseIf(p.w.greaterThan(0.5), () => {
      const water = here.yz.div(max(here.x, 0.06)).toVar();
      const fast = water.length().toVar();
      If(p.w.greaterThan(LYING - 0.5), () => {
        If(isShard.not().and(here.x.greaterThan(0.12)).and(fast.greaterThan(0.7)), () => { p.w.assign(AFLOAT); });
      }).Else(() => {
        const wander = vec2(sin(now.mul(1.7).add(base.w.mul(90))), cos(now.mul(1.3).add(base.w.mul(70)))).mul(fast.mul(0.09).add(0.03));
        // Drawn together in lines along the current, because slowly rolling water does that to all real flotsam.
        const way = water.div(max(fast, 0.05)).toVar();
        const across = p.x.mul(way.y.negate()).add(p.z.mul(way.x));
        const rolls = sin(across.mul(1.15).add(sin(p.x.mul(0.11).add(p.z.mul(0.07))).mul(2.2))).mul(smoothstep(0.3, 1.6, fast)).mul(0.42);
        // Held back to a place of its own, because rubbish that only runs with the water ends up at the very edge as one dry heap.
        const edge = float(-1).toVar();
        If(isShard.not().and(fast.greaterThan(4)), () => {
          Loop({ start: int(0), end: int(LOOK), type: 'int', name: 'm' }, ({ m }) => {
            const ahead = float(m).add(seedOf(11));
            const there = cellAt(p.xz.add(way.mul(ahead))).toVar();
            If(there.w.greaterThan(level.add(0.4)), () => { Break(); });
            If(there.x.lessThan(0.15), () => { edge.assign(ahead); Break(); });
          });
        });
        const atFront = edge.greaterThan(-0.5);
        const place = seedOf(10).pow(1.6).mul(LOAD);
        const haste = select(atFront, edge.sub(place).mul(0.12).clamp(-0.35, 0.35), seedOf(3).mul(0.05));
        If(isShard.not(), () => { v.w.assign(mix(v.w, select(atFront, smoothstep(LOOK, LOAD * 0.6, edge), 0), 0.05)); });
        const goal = water.mul(haste.add(1)).add(wander).add(vec2(way.y.negate(), way.x).mul(rolls));
        v.xz.assign(mix(v.xz, goal, 0.12));
        const reach = v.xz.mul(STEP);
        // Not by the water alone, because thrown up at a house front it stands higher than the roof for a moment, and pieces that
        // went in up there hung on the wall of the house.
        const open = (xz) => cellAt(xz).w.lessThan(min(level.add(0.4), here.w.add(CLIMB)));
        If(open(vec2(p.x.add(reach.x), p.z)), () => { p.x.addAssign(reach.x); }).Else(() => { v.x.mulAssign(-0.2); });
        If(open(vec2(p.x, p.z.add(reach.y))), () => { p.z.addAssign(reach.y); }).Else(() => { v.z.mulAssign(-0.2); });
        If(here.x.lessThan(0.035).and(here.w.lessThan(p.y.add(1))), () => { p.w.assign(LYING); v.xz.assign(vec2(0)); });
        v.y.addAssign(STEP);
      });
      p.y.assign(max(level, here.w));
    });
    place.element(instanceIndex).assign(p);
    speed.element(instanceIndex).assign(v);
  })().compute(TOTAL);

  const wipe = Fn(() => {
    for (const one of [place, speed]) one.element(instanceIndex).assign(vec4(0));
  })().compute(TOTAL);

  const settle = Fn(() => {
    poseBefore.element(instanceIndex).assign(pose.element(instanceIndex));
    turnBefore.element(instanceIndex).assign(turn.element(instanceIndex));
    const p = place.element(instanceIndex).toVar();
    const v = speed.element(instanceIndex).toVar();
    const [one, two, three] = [seedOf(1).toVar(), seedOf(2), seedOf(4)];
    const afloat = p.w.greaterThan(0.5).and(p.w.lessThan(1.5));
    const at = p.xyz.toVar();
    const up = vec3(0, 1, 0).toVar();
    const loose = float(0.1).toVar();
    const sway = vec3(0).toVar();
    const inFront = select(int(instanceIndex).greaterThanEqual(LOOSE), 0, v.w).toVar();
    // A third of it is soaked and goes under after a while, so that the ground is not bare once the water has gone.
    const sunk = smoothstep(0, 1, v.y.sub(one.mul(110).add(6)).div(5)).mul(select(two.lessThan(0.33), 1, 0)).max(smoothstep(0, -1.5, v.y)).toVar();
    If(afloat, () => {
      // The drawn foot of the wall runs a little ahead of the water that carries the pieces, and would push along bare.
      const before = v.xz.div(v.xz.length().max(0.5)).mul(smoothstep(0.4, 0, seedOf(10)).mul(FOOT)).mul(inFront);
      const base = cellAt(p.xz).toVar();
      // Not into a house, because its ground is the roof and the piece would lie up there.
      const free = cellAt(p.xz.add(before)).w.lessThan(min(base.x.add(base.w).add(0.4), base.w.add(CLIMB)));
      const q = p.xz.add(select(free, before, vec2(0))).toVar();
      const s = shape.surface(q, float(0.5)).toVar();
      const [a, b] = [shape.surface(q.add(vec2(0.6, 0)), float(0.5)), shape.surface(q.add(vec2(0, 0.6)), float(0.5))];
      const faces = normalize(cross(b.sub(s), a.sub(s))).toVar();
      // Never down and never quite level, because where the crest leans over its foot the surface faces the ground: pushed in against
      // that a piece came out over the water, and a board that lay on it stood on end.
      up.assign(normalize(vec3(faces.x, faces.y.abs().max(STEEPEST), faces.z)));
      const ground = cellAt(q).w;
      const churned = texture(sim.dress.fields, gridUv(q), 0).toVar();
      // In the wall a piece rolls under and comes up again. Pushed in against the way the surface faces and not down, because
      // on an upright wall a piece that only sinks stays in sight.
      const round = sin(now.mul(one.mul(1.7).add(1.5)).add(two.mul(40)));
      const long = select(int(instanceIndex).lessThan(BOARDS), 0.25, 0);
      const under = smoothstep(0, 0.6, seedOf(8).mul(1.5).sub(0.5).add(long).add(round.mul(0.5))).mul(inFront);
      const inside = s.sub(up.mul(under.mul(1.3).add(inFront.mul(seedOf(9).mul(0.16).add(0.04)))));
      at.assign(vec3(inside.x, mix(max(inside.y, ground), ground, sunk), inside.z));
      loose.assign(min(1, inFront.mul(0.22).add(churned.z.mul(0.2)).add(0.1)));
      sway.assign(vec3(sin(now.mul(three.mul(2).add(1.6)).add(one.mul(50))), 0, cos(now.mul(two.mul(2).add(1.4)).add(three.mul(50)))).mul(inFront.mul(0.3)));
    });
    const flying = p.w.greaterThan(2.5);
    const spin = select(flying, now.mul(seedOf(5).sub(0.5).mul(22)), p.x.mul(0.31).add(p.z.mul(0.23)).mul(one.sub(0.5).mul(2.4)));
    const yaw = one.mul(6.283).add(spin).toVar();
    const lean = vec3(three.sub(0.5), 0, seedOf(6).sub(0.5)).mul(select(flying, 9, loose.mul(2)));
    const axis = normalize(up.add(lean).add(sway).add(vec3(0, 1e-3, 0)));
    const tip = normalize(vec4(axis.z, 0, axis.x.negate(), axis.y.add(1.001))).toVar();
    // In the front they lie across the way it runs and roll like logs, because laid at random half of them stood up over its crest.
    const run = v.xz.length().toVar();
    const across = vec2(v.z.negate(), v.x.negate()).div(max(run, 0.5)).mul(select(two.greaterThan(0.5), 1, -1));
    const heading = mix(vec2(cos(yaw), sin(yaw)), across, inFront.mul(0.85).mul(smoothstep(1, 4, run))).toVar();
    const half = heading.x.div(max(heading.length(), 1e-3)).clamp(-1, 1).mul(0.5).toVar();
    const flat = vec4(0, sqrt(float(0.5).sub(half)).mul(select(heading.y.lessThan(0), -1, 1)), 0, sqrt(half.add(0.5))).toVar();
    turn.element(instanceIndex).assign(vec4(tip.xyz.mul(flat.w).add(flat.xyz.mul(tip.w)).add(cross(tip.xyz, flat.xyz)), tip.w.mul(flat.w).sub(tip.xyz.dot(flat.xyz))));
    const kind = v.w;
    pose.element(instanceIndex).assign(vec4(at.add(vec3(0, 0.012, 0)), select(p.w.greaterThan(0.5), select(int(instanceIndex).greaterThanEqual(LOOSE), kind.mul(4).add(1.5), 1), 0)));
  })().compute(TOTAL);

  const turned = (v, q) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
  let from = 0;
  const meshes = SHAPES.map(({ count, size, write, shard, look: k }) => {
    const w = createWriter({ instanced: true });
    w.set({ middle: [0, 0, 0] });
    write(w);
    const geometry = new InstancedBufferGeometry().copy(w.geometry());
    geometry.instanceCount = count;
    const material = new MeshStandardNodeMaterial({ side: DoubleSide });
    const id = instanceIndex.add(uint(from));
    from += count;
    const seed = (n) => hash(id.mul(uint(17)).add(uint(n)));
    const scale = mix(size[0], size[1], seed(1).pow(2)).toVar();
    const [p, q] = [poseSeen.element(id), turnSeen.element(id)];
    const wide = shard ? select(p.w.sub(5.5).abs().lessThan(1.2), vec3(2.6, 1, 0.4), vec3(1)) : vec3(1, seed(2).add(0.6), seed(3).mul(1.1).add(0.55));
    material.positionNode = Fn((_, builder) => {
      const local = positionGeometry.mul(wide).mul(scale);
      if (builder.needsPreviousData()) positionPrevious.assign(turned(local, turnWas.element(id)).add(poseWas.element(id).xyz));
      return select(p.w.greaterThan(0.01), turned(local, q).add(p.xyz), vec3(0, -900, 0));
    })();
    const n = varying(turned(normalGeometry, q));
    material.normalNode = transformNormalToView(normalize(n));
    const [a, b, c] = [varying(seed(5)), varying(seed(6)), varying(p.w)];
    const wood = mix(mix(vec3(0.13, 0.1, 0.07), vec3(0.3, 0.26, 0.2), a), mix(vec3(0.2, 0.13, 0.075), vec3(0.33, 0.31, 0.28), a), b);
    const spot = varying(positionGeometry.mul(wide).mul(scale));
    const fibre = mx_noise_float(vec3(spot.x.mul(2.2), spot.z.mul(75), a.mul(90)));
    const blot = mx_noise_float(vec3(spot.x.mul(3.1), spot.z.mul(9), b.mul(70)));
    const grain = fibre.mul(0.34).add(blot.mul(0.4)).add(0.92);
    const paint = mix(vec3(0.33, 0.35, 0.34), mix(vec3(0.1, 0.2, 0.25), vec3(0.3, 0.09, 0.055), a.greaterThan(0.6).select(1, 0)), a.greaterThan(0.3).select(1, 0));
    let color = mix(wood, paint, smoothstep(0.02, 0.2, blot.add(fibre.mul(0.4)).add(0.1)).mul(b.greaterThan(0.72).select(0.85, 0))).mul(grain);
    // Paler at the ends, because those are fresh breaks and the faces are weathered.
    if (k === 0) color = color.mul(smoothstep(0.36, 0.5, varying(positionGeometry.x).abs()).mul(fibre.add(0.6)).mul(0.6).add(1));
    if (k === 2) color = mix(vec3(0.2, 0.16, 0.08), vec3(0.11, 0.1, 0.045), a);
    if (k === 3) color = mix(mix(vec3(0.07, 0.085, 0.03), vec3(0.17, 0.11, 0.05), a), mix(vec3(0.42, 0.4, 0.35), vec3(0.12, 0.17, 0.22), a.mul(3).fract()), b.greaterThan(0.72).select(1, 0));
    if (k === 4) color = mix(vec3(0.5, 0.48, 0.42), vec3(0.24, 0.16, 0.11), b.greaterThan(0.4).select(1, 0)).mul(a.mul(0.5).add(0.6));
    if (k === 5) color = mix(vec3(0.42, 0.44, 0.42), mix(vec3(0.06, 0.16, 0.08), vec3(0.4, 0.1, 0.06), a.mul(5).fract()), b.greaterThan(0.6).select(1, 0));
    if (k === 6) color = mix(vec3(0.24, 0.15, 0.09), mix(vec3(0.42, 0.4, 0.36), vec3(0.16, 0.24, 0.27), a.mul(4).fract()), b.greaterThan(0.55).select(1, 0));
    if (shard) {
      const is = (kind) => c.sub(kind * 4 + 1.5).abs().lessThan(1.2);
      color = select(is(0), vec3(0.34, 0.42, 0.4), select(is(1), wood, select(is(2), mix(vec3(0.27, 0.12, 0.07), vec3(0.35, 0.3, 0.24), b), vec3(0.4, 0.37, 0.32)))).mul(a.mul(0.5).add(0.7));
    }
    const muddy = varying(seed(9)).mul(0.5).add(0.35);
    material.colorNode = mix(color, vec3(0.13, 0.1, 0.068), muddy).mul(0.5);
    material.roughnessNode = float(k === 5 || shard ? 0.22 : 0.34).add(a.mul(0.2));
    material.metalnessNode = float(0);
    const mesh = new Mesh(geometry, material);
    Object.assign(mesh, { frustumCulled: false, castShadow: false, receiveShadow: true });
    scene.add(mesh);
    return mesh;
  });

  return {
    attributes, meshes,
    drawn: { pose: drawn[0], turn: drawn[1], count: TOTAL, loose: LOOSE, boards: SHAPES.slice(0, 3).map(({ size }, k) => ({ size, until: SHAPES.slice(0, k + 1).reduce((n, s) => n + s.count, 0) })) },
    burst({ at, spread, speed: [u, v2, w], count, kind }) {
      const shards = SHAPES.at(-1).count;
      const many = Math.min(400, Math.round(count));
      if (nextShard + many > shards) nextShard = 0;
      waiting.push([[...at, nextShard], [u, v2, w, nextShard + many], [...spread, kind]]);
      nextShard += many;
    },
    step(time, number) {
      step.value = number % 100000;
      now.value = time;
      const mine = waiting.splice(0, BURSTS);
      mine.forEach((one, i) => one.forEach((values, k) => bursts[k].array[i].set(...values)));
      queued.value = mine.length;
      renderer.compute(move);
    },
    show: () => renderer.compute(settle),
    restart() {
      waiting = [];
      nextShard = 0;
      renderer.compute(wipe);
    },
  };
}
