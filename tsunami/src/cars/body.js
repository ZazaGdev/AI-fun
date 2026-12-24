import { clamp, mix, smooth } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';

export const BODIES = {
  hatchback: {
    long: 3.95, wide: 1.72, wheel: 0.305, axles: [-1.21, 1.27], mass: 1080, belt: [0.86, 0.95], nose: 0.62, tail: 0.9,
    top: [[-1.97, 0.6], [-1.9, 0.72], [-1.6, 0.83], [-0.98, 0.96], [-0.28, 1.4], [0.25, 1.47], [1.05, 1.44], [1.5, 1.32], [1.83, 0.98], [1.94, 0.86], [1.975, 0.66]],
    glass: { from: -0.93, to: 1.72, posts: [0.1, 1.02] }, cabin: [-0.98, 1.78],
  },
  saloon: {
    long: 4.45, wide: 1.76, wheel: 0.315, axles: [-1.36, 1.32], mass: 1330, belt: [0.88, 0.97], nose: 0.6, tail: 0.92,
    top: [[-2.22, 0.58], [-2.14, 0.71], [-1.8, 0.82], [-1.02, 0.95], [-0.3, 1.37], [0.2, 1.44], [0.85, 1.41], [1.62, 1.03], [1.72, 1.0], [2.1, 0.97], [2.19, 0.88], [2.225, 0.64]],
    glass: { from: -0.98, to: 1.56, posts: [0.12, 1.0] }, cabin: [-1.02, 1.64],
  },
  van: {
    long: 4.75, wide: 1.84, wheel: 0.325, axles: [-1.55, 1.45], mass: 1750, belt: [1.02, 1.08], nose: 0.66, tail: 1.0,
    top: [[-2.375, 0.62], [-2.3, 0.86], [-2.02, 1.02], [-1.62, 1.15], [-0.98, 1.78], [-0.6, 1.9], [0, 1.94], [2.05, 1.92], [2.27, 1.86], [2.34, 1.6], [2.375, 0.66]],
    glass: { from: -1.55, to: -0.12, posts: [] }, cabin: [-1.62, 2.3], cargo: true,
  },
  pickup: {
    long: 4.95, wide: 1.8, wheel: 0.35, axles: [-1.52, 1.5], mass: 1650, belt: [0.99, 1.05], nose: 0.72, tail: 0.95, lift: 0.08,
    top: [[-2.475, 0.7], [-2.4, 0.86], [-2.05, 0.96], [-1.2, 1.06], [-0.62, 1.55], [-0.2, 1.64], [0.3, 1.61], [0.5, 1.5], [0.6, 1.08], [0.66, 1.06], [2.38, 1.04], [2.44, 1.0], [2.475, 0.72]],
    glass: { from: -1.15, to: 0.42, posts: [] }, cabin: [-1.2, 0.56], bed: [0.74, 2.36],
  },
};

// Monotone cubic, because straight pieces show as creases across a shiny bonnet.
function line(points) {
  const slope = (i) => {
    if (i <= 0 || i >= points.length - 1) return 0;
    const a = (points[i][1] - points[i - 1][1]) / (points[i][0] - points[i - 1][0]);
    const b = (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]);
    return a * b <= 0 ? (a + b) * 0.12 : (2 * a * b) / (a + b);
  };
  return (z) => {
    if (z <= points[0][0]) return points[0][1];
    const k = points.findIndex(([at]) => at >= z);
    if (k < 0) return points.at(-1)[1];
    const [[z0, a], [z1, b]] = [points[k - 1], points[k]];
    const span = z1 - z0;
    const u = (z - z0) / span;
    return a * (1 + 2 * u) * (1 - u) ** 2 + slope(k - 1) * span * u * (1 - u) ** 2 + b * u * u * (3 - 2 * u) + slope(k) * span * u * u * (u - 1);
  };
}

