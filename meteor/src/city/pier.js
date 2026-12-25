import { PIER, PIER_HEAD } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { SHAKEN, markShaken } from '../materials/shaken.js';
import { KIND } from '../materials/solid.js';
import { part } from './masonry.js';
import { createWriter, unit } from './writer.js';

export const LIGHTHOUSE = { x: -9.3, z: (PIER.z0 + PIER.z1) / 2 };
export const PIER_LAMPS = [{ x: 33, z: PIER.z1 - 0.45 }, { x: 4, z: PIER.z1 - 0.45 }];

const STONE = [0.38, 0.35, 0.29];
const IRON = [0.04, 0.045, 0.048];
const ROPE = [0.3, 0.23, 0.13];
const FOOT = -3.3;
const COURSES = [-1.8, -0.35, 0.5, 1.25, 1.94];
const BOLLARDS = [52, 43, 34, 25, 16, 7, -2].flatMap((x) => [[x, PIER.z0 + 0.32], [x - 4.5, PIER.z1 - 0.32]]);

export function writePier(pieces, boats = []) {
  const w = createWriter();
  const beacon = createWriter();
  const random = randomFrom(83);
  const from = pieces.list.length;
  const things = [];
  const paint = (color, kind, shade = 1) => w.set({ color, kind, shade });
  const thing = (name) => {
    const made = { name, ids: [] };
    things.push(made);
    return (at, size, mass, writer = w) => {
      const id = part(pieces, writer, name, at, size, mass);
      made.ids.push(id);
      return id;
    };
  };
  const stone = (lo, hi) => {
    const tone = 0.75 + random() * 0.45;
    if (hi <= -0.3) paint([0.055 * tone, 0.07 * tone, 0.045 * tone], KIND.rock, 0.7);
    else if (hi <= 0.55) paint([0.075 * tone, 0.08 * tone, 0.052 * tone], KIND.smooth, 0.85);
    else paint(STONE.map((v) => v * tone * (lo < 0.6 ? 0.7 : 1)), KIND.concrete);
  };

  const body = thing('pier');
  const run = (from_, to, step, each) => {
    let a = from_;
    while (a < to - 0.01) {
      let b = a + step * (0.75 + random() * 0.5);
      if (to - b < step * 0.6) b = to;
      each(a, b);
      a = b;
    }
  };
  for (const r of [{ ...PIER, x0: PIER_HEAD.x1 }, PIER_HEAD]) {
    // A core behind the joints, so that no water shows through them.
    run(r.x0, r.x1, 9, (a, b) => {
      body([(a + b) / 2, -0.6, (r.z0 + r.z1) / 2], [b - a, 5, r.z1 - r.z0 - 1], 20000);
      paint([0.05, 0.048, 0.04], KIND.concrete, 0.3);
      w.box([a, FOOT, r.z0 + 0.5], [b, PIER.y - 0.3, r.z1 - 0.5], 'xXYzZ');
    });
    let lo = FOOT;
    for (const hi of COURSES) {
      for (const [z, out] of [[r.z0, -1], [r.z1, 1]]) run(r.x0, r.x1, 2.4, (a, b) => {
        const jut = random() * 0.06 - 0.03;
        const [z0, z1] = out < 0 ? [z - jut, z + 0.75] : [z - 0.75, z + jut];
        body([(a + b) / 2, (lo + hi) / 2, (z0 + z1) / 2], [b - a, hi - lo, z1 - z0], 2400);
        stone(lo, hi);
        w.box([a + 0.012, lo + 0.012, z0], [b - 0.012, hi - 0.012, z1]);
      });
      for (const [x, out] of r === PIER_HEAD ? [[r.x0, -1], [r.x1, 1]] : [[r.x1, 1]]) run(r.z0 + 0.75, r.z1 - 0.75, 2, (a, b) => {
        const [x0, x1] = out < 0 ? [x, x + 0.7] : [x - 0.7, x];
        body([(x0 + x1) / 2, (lo + hi) / 2, (a + b) / 2], [x1 - x0, hi - lo, b - a], 2200);
        stone(lo, hi);
        w.box([x0, lo + 0.012, a + 0.012], [x1, hi - 0.012, b - 0.012]);
      });
      lo = hi;
    }
    const lanes = r === PIER_HEAD ? 4 : 3;
    const [z0, z1] = [r.z0 - 0.1, r.z1 + 0.1];
    for (let k = 0; k < lanes; k++) run(r.x0 - (r === PIER_HEAD ? 0.1 : 0), r.x1, 1.7, (a, b) => {
      const [c, d] = [z0 + ((z1 - z0) * k) / lanes, z0 + ((z1 - z0) * (k + 1)) / lanes];
      const top = PIER.y - random() * 0.014;
      body([(a + b) / 2, top - 0.18, (c + d) / 2], [b - a, 0.36, d - c], 800);
      const tone = 0.55 + random() * 0.6;
      paint(STONE.map((v) => v * tone), random() < 0.4 ? KIND.plaster : KIND.concrete);
      w.box([a + 0.012, COURSES.at(-1), c + 0.012], [b - 0.012, top, d - 0.012]);
    });
  }

  const moor = thing('mooring bollard');
  for (const [x, z] of BOLLARDS) {
    moor([x, PIER.y + 0.25, z], [0.4, 0.5, 0.4], 180);
    paint(IRON, KIND.metal);
    w.lathe([x, PIER.y - 0.02, z], [[0.19, 0], [0.16, 0.06], [0.1, 0.12], [0.1, 0.3], [0.19, 0.4], [0.18, 0.47], [0.1, 0.5], [0, 0.51]], 14);
  }

  const rope = thing('rope');
  const cable = (a, b, sag, r = 0.028) => {
    rope([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, (a[2] + b[2]) / 2], [Math.abs(a[0] - b[0]) + 0.1, Math.abs(a[1] - b[1]) + sag, Math.abs(a[2] - b[2]) + 0.1], 6);
    paint(ROPE, KIND.cloth);
    w.tube(Array.from({ length: 15 }, (_, i) => {
      const t = i / 14;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    }), r, 5);
  };
  for (const boat of boats) {
    if (boat.z < 128) continue;
    const big = boat.kind === 'fishingBoat';
    const long = big ? 3.9 : 1.75;
    const sign = Math.cos(boat.yaw) >= 0 ? 1 : -1;
    const end = [boat.x + Math.sin(boat.yaw) * long * sign, big ? 0.75 : 0.36, boat.z + Math.cos(boat.yaw) * long * sign];
    const near = BOLLARDS.filter(([, z]) => z < 150).sort((a, b) => Math.abs(a[0] - end[0]) - Math.abs(b[0] - end[0]))[0];
    cable(end, [near[0], PIER.y + 0.36, near[1]], 0.3 + Math.min(1.2, Math.hypot(near[0] - end[0], near[1] - end[2]) * 0.04));
  }
  for (const [x, z] of [BOLLARDS[2], BOLLARDS[6], BOLLARDS[9]]) {
    const at = [x + 0.75, PIER.y + 0.03, z + (z < 150 ? 0.45 : -0.45)];
    rope(at, [0.8, 0.12, 0.8], 14);
    paint(ROPE, KIND.cloth);
    w.tube(Array.from({ length: 90 }, (_, i) => {
      const a = i * 0.45;
      const r = 0.36 - i * 0.0028;
      return [at[0] + Math.cos(a) * r, at[1] + (i % 13) * 0.0016 + i * 0.0004, at[2] + Math.sin(a) * r];
    }), 0.027, 5);
  }

  const nets = thing('net heap');
  for (const [x, z, wide, color] of [[45, 151.2, 1.2, [0.03, 0.11, 0.1]], [20.5, 151.1, 0.95, [0.13, 0.065, 0.035]], [18.9, 151.4, 0.7, [0.03, 0.09, 0.12]]]) {
    nets([x, PIER.y + 0.25, z], [wide * 2, 0.5, wide * 1.6], 40);
    paint(color, KIND.cloth);
    const heap = (s, t, lift) => {
      const a = -s * Math.PI * 2;
      const r = t * wide * (1 + 0.18 * Math.sin(a * 3 + x) + 0.09 * Math.sin(a * 7));
      const fold = (0.035 * Math.sin(a * 7 + t * 7) + 0.025 * Math.sin(a * 5 - t * 11)) * Math.sin(t * Math.PI);
      return [x + Math.cos(a) * r, PIER.y + lift + 0.42 * wide * (1 - t * t) + fold, z + Math.sin(a) * r * 0.75];
    };
    w.sheet((s, t) => heap(s, t, 0.005), 40, 9);
    paint(color.map((v) => v * 2.4), KIND.cloth);
    for (let k = 0; k < 11; k++) {
      const s = k / 11;
      w.tube(Array.from({ length: 9 }, (_, i) => heap(s + i * 0.018, i / 8.2, 0.02)), 0.008, 3);
    }
    paint([0.5, 0.16, 0.03], KIND.smooth);
    for (let k = 0; k < 9; k++) w.lathe(heap(k / 9 + 0.03, 0.55 + random() * 0.35, -0.02), [[0, 0], [0.065, 0.03], [0.075, 0.07], [0.065, 0.11], [0, 0.13]], 9);
  }

  const lamp = thing('pier lamp');
  for (const { x, z } of PIER_LAMPS) {
    markShaken(pieces, lamp([x, PIER.y + 1.8, z], [0.5, 3.6, 0.5], 70), SHAKEN.pierLamp);
    paint(IRON, KIND.metal);
    w.lathe([x, PIER.y - 0.02, z], [[0.17, 0], [0.11, 0.1], [0.06, 0.2], [0.045, 3.05]], 10);
    w.lathe([x, PIER.y + 3, z], [[0.05, 0], [0.13, 0.08]], 8);
    w.lathe([x, PIER.y + 3.46, z], [[0.22, 0], [0.12, 0.1], [0, 0.2]], 8);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      w.tube([[x + Math.cos(a) * 0.12, PIER.y + 3.08, z + Math.sin(a) * 0.12], [x + Math.cos(a) * 0.18, PIER.y + 3.47, z + Math.sin(a) * 0.18]], 0.012, 4);
    }
    paint([0.55, 0.31, 0.11], KIND.glow);
    w.lathe([x, PIER.y + 3.09, z], [[0.1, 0], [0.155, 0.37]], 8);
  }

  const { x, z } = LIGHTHOUSE;
  const y = PIER.y;
  const tower = thing('lighthouse');
  const radius = (h) => 1.55 - (h / 6.6) * 0.45;
  const WHITE = [0.68, 0.66, 0.6];
  const RED = [0.46, 0.05, 0.03];
  tower([x, y + 0.2, z], [3.6, 0.4, 3.6], 4000);
  paint(STONE, KIND.concrete);
  w.lathe([x, y - 0.02, z], [[1.85, 0], [1.85, 0.3], [1.85, 0.3], [1.55, 0.36]], 32);
  for (const [lo, hi, color] of [[0.34, 2, WHITE], [2, 3.5, WHITE], [3.5, 4.8, RED], [4.8, 6.6, WHITE]]) {
    tower([x, y + (lo + hi) / 2, z], [radius(lo) * 2, hi - lo, radius(lo) * 2], 5200);
    paint(color, KIND.plaster);
    w.lathe([x, y, z], [[radius(lo), lo], [radius(hi), hi]], 32);
  }
  tower([x + 1.5, y + 1.35, z], [0.3, 2, 0.9], 70);
  paint([0.05, 0.11, 0.13], KIND.planks);
  w.box([x + 1.3, y + 0.34, z - 0.42], [x + radius(0.34) + 0.03, y + 2.2, z + 0.42]);
  paint(STONE, KIND.concrete);
  w.box([x + 1.25, y + 2.2, z - 0.56], [x + radius(0.34) + 0.08, y + 2.38, z + 0.56]);
  tower([x + 1.2, y + 4.15, z], [0.2, 0.6, 0.4], 20);
  paint([0.02, 0.025, 0.03], KIND.gloss);
  w.box([x + 1, y + 3.9, z - 0.17], [x + radius(3.9) + 0.015, y + 4.45, z + 0.17]);

  tower([x, y + 6.75, z], [3.2, 0.3, 3.2], 2600);
  paint(STONE, KIND.concrete);
  w.lathe([x, y, z], [[1.1, 6.45], [1.6, 6.66], [1.6, 6.66], [1.6, 6.84], [1.6, 6.84], [0.9, 6.86]], 32);
  tower([x, y + 7.3, z], [3, 0.9, 3], 120);
  paint(IRON, KIND.metal);
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    w.tube([[x + Math.cos(a) * 1.5, y + 6.84, z + Math.sin(a) * 1.5], [x + Math.cos(a) * 1.5, y + 7.7, z + Math.sin(a) * 1.5]], 0.018, 4);
  }
  for (const h of [7.3, 7.72]) w.tube(Array.from({ length: 33 }, (_, i) => [x + Math.cos((i / 32) * Math.PI * 2) * 1.5, y + h, z + Math.sin((i / 32) * Math.PI * 2) * 1.5]), 0.025, 5);
  tower([x, y + 7.55, z], [1.8, 1.4, 1.8], 200);
  paint(WHITE, KIND.smooth);
  w.lathe([x, y, z], [[0.86, 6.85], [0.86, 7.05]], 24);
  paint(IRON, KIND.metal);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    w.tube([[x + Math.cos(a) * 0.83, y + 7.05, z + Math.sin(a) * 0.83], [x + Math.cos(a) * 0.83, y + 8.15, z + Math.sin(a) * 0.83]], 0.028, 5);
  }
  tower([x, y + 7.6, z], [1.6, 1.1, 1.6], 60, beacon);
  beacon.set({ color: [1, 1, 1], kind: 0, shade: 1 });
  beacon.lathe([x, y, z], [[0.8, 7.05], [0.8, 8.15]], 24);
  tower([x, y + 8.6, z], [2.1, 1, 2.1], 300);
  paint(RED, KIND.smooth);
  w.lathe([x, y, z], [[0.8, 8.13], [1.08, 8.15], [1.08, 8.24], [1.08, 8.24], [0.9, 8.5], [0.55, 8.76], [0.14, 8.9], [0.14, 9.02], [0.2, 9.12], [0.1, 9.24], [0, 9.26]], 28);
  paint(IRON, KIND.metal);
  w.tube([[x, y + 9.2, z], [x, y + 9.75, z]], 0.018, 5);
  w.quad([[x, y + 9.6, z], [x + 0.34, y + 9.66, z], [x, y + 9.73, z]], unit([0, 0, 1]));
  w.quad([[x, y + 9.6, z], [x + 0.34, y + 9.66, z], [x, y + 9.73, z]], [0, 0, -1]);

  const lights = PIER_LAMPS.map((p) => ({ x: p.x, z: p.z - 0.1, y: PIER.y + 3.35, power: 32, reach: 13 }));
  const walls = [{ x0: x - 1.8, x1: x + 1.8, z0: z - 1.8, z1: z + 1.8, y0: -5, y1: y + 9.5 }];
  return { writer: w, beacon, from, to: pieces.list.length, lights, blocks: [], walls, things };
}
