import { MAIN, TERRACE, TOWN, groundHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';

// Under the first view. Everything here has to stay below the line from the terrace to the roofs of the town.
export const SLOPE = { x0: TOWN.x1 + 24, x1: TERRACE.x0 - 2, bands: [[MAIN.z + MAIN.half + 3.6, 76], [-52, MAIN.z - MAIN.half - 3.6]] };
const PATH = [[395, 34], [388, 31], [382, 26], [374, 30], [366, 24], [357, 27], [349, 19], [340, 23], [331, 17]];
const ROWS = [337, 348, 359, 369, 379, 389];
const PATH_WIDE = 1.1;

function pathPoints() {
  const out = [];
  for (let i = 0; i + 1 < PATH.length; i++) {
    const [a, b, c, d] = [PATH[Math.max(0, i - 1)], PATH[i], PATH[i + 1], PATH[Math.min(PATH.length - 1, i + 2)]];
    const count = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      out.push([0, 1].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t)));
    }
  }
  out.push(PATH.at(-1));
  return out;
}

export function slopePlan(seed = 97) {
  const random = randomFrom(seed);
  const path = pathPoints();
  const offPath = (x, z, room) => path.every(([px, pz]) => Math.hypot(px - x, pz - z) > room);
  const rowAt = (i, z) => ROWS[i] + Math.sin(z * 0.11 + i * 2.1) * 2 + Math.sin(z * 0.37 + i) * 0.45;
  const walls = [];
  const beds = [];
  const olives = [];
  const cypresses = [];
  const shrubs = [];
  const crops = [];
  const tufts = [];

  for (const [band, [z0, z1]] of SLOPE.bands.entries()) {
    for (let i = 0; i < ROWS.length; i++) {
      let z = z0 + random() * 4;
      while (z < z1 - 4) {
        const end = Math.min(z1, z + 16 + random() * 22);
        const count = Math.ceil((end - z) / 1.5);
        let run = [];
        for (let k = 0; k <= count; k++) {
          const v = z + ((end - z) * k) / count;
          const x = rowAt(i, v);
          if (offPath(x, v, 1.6)) run.push([x, v]);
          else {
            if (run.length > 1) walls.push(run);
            run = [];
          }
        }
        if (run.length > 1) walls.push(run);
        z = end + 1.5 + random() * 2.5;
      }
    }
    for (let i = 0; i + 1 < ROWS.length; i++) {
      const garden = band === 0 && (i === 2 || i === 4);
      if (garden) {
        for (let lane = 2.6; lane < 8; lane += 1.7) {
          const [from, to] = [z0 + 2 + random() * 6, z1 - 24 - random() * 14];
          const run = [];
          for (let v = from; v < to; v += 1.2) {
            const x = rowAt(i, v) + lane;
            if (!offPath(x, v, 1.3)) continue;
            run.push([x, v]);
            if (random() < 0.75) crops.push([x + (random() - 0.5) * 0.25, v + (random() - 0.5) * 0.4]);
          }
          beds.push(run);
        }
      }
      for (let z = z0 + 1.5 + random() * 4; z < z1 - 2; z += 4.6 + random() * 3.5) {
        const x = (rowAt(i, z) + rowAt(i + 1, z)) / 2 + (random() - 0.5) * 3;
        if (garden && z < z1 - 26) continue;
        if (random() < 0.2 || !offPath(x, z, 2.4)) continue;
        olives.push([x, z, Math.floor(random() * 3)]);
      }
    }
    const sides = band === 0 ? [[44, 74, 11]] : [[-50, -26, 7]];
    for (const [from, to, many] of sides) {
      for (let k = 0; k < many; k++) {
        const [x, z] = [SLOPE.x0 + 4 + random() * 60, from + random() * (to - from)];
        if (offPath(x, z, 2)) cypresses.push([x, z, random() < 0.5 ? 0 : 1]);
      }
    }
    for (let k = 0; k < 150; k++) {
      const [x, z] = [SLOPE.x0 + random() * (SLOPE.x1 - SLOPE.x0), z0 + random() * (z1 - z0)];
      const row = ROWS.findIndex((_, i) => Math.abs(rowAt(i, z) - x) < 2.2);
      if (offPath(x, z, 1.6) && (row >= 0 || random() < 0.2)) shrubs.push([x, z]);
    }
    for (let k = 0; k < (band ? 300 : 800); k++) {
      const [x, z] = [SLOPE.x0 - 6 + random() ** 0.7 * (SLOPE.x1 - SLOPE.x0 + 6), z0 + random() * (z1 - z0)];
      if (offPath(x, z, 0.8)) tufts.push([x, z]);
    }
  }
  return { path, walls, beds, olives, cypresses, shrubs, crops, tufts };
}

function strip(writer, points, half, lift) {
  const at = (i, side) => {
    const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [x, z] = [points[i][0] - ((b[1] - a[1]) / long) * half * side, points[i][1] + ((b[0] - a[0]) / long) * half * side];
    return [x, groundHeight(x, z) + lift, z];
  };
  for (let i = 0; i + 1 < points.length; i++) writer.quad([at(i, -1), at(i, 1), at(i + 1, 1), at(i + 1, -1)], [0, 1, 0]);
}

export function writeSlope(writer, pen, plan) {
  const random = randomFrom(41);
  const stone = () => {
    const tone = 0.82 + random() * 0.36;
    return [0.25 * tone, 0.2 * tone, (0.13 + random() * 0.02) * tone];
  };
  writer.set({ ...pen, color: [0.42, 0.34, 0.22], kind: KIND.concrete, shade: 1 });
  strip(writer, plan.path, PATH_WIDE / 2, 0.1);
  writer.set({ color: [0.13, 0.085, 0.052], kind: KIND.rock });
  for (const bed of plan.beds) if (bed.length > 1) strip(writer, bed, 0.55, 0.09);
  writer.set({ kind: KIND.rock });
  for (const run of plan.walls) {
    for (let course = 0; course < 3; course++) {
      for (let i = 0; i + 1 < run.length; i++) {
        const [a, b] = [run[i], run[i + 1]];
        let t = 0;
        while (t < 1) {
          const next = Math.min(1, t + 0.13 + random() * 0.22);
          const [x, z] = [a[0] + (b[0] - a[0]) * ((t + next) / 2) + (random() - 0.5) * 0.07, a[1] + (b[1] - a[1]) * ((t + next) / 2)];
          const foot = groundHeight(x, z) - 0.15 + course * 0.19;
          // Each stone reaches into its neighbours, because with gaps a wall reads from the terrace as a row of crates.
          const half = ((next - t) * Math.hypot(b[0] - a[0], b[1] - a[1])) / 2 + 0.06;
          const wide = 0.22 - course * 0.04 + random() * 0.05;
          writer.set({ color: stone(), shade: 0.72 + course * 0.14 });
          writer.box([x - wide, foot, z - half], [x + wide, foot + 0.2 + random() * (course === 2 ? 0.16 : 0.07), z + half], 'xXYzZ');
          t = next;
        }
      }
    }
  }
}