export function shapeOf(spec) {
  const top = line(spec.top);
  const half = spec.long / 2;
  const sill = 0.2 + (spec.lift ?? 0) * 1.5;
  const belt = (z) => mix(spec.belt[0], spec.belt[1], smooth(-1.2, 1.4, z));
  const plan = (z) => {
    const ahead = smooth(half - 0.75, half, Math.abs(z));
    const round = Math.sqrt(Math.max(0, 1 - ((Math.max(0, Math.abs(z) - half + 0.42)) / 0.42) ** 2.6));
    return (spec.wide / 2) * (1 - 0.05 * ahead) * (0.8 + 0.2 * round);
  };
  const arch = (z) => {
    for (const axle of spec.axles) {
      const d = Math.abs(z - axle);
      const r = spec.wheel + 0.065;
      if (d < r) return spec.wheel + Math.sqrt(r * r - d * d);
    }
    return 0;
  };
  const at = (z, v, side = 1) => {
    const roof = top(z);
    const low = Math.max(sill, arch(z), sill + 0.16 * smooth(half - 0.5, half, Math.abs(z)));
    const w = plan(z);
    const waist = Math.min(belt(z), roof - 0.035);
    const cabin = clamp((roof - waist) / 0.35, 0, 1);
    let x;
    let y;
    if (v < 0.5) {
      const s = v / 0.5;
      y = mix(low, waist, s);
      const h = (y - sill) / Math.max(0.2, waist - sill);
      x = w * (0.945 + 0.055 * Math.sin(clamp(h, 0, 1) * Math.PI * 0.86 + 0.12)) - 0.014 * smooth(0.5, 0.56, h) * smooth(0.85, 0.7, h);
      x -= 0.05 * smooth(0.86, 1, h);
      if (arch(z) > 0) x += 0.022 * smooth(0.12, 0, y - arch(z));
    } else {
      const s = (v - 0.5) / 0.5;
      const shoulder = w * 0.955 - 0.03;
      const lean = 0.17 * cabin * (spec.cargo ? 0.55 : 1);
      const up = clamp(s / 0.5, 0, 1);
      const over = clamp((s - 0.5) / 0.5, 0, 1);
      const corner = 0.13;
      const edge = shoulder - lean;
      if (s < 0.5) {
        const t = up;
        x = mix(shoulder, edge + corner * 0.25, t) - 0.02 * Math.sin(t * Math.PI) * -cabin;
        y = mix(waist, roof - corner * 0.55 * cabin - 0.012, t);
      } else {
        const a = over;
        x = (edge + corner * 0.25) * Math.cos(a * Math.PI * 0.5);
        y = roof - (corner * 0.55 * cabin + 0.012) * (1 - Math.sin(Math.min(1, a * 1.9) * Math.PI * 0.5)) - 0.028 * (x / Math.max(0.3, edge)) ** 2 + 0.0;
      }
    }
    return [x * side, y, z];
  };
  return { at, top, belt, arch, sill, half, plan };
}

const RED = [0.35, 0.012, 0.01];
const DARK = [0.014, 0.015, 0.016];
const SEAT = [0.06, 0.06, 0.065];

