import { cityHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';
import { part } from './masonry.js';
import { FOUNTAIN } from './street.js';
import { createWriter, unit } from './writer.js';

export const TERRACES = [{ x0: 128.3, x1: 145.7, z0: -21, z1: -6.6, cross: 1 }, { x0: 147.3, x1: 157, z0: 15.3, z1: 24, cross: 0 }];
export const STALLS = [{ x: 159.5, z: 21.6, canvas: [0.5, 0.07, 0.05] }, { x: 164.4, z: 22.1, canvas: [0.06, 0.17, 0.33] }, { x: 169.4, z: 21.5, canvas: [0.08, 0.27, 0.16], rolled: true }];
export const BEDS = [{ x0: 148.4, x1: 153.6, z0: -14.6, z1: -11.4 }, { x0: 166, x1: 173, z0: -7.4, z1: -4.4 }, { x0: 170, x1: 174.6, z0: 11.6, z1: 14.8 }];
export const KIOSK = { x: 128.9, z: 19.4, r: 1.2 };
export const FALLS = Array.from({ length: 8 }, (_, k) => [(k / 8) * Math.PI * 2 + 0.2, 1.92]);

const STONE = [0.45, 0.4, 0.31];
const WET = [0.24, 0.21, 0.16];
const IRON = [0.045, 0.05, 0.05];
const BULB = [0.92, 0.56, 0.22];

export function writeSquare(pieces) {
  const w = createWriter();
  const water = createWriter({ extra: 4 });
  const jets = createWriter({ extra: 4 });
  const random = randomFrom(57);
  const from = pieces.list.length;
  const things = [];
  const paint = (color, kind, shade = 1) => w.set({ color, kind, shade });
  const thing = (name) => {
    const made = { name, ids: [] };
    things.push(made);
    return (at, size, mass) => {
      const id = part(pieces, w, name, at, size, mass);
      made.ids.push(id);
      return id;
    };
  };

  const { x: fx, z: fz } = FOUNTAIN;
  const base = cityHeight(fx);
  const sunk = cityHeight(fx - 3.6) - base - 0.03;
  const fountain = thing('fountain');
  const around = (writer, a0, a1, [r0, y0], [r1, y1], steps, values = null) => {
    writer.sheet((s, t) => {
      const a = a0 + (a1 - a0) * s;
      const r = r0 + (r1 - r0) * t;
      return [fx + Math.cos(a) * r, base + y0 + (y1 - y0) * t, fz + Math.sin(a) * r];
    }, steps, 1, values ? { values } : {});
  };
  const ring = (profile, a0, a1, steps) => { for (let i = 0; i + 1 < profile.length; i++) around(w, a0, a1, profile[i], profile[i + 1], steps); };
  for (let k = 0; k < 8; k++) {
    const [a0, a1] = [(k / 8) * Math.PI * 2 + 0.004, ((k + 1) / 8) * Math.PI * 2 - 0.004];
    const mid = (a0 + a1) / 2;
    fountain([fx + Math.cos(mid) * 3, base + 0.3, fz + Math.sin(mid) * 3], [1.8, 0.8, 1.8], 700);
    paint(STONE.map((v) => v * 0.85), KIND.concrete);
    ring([[3.55, sunk], [3.55, 0.14], [3.14, 0.14]], a0, a1, 5);
    paint(STONE, KIND.concrete);
    ring([[3.14, 0.14], [3.08, 0.22], [3.08, 0.54], [3.24, 0.6], [3.25, 0.7], [3.2, 0.73], [3.02, 0.73]], a0, a1, 5);
    paint(WET, KIND.smooth);
    ring([[3.02, 0.732], [2.86, 0.73], [2.82, 0.68], [2.82, 0.5]], a0, a1, 5);
    paint(WET.map((v) => v * 0.6), KIND.concrete, 0.6);
    ring([[2.82, 0.5], [2.8, 0.2], [0.5, 0.2]], a0, a1, 5);
  }
  fountain([fx, base + 1, fz], [1.2, 1.8, 1.2], 900);
  paint(STONE, KIND.concrete);
  w.lathe([fx, base, fz], [[0.62, 0.2], [0.62, 0.42], [0.62, 0.42], [0.42, 0.5], [0.3, 0.72], [0.36, 1.05], [0.24, 1.32], [0.34, 1.44]], 20);
  fountain([fx, base + 1.65, fz], [2.5, 0.5, 2.5], 800);
  paint(STONE, KIND.concrete);
  w.lathe([fx, base, fz], [[0.34, 1.42], [0.8, 1.5], [1.16, 1.66], [1.26, 1.77], [1.27, 1.83], [1.27, 1.83], [1.18, 1.85]], 36);
  paint(WET, KIND.smooth);
  w.lathe([fx, base, fz], [[1.18, 1.85], [1.1, 1.8], [0.9, 1.68], [0.2, 1.63]], 36);
  fountain([fx, base + 2.2, fz], [0.8, 1.2, 0.8], 250);
  paint(STONE, KIND.concrete);
  w.lathe([fx, base, fz], [[0.22, 1.63], [0.13, 1.85], [0.17, 2.1], [0.1, 2.3], [0.34, 2.4], [0.38, 2.47], [0.38, 2.47], [0.3, 2.48], [0.1, 2.44], [0.07, 2.56], [0.11, 2.63], [0, 2.74]], 20);

  water.set({ piece: part(pieces, water, 'fountain water', [fx, base + 0.6, fz], [5.6, 0.1, 5.6], 0), color: [1, 1, 1], kind: 0 });
  things[0].ids.push(water.pen.piece);
  jets.set({ ...water.pen });
  const pool = (r, y) => water.sheet((s, t) => [fx + Math.cos(-s * Math.PI * 2) * r * t, base + y, fz + Math.sin(-s * Math.PI * 2) * r * t], 48, 5, { values: (s, t) => [r * t, -s * Math.PI * 2, 0, y] });
  pool(2.82, 0.58);
  pool(1.13, 1.79);
  const jet = (angle, [r0, y0], [r1, y1], lift, thick) => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    jets.sheet((around, t) => {
      const a = around * Math.PI * 2;
      const r = r0 + (r1 - r0) * t;
      const y = base + y0 + lift * t - (y0 - y1 + lift) * t * t;
      const wide = thick * (1 - 0.35 * t);
      const [dr, dy] = [r1 - r0, lift - 2 * (y0 - y1 + lift) * t];
      const long = Math.hypot(dr, dy);
      const [side, over] = [Math.cos(a) * wide, (Math.sin(a) * wide) / long];
      return [fx + c * (r - dy * over) - s * side, y + dr * over, fz + s * (r - dy * over) + c * side];
    }, 6, 14, { values: (around, t) => [0, angle, 1, t] });
  };
  for (const [angle] of FALLS) jet(angle, [1.22, 1.84], [1.92, 0.58], 0.1, 0.028);
  for (let k = 0; k < 4; k++) jet((k / 4) * Math.PI * 2 + 0.9, [0.34, 2.47], [0.82, 1.79], 0.28, 0.018);

  const lights = [];
  const cafes = thing('terrace lights');
  for (const t of TERRACES) {
    const top = (x) => cityHeight(x) + 3.05;
    const xs = t.cross ? [t.x0, (t.x0 + t.x1) / 2, t.x1] : [t.x0, t.x1];
    for (const x of xs) for (const z of [t.z0, t.z1]) {
      cafes([x, cityHeight(x) + 1.55, z], [0.3, 3.1, 0.3], 40);
      paint(IRON, KIND.metal);
      w.tube([[x, cityHeight(x), z], [x, top(x) + 0.1, z]], 0.035, 7);
      w.lathe([x, cityHeight(x), z], [[0.2, 0], [0.18, 0.06], [0.05, 0.1]], 10);
    }
    const chain = (a, b) => {
      const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const at = (s) => [a[0] + (b[0] - a[0]) * s, top(a[0]) + (top(b[0]) - top(a[0])) * s - 4 * (0.04 * span) * s * (1 - s), a[1] + (b[1] - a[1]) * s];
      cafes(at(0.5), [Math.max(0.1, Math.abs(b[0] - a[0])), 0.6, Math.max(0.1, Math.abs(b[1] - a[1]))], 2);
      paint(IRON, KIND.rubber);
      w.tube(Array.from({ length: 17 }, (_, i) => at(i / 16)), 0.007, 3);
      const count = Math.floor(span / 0.48);
      for (let i = 1; i < count; i++) {
        const [x, y, z] = at(i / count);
        paint(IRON, KIND.rubber);
        w.box([x - 0.016, y - 0.055, z - 0.016], [x + 0.016, y - 0.005, z + 0.016]);
        paint(BULB.map((v) => v * (0.85 + random() * 0.25)), KIND.glow);
        w.lathe([x, y - 0.135, z], [[0, 0.018], [0.024, 0.028], [0.033, 0.05], [0.018, 0.078], [0.014, 0.085]], 7);
      }
    };
    for (let i = 0; i + 1 < xs.length; i++) for (const z of [t.z0, t.z1]) chain([xs[i], z], [xs[i + 1], z]);
    for (const x of xs) chain([x, t.z0], [x, t.z1]);
    for (let i = 0; i + 1 < xs.length; i++) chain([xs[i], t.z0], [xs[i + 1], t.z1]);
    for (const u of [0.25, 0.75]) for (const v of [0.3, 0.7]) {
      const x = t.x0 + (t.x1 - t.x0) * u;
      lights.push({ x, z: t.z0 + (t.z1 - t.z0) * v, y: cityHeight(x) + 2.8, power: 7, reach: 8 });
    }
  }

  const kiosk = thing('newspaper kiosk');
  const { x: kx, z: kz, r: kr } = KIOSK;
  const ky = cityHeight(kx);
  const foot = cityHeight(kx - kr) - ky - 0.02;
  const GREEN = [0.04, 0.13, 0.09];
  const corner = (k, r, y) => { const a = ((k - 0.5) / 8) * Math.PI * 2; return [kx + Math.cos(a) * r, ky + y, kz + Math.sin(a) * r]; };
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const out = [Math.cos(a), 0, Math.sin(a)];
    const open = k === 0 || k === 1 || k === 7;
    const wall = (r, y0, y1, facing = 1) => w.quad([corner(k, r, y0), corner(k + 1, r, y0), corner(k + 1, r, y1), corner(k, r, y1)], out.map((v) => v * facing));
    kiosk([kx + out[0] * kr, ky + 1.2, kz + out[2] * kr], [0.9, 2.5, 0.9], 90);
    paint(GREEN, KIND.smooth);
    wall(kr, foot, open ? 1.02 : 2.3);
    if (open) wall(kr, 2.05, 2.3);
    paint(GREEN.map((v) => v * 0.6), KIND.smooth, 0.4);
    wall(kr - 0.07, open ? 0.2 : 1, 2.3, -1);
    if (!open) {
      const side = [-out[2], 0, out[0]];
      const d = kr * Math.cos(Math.PI / 8) - 0.09;
      const at = (u, y) => [kx + out[0] * d + side[0] * u, ky + y, kz + out[2] * d + side[2] * u];
      for (let row = 0; row < 3; row++) {
        paint([0.16, 0.09, 0.035], KIND.glow);
        w.quad([at(-0.4, 1.08 + row * 0.36), at(0.4, 1.08 + row * 0.36), at(0.4, 1.12 + row * 0.36), at(-0.4, 1.12 + row * 0.36)], out.map((v) => -v));
        for (let u = -0.39; u < 0.33; u += 0.09 + random() * 0.05) {
          const shade = 0.04 + random() * 0.1;
          paint([shade * (0.6 + random()), shade * 0.8, shade * (0.3 + random())], KIND.glow);
          const h = 0.16 + random() * 0.13;
          w.quad([at(u, 1.12 + row * 0.36), at(u + 0.075, 1.12 + row * 0.36), at(u + 0.075, 1.12 + row * 0.36 + h), at(u, 1.12 + row * 0.36 + h)], out.map((v) => -v));
        }
      }
    }
    paint([0.07, 0.04, 0.018], KIND.glow);
    if (!open) wall(kr - 0.08, 1.02, 2.3, -1);
    paint(GREEN.map((v) => v * 1.5), KIND.smooth);
    w.tube([corner(k, kr + 0.01, foot), corner(k, kr + 0.01, 2.3)], 0.035, 6);
    w.tube([corner(k, kr + 0.03, 1.02), corner(k + 1, kr + 0.03, 1.02)], 0.03, 5);
    const lip = [corner(k, 1.62, 2.3), corner(k + 1, 1.62, 2.3), corner(k + 1, 0.55, 2.85), corner(k, 0.55, 2.85)];
    paint(GREEN, KIND.smooth);
    w.quad(lip, unit([out[0] * 0.5, 1, out[2] * 0.5]));
    w.quad([corner(k, 0.55, 2.85), corner(k + 1, 0.55, 2.85), [kx, ky + 3.05, kz]], unit([out[0] * 0.35, 1, out[2] * 0.35]));
    paint(GREEN.map((v) => v * 0.5), KIND.smooth, 0.45);
    w.quad([corner(k, 1.62, 2.29), corner(k + 1, 1.62, 2.29), corner(k + 1, kr, 2.3), corner(k, kr, 2.3)], [0, -1, 0]);
    paint([0.5, 0.45, 0.3], KIND.cloth);
    w.quad([corner(k, 1.63, 2.14), corner(k + 1, 1.63, 2.14), corner(k + 1, 1.62, 2.3), corner(k, 1.62, 2.3)], out);
    w.quad([corner(k, 1.62, 2.14), corner(k + 1, 1.62, 2.14), corner(k + 1, 1.61, 2.3), corner(k, 1.61, 2.3)], out.map((v) => -v));
    const along = [-out[2], 0, out[0]];
    const at = (u, y, d) => [kx + out[0] * d + along[0] * u, ky + y, kz + out[2] * d + along[2] * u];
    for (let row = 0; row < (open ? 1 : 3); row++) for (let u = -0.34; u < 0.3; u += 0.23) {
      const tone = [[0.6, 0.58, 0.5], [0.5, 0.12, 0.08], [0.1, 0.2, 0.42], [0.62, 0.45, 0.1], [0.55, 0.55, 0.52]][Math.floor(random() * 5)];
      paint(tone, KIND.smooth);
      const near = kr * Math.cos(Math.PI / 8) + 0.015;
      if (open) {
        const h = 0.03 + random() * 0.09;
        w.quad([at(u, 1.06 + h, near - 0.12), at(u + 0.19, 1.06 + h, near - 0.12), at(u + 0.19, 1.06 + h, near + 0.14), at(u, 1.06 + h, near + 0.14)], [0, 1, 0]);
        w.quad([at(u, 1.04, near + 0.14), at(u + 0.19, 1.04, near + 0.14), at(u + 0.19, 1.06 + h, near + 0.14), at(u, 1.06 + h, near + 0.14)], out);
      } else w.quad([at(u, 0.3 + row * 0.55, near + 0.03), at(u + 0.18, 0.3 + row * 0.55, near + 0.03), at(u + 0.18, 0.74 + row * 0.55, near), at(u, 0.74 + row * 0.55, near)], out);
    }
  }
  kiosk([kx, ky + 3.2, kz], [0.3, 0.4, 0.3], 8);
  paint([0.3, 0.2, 0.07], KIND.chrome);
  w.lathe([kx, ky + 3.02, kz], [[0.09, 0], [0.04, 0.08], [0.1, 0.18], [0, 0.34]], 10);
  lights.push({ x: kx + 1.4, z: kz, y: ky + 2.2, power: 6, reach: 6 });

  for (const stall of STALLS) {
    const add = thing('market stall');
    const { x, z } = stall;
    const y = cityHeight(x);
    const low = (at) => cityHeight(at) - 0.01;
    add([x, y + 0.6, z], [2.4, 1, 1.1], 40);
    paint([0.3, 0.2, 0.11], KIND.planks);
    for (let k = 0; k < 5; k++) w.box([x - 1.2, y + 0.82, z - 0.5 + k * 0.2], [x + 1.2, y + 0.87, z - 0.32 + k * 0.2]);
    for (const s of [-0.95, 0.95]) for (const [a, b] of [[-0.45, 0.35], [0.45, -0.35]]) w.tube([[x + s, low(x + s), z + a], [x + s, y + 0.82, z + b]], 0.03, 6);
    for (const dx of [-1.3, 1.3]) for (const dz of [-0.75, 0.75]) {
      add([x + dx, y + 1.15, z + dz], [0.1, 2.3, 0.1], 6);
      paint([0.32, 0.33, 0.33], KIND.metal);
      w.tube([[x + dx, low(x + dx), z + dz], [x + dx, y + (dz < 0 ? 2.05 : 2.4), z + dz]], 0.022, 6);
    }
    add([x, y + 2.3, z], [2.9, 0.5, 1.9], 14);
    paint([0.32, 0.33, 0.33], KIND.metal);
    for (const [dz, h] of [[-0.75, 2.05], [0.75, 2.4]]) w.tube([[x - 1.32, y + h, z + dz], [x + 1.32, y + h, z + dz]], 0.02, 5);
    for (const dx of [-1.3, 1.3]) w.tube([[x + dx, y + 2.05, z - 0.75], [x + dx, y + 2.4, z + 0.75]], 0.018, 5);
    for (let k = 0; k < 8; k++) {
      const [a, b] = [x - 1.44 + k * 0.36, x - 1.08 + k * 0.36];
      paint(k % 2 ? [0.6, 0.55, 0.43] : stall.canvas, k % 2 ? KIND.cloth : KIND.dyed);
      if (stall.rolled) {
        w.tube([[a, y + 2.14, z - 0.75], [b, y + 2.14, z - 0.75]], 0.09 + 0.01 * (k % 3), 9, { capped: true });
        continue;
      }
      const sheet = (s, t) => [a + (b - a) * s, y + 2.07 + 0.37 * t - 0.07 * Math.sin(t * Math.PI) - 0.015 * Math.sin(s * Math.PI), z - 0.9 + t * 1.75];
      w.sheet((s, t) => sheet(1 - s, t), 3, 6, { both: true });
      const hem = (s, t) => [a + (b - a) * s, y + 2.07 - t * (0.2 + 0.06 * Math.sin(s * Math.PI)) - 0.012, z - 0.9 - 0.02 * t];
      w.sheet(hem, 4, 1, { both: true });
    }
  }

  for (const bed of BEDS) {
    const add = thing('flower bed');
    const sides = [[[bed.x0, bed.z0], [bed.x1, bed.z0]], [[bed.x1, bed.z0], [bed.x1, bed.z1]], [[bed.x1, bed.z1], [bed.x0, bed.z1]], [[bed.x0, bed.z1], [bed.x0, bed.z0]]];
    for (const [a, b] of sides) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const count = Math.round(long / 0.9);
      const [tx, tz] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
      for (let k = 0; k < count; k++) {
        const [s, e] = [(long * k) / count + 0.006, (long * (k + 1)) / count - 0.006];
        const p = [a[0] + tx * s, a[1] + tz * s];
        const q = [a[0] + tx * e, a[1] + tz * e];
        const y = cityHeight((p[0] + q[0]) / 2);
        add([(p[0] + q[0]) / 2, y + 0.1, (p[1] + q[1]) / 2], [Math.abs(q[0] - p[0]) + 0.2, 0.35, Math.abs(q[1] - p[1]) + 0.2], 90);
        paint(STONE.map((v) => v * (0.85 + random() * 0.25)), KIND.concrete);
        w.box([Math.min(p[0], q[0]) - Math.abs(tz) * 0.1, y - 0.08, Math.min(p[1], q[1]) - Math.abs(tx) * 0.1], [Math.max(p[0], q[0]) + Math.abs(tz) * 0.1, y + 0.24, Math.max(p[1], q[1]) + Math.abs(tx) * 0.1]);
      }
      const [ix, iz] = [-tz * 0.34, tx * 0.34];
      const [p, q] = [[a[0] + tx * 0.3 + ix, a[1] + tz * 0.3 + iz], [b[0] - tx * 0.3 + ix, b[1] - tz * 0.3 + iz]];
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      add([mid[0], cityHeight(mid[0]) + 0.35, mid[1]], [Math.abs(q[0] - p[0]) + 0.4, 0.6, Math.abs(q[1] - p[1]) + 0.4], 30);
      const run = long - 0.6;
      for (let k = 0; k < run * 300; k++) {
        const s = random();
        const turn = random() * Math.PI * 2;
        const h = random();
        const c = [p[0] + (q[0] - p[0]) * s + (random() - 0.5) * 0.3, 0, p[1] + (q[1] - p[1]) * s + (random() - 0.5) * 0.3];
        c[1] = cityHeight(c[0]) + 0.12 + h * 0.4;
        const tone = 0.6 + h * 0.8;
        paint([0.07 * tone, 0.15 * tone, 0.04 * tone], KIND.dyed, 0.55 + h * 0.45);
        const [u, v] = [Math.cos(turn) * 0.09, Math.sin(turn) * 0.09];
        const tip = 0.04 + random() * 0.05;
        const normal = unit([-v * 0.4, 1, u * 0.4]);
        w.quad([[c[0] - u, c[1], c[2] - v], [c[0] + v * 0.5, c[1] + tip * 0.5, c[2] - u * 0.5], [c[0] + u, c[1] + tip, c[2] + v]], normal);
        w.quad([[c[0] - u, c[1], c[2] - v], [c[0] + v * 0.5, c[1] + tip * 0.5, c[2] - u * 0.5], [c[0] + u, c[1] + tip, c[2] + v]], normal.map((n) => -n));
      }
    }
    const cx = (bed.x0 + bed.x1) / 2;
    add([cx, cityHeight(cx) + 0.2, (bed.z0 + bed.z1) / 2], [bed.x1 - bed.x0 - 0.3, 0.3, bed.z1 - bed.z0 - 0.3], 60);
    paint([0.07, 0.045, 0.028], KIND.rubber, 0.8);
    w.quad([[bed.x0 + 0.1, cityHeight(bed.x0) + 0.14, bed.z0 + 0.1], [bed.x1 - 0.1, cityHeight(bed.x1) + 0.14, bed.z0 + 0.1], [bed.x1 - 0.1, cityHeight(bed.x1) + 0.14, bed.z1 - 0.1], [bed.x0 + 0.1, cityHeight(bed.x0) + 0.14, bed.z1 - 0.1]], [0, 1, 0]);
    const bloom = [[0.55, 0.05, 0.03], [0.7, 0.45, 0.04], [0.65, 0.62, 0.55], [0.5, 0.12, 0.3]];
    for (let k = 0; k < (bed.x1 - bed.x0) * (bed.z1 - bed.z0) * 26; k++) {
      const x = bed.x0 + 0.65 + random() * (bed.x1 - bed.x0 - 1.3);
      const z = bed.z0 + 0.65 + random() * (bed.z1 - bed.z0 - 1.3);
      const y = cityHeight(x) + 0.14;
      const h = 0.1 + random() * 0.16;
      const leaf = random() < 0.55;
      const r = leaf ? 0.09 : 0.055;
      paint(leaf ? [0.05, 0.11, 0.03] : bloom[Math.floor((x * 0.9 + z * 0.4) % 4)], KIND.dyed, leaf ? 0.7 : 1);
      const lean = (random() - 0.5) * 0.04;
      w.quad([[x - r, y + h, z], [x, y + h + lean, z - r], [x + r, y + h, z], [x, y + h - lean, z + r]], [0, 1, 0]);
    }
  }

  const walls = [{ x0: kx - 1.4, x1: kx + 1.4, z0: kz - 1.4, z1: kz + 1.4, y0: -5, y1: ky + 3 }];
  return { writer: w, water, jets, from, to: pieces.list.length, lights, blocks: [], walls, things };
}