export function writeCar(spec, { solid, glass, printed, corners, fine }) {
  const shape = shapeOf(spec);
  const { half, sill } = shape;
  const steps = fine ? Math.round(spec.long / 0.045) : 34;
  const rows = fine ? [0, 0.06, 0.13, 0.2, 0.26, 0.29, 0.32, 0.36, 0.41, 0.45, 0.48, 0.5, 0.52, 0.56, 0.6, 0.65, 0.7, 0.73, 0.76, 0.79, 0.83, 0.88, 0.94, 1] : [0, 0.2, 0.41, 0.5, 0.55, 0.7, 0.78, 0.88, 1];
  const doorEnds = spec.bed || spec.cargo ? [spec.glass.from + 0.02, spec.bed ? 0.42 : -0.05] : [spec.glass.from + 0.04, ...spec.glass.posts];
  const edges = [...spec.axles.flatMap((a) => [-1, 1].flatMap((s) => [a + s * (spec.wheel + 0.0651), a + s * (spec.wheel + 0.0645), a + s * (spec.wheel + 0.055), a + s * (spec.wheel + 0.03)])), ...(fine ? doorEnds.flatMap((d) => [d - 0.005, d + 0.005]) : [])];
  const stations = [...Array.from({ length: steps + 1 }, (_, i) => -half + (spec.long * i) / steps).filter((z) => !edges.some((e) => Math.abs(e - z) < 0.004)), ...edges].sort((a, b) => a - b);
  const { from, to, posts } = spec.glass;
  const paint = { color: [1, 1, 1], kind: KIND.gloss, shade: 1 };
  const sideGlass = (z, v) => v >= 0.52 && v <= 0.73 && z > from + (v - 0.52) * 2.6 + 0.16 && z < to - (v - 0.52) * (spec.cargo || spec.bed ? 0.2 : 2.1) - 0.1 && !posts.some((p) => Math.abs(z - p) < 0.045);
  const slope = (z) => (shape.top(z + 0.03) - shape.top(z - 0.03)) / 0.06;
  const screen = (z, v) => {
    if (v < 0.79 || shape.top(z) < shape.belt(z) + 0.04) return false;
    if (z < 0 && z > spec.cabin[0]) return slope(z) > 0.34;
    return !spec.cargo && z > 0 && z < spec.cabin[1] && slope(z) < -0.42 && shape.top(z) > shape.belt(z) + 0.07;
  };
  for (const side of [1, -1]) {
    const point = (z, v) => shape.at(z, v, side);
    const normalAt = (z, v) => {
      const e = 0.012;
      const [a, b] = [point(Math.max(-half, z - e), v), point(Math.min(half, z + e), v)];
      const [c, d] = [point(z, Math.max(0, v - 0.012)), point(z, Math.min(1, v + 0.012))];
      const p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const q = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]].map((k) => k * -side);
      if (v > 0.985) n[0] = 0;
      const size = Math.hypot(...n) || 1;
      return n.map((k) => k / size);
    };
    for (let i = 0; i < stations.length - 1; i++) for (let j = 0; j < rows.length - 1; j++) {
      const [z0, z1] = [stations[i], stations[i + 1]];
      const [zm, vm] = [(z0 + z1) / 2, (rows[j] + rows[j + 1]) / 2];
      if (spec.bed && zm > spec.bed[0] && zm < spec.bed[1] && vm > 0.56) continue;
      const ring = [[z0, rows[j]], [z1, rows[j]], [z1, rows[j + 1]], [z0, rows[j + 1]]];
      const isGlass = sideGlass(zm, vm) || screen(zm, vm);
      const y = point(zm, vm)[1];
      const gap = fine && vm < 0.73 && y > sill + 0.1 && doorEnds.some((d) => Math.abs(zm - d) < 0.003);
      const bumper = Math.abs(zm) > half - 0.34 && y < 0.5 + (spec.lift ?? 0) && vm < 0.5;
      const trim = vm < 0.05 || (vm > 0.5 && vm < 0.525 && zm > from && zm < to);
      const frame = !isGlass && vm > 0.52 && vm < 0.74 && zm > from + 0.05 && zm < to + 0.1 && !spec.cargo;
      const writer = isGlass ? glass : solid;
      if (!isGlass) solid.set(gap ? { color: DARK, kind: KIND.rubber, shade: 0.12 } : trim || frame ? { color: DARK, kind: KIND.smooth, shade: 0.8 } : bumper && spec.dark ? { color: [0.05, 0.05, 0.052], kind: KIND.smooth, shade: 1 } : paint);
      else glass.set({ color: [1, 1, 0.5], kind: KIND.gloss, shade: 1 });
      const flip = side < 0;
      const at = ring.map(([z, v]) => writer.point(point(z, v), normalAt(z, v), writer.pen.shade, isGlass ? [z + 4, 1.2, 9, 0.4] : null));
      if (flip) { writer.triangle(at[0], at[1], at[2]); writer.triangle(at[0], at[2], at[3]); } else { writer.triangle(at[0], at[2], at[1]); writer.triangle(at[0], at[3], at[2]); }
    }
  }
  const box = (color, kind, shade, a, b) => { solid.set({ color, kind, shade }); solid.box(a, b); };
  const w = spec.wide / 2;
  for (const end of [-1, 1]) {
    const swell = (x, y) => {
      const t = clamp((y - sill - 0.16) / (shape.top(end * half) - sill - 0.18), 0, 1);
      return 0.075 * (1 - Math.min(1, Math.abs(x) / (shape.plan(end * half) * 0.93)) ** 4) * Math.sin(t * Math.PI) ** 0.5 + 0.045 * smooth(0.02, 0.1, t) * smooth(0.52, 0.4, t);
    };
    const z = end * (half - 0.004 + 0.075);
    const roof = shape.top(end * half);
    const wide = shape.plan(end * half) * 0.95;
    solid.set(spec.dark ? { color: [0.05, 0.05, 0.052], kind: KIND.smooth, shade: 1 } : paint);
    solid.sheet((s, t) => { const x = (s * 2 - 1) * wide * end; const y = sill + 0.15 + (roof - sill - 0.165) * t; return [x, y, end * (half - 0.006 + swell(x, y))]; }, fine ? 18 : 6, fine ? 20 : 6);
    const lampY = end < 0 ? spec.nose : spec.tail - 0.12;
    for (const s of [-1, 1]) {
      const lz = end * (half + 0.004);
      const [x0, x1] = [s * (w - 0.17), s * (w - (end < 0 ? 0.56 : 0.4))];
      const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)];
      const tall = end < 0 ? 0.075 : spec.cargo ? 0.2 : 0.085;
      box(DARK, KIND.smooth, 0.7, [a - 0.02, lampY - tall - 0.018, Math.min(lz, lz + end * 0.066)], [b + 0.02, lampY + tall + 0.018, Math.max(lz, lz + end * 0.066)]);
      box(end < 0 ? [0.55, 0.56, 0.57] : RED, end < 0 ? KIND.chrome : KIND.lamp, 1, [a, lampY - tall, Math.min(lz, lz + end * 0.074)], [b, lampY + tall, Math.max(lz, lz + end * 0.074)]);
      if (fine && end < 0) {
        solid.set({ color: [0.72, 0.73, 0.72], kind: KIND.lamp, shade: 1 });
        for (const k of [0.3, 0.72]) solid.sheet((u, t) => [mix(a, b, k) + Math.cos(u * Math.PI * 2) * 0.062 * t, lampY + Math.sin(u * Math.PI * 2) * 0.062 * t, -half - 0.006 + 0.012 * t * t], 14, 2, { both: true });
      } else if (fine) box([0.5, 0.2, 0.03], KIND.lamp, 1, [mix(a, b, 0.68), lampY - tall, lz], [mix(a, b, 0.98), lampY - tall * 0.2, lz + 0.078]);
    }
    const grille = end < 0 ? [w - 0.62, lampY - 0.07, lampY + 0.065] : [0.3, spec.tail - 0.4, spec.tail - 0.24];
    box(DARK, KIND.rubber, 0.35, [-grille[0], grille[1], Math.min(z, z + end * 0.012)], [grille[0], grille[2], Math.max(z, z + end * 0.012)]);
    if (end < 0) {
      for (let k = 0; k < (fine ? 4 : 0); k++) box([0.2, 0.2, 0.2], KIND.chrome, 0.8, [-grille[0], grille[1] + 0.012 + k * 0.034, z - 0.022], [grille[0], grille[1] + 0.022 + k * 0.034, z - 0.01]);
      box(DARK, KIND.rubber, 0.3, [-w * 0.6, sill + 0.19, z - 0.052], [w * 0.6, sill + 0.27, z]);
    }
    const plateY = end < 0 ? sill + 0.33 : spec.tail - 0.32;
    printed.set({ color: [1, 1, 1], kind: 0, shade: 1 });
    const ring = [[-0.26, plateY - 0.056], [0.26, plateY - 0.056], [0.26, plateY + 0.056], [-0.26, plateY + 0.056]].map(([x, y]) => [x * -end, y, z + end * 0.058]);
    printed.quad(ring, [0, 0, end], null, corners);
  }
  const floorY = sill + 0.08;
  box(DARK, KIND.rubber, 0.25, [-w + 0.12, sill - 0.02, -half + 0.22], [w - 0.12, floorY, half - 0.22]);
  const [c0, c1] = spec.cabin;
  box([0.035, 0.035, 0.038], KIND.smooth, 0.35, [-w + 0.14, floorY, c0 + 0.1], [w - 0.14, shape.belt(c0) - 0.06, c0 + 0.5]);
  if (spec.cargo) box([0.3, 0.3, 0.29], KIND.smooth, 0.4, [-w + 0.12, floorY, 0.02], [w - 0.12, 1.8, 0.07]);
  const seatRows = spec.cargo || spec.bed ? [-0.35] : [-0.12, 0.78];
  for (const [r, z] of seatRows.entries()) for (const x of r ? [-0.42, 0, 0.42] : [-0.36, 0.36]) {
    solid.set({ color: SEAT, kind: KIND.cloth, shade: 0.4 });
    const base = shape.belt(z) - 0.52;
    solid.box([x - 0.23, base - 0.12, z - 0.22], [x + 0.23, base + 0.1, z + 0.25]);
    solid.quad([[x - 0.22, base, z + 0.17], [x + 0.22, base, z + 0.17], [x + 0.19, base + 0.58, z + 0.32], [x - 0.19, base + 0.58, z + 0.32]], [0, 0.2, -1]);
    solid.box([x - 0.21, base, z + 0.26], [x + 0.21, base + 0.56, z + 0.36]);
    solid.box([x - 0.11, base + 0.6, z + 0.27], [x + 0.11, base + 0.76, z + 0.35]);
  }
  if (spec.bed) {
    const [b0, b1] = spec.bed;
    box([0.05, 0.05, 0.052], KIND.metal, 0.6, [-w + 0.14, 0.62, b0], [w - 0.14, 0.66, b1]);
    for (const s of [-1, 1]) box([1, 1, 1], KIND.gloss, 0.6, [s > 0 ? w - 0.16 : -w + 0.06, 0.62, b0], [s > 0 ? w - 0.06 : -w + 0.16, 1.045, b1]);
    for (const z of [b0, b1]) box([1, 1, 1], KIND.gloss, 0.6, [-w + 0.1, 0.62, z - 0.05], [w - 0.1, 1.04, z + 0.04]);
  }
  if (fine) {
    solid.set({ color: DARK, kind: KIND.smooth, shade: 0.6 });
    solid.tube(Array.from({ length: 14 }, (_, k) => [-0.36 + Math.cos((k / 14) * 6.283) * 0.18, shape.belt(c0) + 0.0 + Math.sin((k / 14) * 6.283) * 0.16, c0 + 0.62 + Math.sin((k / 14) * 6.283) * 0.05]), 0.014, 6, { closed: true });
    for (const s of [-1, 1]) {
      const z = from + 0.3;
      const y = shape.belt(z) + 0.09;
      solid.set(paint);
      solid.lathe([s * (w + 0.06), y - 0.07, z], [[0, 0], [0.06, 0.004], [0.095, 0.05], [0.09, 0.115], [0.05, 0.145], [0, 0.15]], 14, 0.55);
      box(DARK, KIND.smooth, 0.8, [s > 0 ? w - 0.09 : -w - 0.03, y - 0.05, z - 0.015], [s > 0 ? w + 0.03 : -w + 0.09, y - 0.02, z + 0.02]);
      for (const d of doorEnds.slice(1)) {
        const [hx, hy, hz] = shape.at(d - 0.16, 0.41, s);
        box(spec.dark ? DARK : [1, 1, 1], spec.dark ? KIND.smooth : KIND.gloss, 1, [Math.min(hx, hx + s * 0.028), hy - 0.014, hz - 0.085], [Math.max(hx, hx + s * 0.028), hy + 0.016, hz + 0.085]);
      }
      solid.set({ color: DARK, kind: KIND.rubber, shade: 1 });
      solid.tube([[s * 0.1, shape.top(from) + 0.02, from - 0.01], [s * 0.1 + 0.5, shape.top(from + 0.2) + 0.025, from + 0.16]], 0.008, 4);
    }
  }
  for (const axle of spec.axles) for (const s of [-1, 1]) wheel(solid, [s * (w - 0.105), spec.wheel, axle], spec.wheel, s, fine);
}

function wheel(solid, [x, y, z], r, side, fine) {
  const parts = fine ? 28 : 12;
  const turnAround = (profile, look) => {
    solid.set(look);
    solid.sheet((s, t) => {
      const k = t * (profile.length - 1);
      const i = Math.min(profile.length - 2, Math.floor(k));
      const [a, b] = [profile[i], profile[i + 1]];
      const [out, rr] = [mix(a[0], b[0], k - i), mix(a[1], b[1], k - i)];
      const angle = s * Math.PI * 2 * side;
      return [x + side * out, y + Math.sin(angle) * rr, z + Math.cos(angle) * rr];
    }, parts, (profile.length - 1) * (fine ? 2 : 1), { both: true });
  };
  turnAround([[-0.095, r * 0.62], [-0.1, r * 0.9], [-0.075, r], [0.07, r], [0.098, r * 0.93], [0.1, r * 0.78], [0.085, r * 0.68]], { color: [0.02, 0.02, 0.021], kind: KIND.rubber, shade: 0.8 });
  turnAround([[0.085, r * 0.68], [0.03, r * 0.63], [0.02, r * 0.6]], { color: [0.36, 0.37, 0.38], kind: KIND.chrome, shade: 0.8 });
  turnAround([[0.0, r * 0.62], [0.0, 0.02]], { color: [0.03, 0.03, 0.032], kind: KIND.metal, shade: 0.25 });
  if (!fine) return;
  solid.set({ color: [0.3, 0.31, 0.33], kind: KIND.chrome, shade: 0.9 });
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    const spoke = (rr, wide, out) => [-1, 1].map((q) => [x + side * out, y + Math.sin(a + (q * wide) / rr) * rr, z + Math.cos(a + (q * wide) / rr) * rr]);
    const [p, q] = [spoke(r * 0.17, 0.026, 0.058), spoke(r * 0.64, 0.019, 0.046)];
    solid.quad([p[0], p[1], q[1], q[0]], [side, 0, 0]);
  }
  turnAround([[0.05, r * 0.2], [0.064, r * 0.17], [0.068, 0.004]], { color: [0.4, 0.41, 0.42], kind: KIND.chrome, shade: 0.9 });
}
