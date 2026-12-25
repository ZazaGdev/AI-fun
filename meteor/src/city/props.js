import { randomFrom } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';
import { unit } from './writer.js';

const DARK = [0.03, 0.035, 0.035];
const ring = (r, n, at) => Array.from({ length: n }, (_, k) => at(Math.cos((k / n) * Math.PI * 2) * r, Math.sin((k / n) * Math.PI * 2) * r));

function hull(w, long, wide, deep, color, inner) {
  const side = (s, t, out) => {
    const z = (t - 0.5) * long;
    const u = Math.max(0, (0.5 - t) / 0.5);
    const beam = (wide / 2) * (t < 0.5 ? Math.sqrt(1 - u ** 2.4) : 1 - 0.28 * ((t - 0.5) * 2) ** 2) - out;
    const keel = deep * (0.32 * u ** 3);
    const top = deep * (1 + 0.38 * u ** 2 + 0.08 * ((t - 0.5) * 2) ** 2);
    const a = Math.abs(s);
    const x = Math.sign(s) * Math.max(0, beam) * Math.sin(Math.min(1, a * 1.25) * Math.PI / 2) ** 0.8;
    return [x, keel + out + (top - keel - out) * a ** 2.1, z];
  };
  w.set({ color, shade: 1 });
  w.sheet((s, t) => side(1 - s * 2, t, 0), 16, 22);
  w.set({ color: inner, shade: 0.7 });
  w.sheet((s, t) => side(s * 2 - 1, t, 0.045), 16, 22);
  for (const s of [-1, 1]) w.set({ color, shade: 1 }).tube(Array.from({ length: 23 }, (_, k) => { const p = side(s, k / 22, 0.02); return [p[0], p[1] + 0.01, p[2]]; }), 0.034, 6);
  const beam = side(1, 1, 0)[0];
  w.set({ color });
  w.box([-beam, deep * 0.1, long / 2 - 0.05], [beam, deep * 1.08, long / 2]);
  return side;
}

function sunbed(w) {
  w.set({ color: [0.62, 0.61, 0.57], kind: KIND.smooth });
  for (const x of [-0.31, 0.31]) {
    w.tube([[x, 0.31, -0.95], [x, 0.31, 0.35], [x, 0.72, 0.95]], 0.02, 6);
    for (const z of [-0.75, 0.25]) w.tube([[x, 0, z], [x, 0.31, z]], 0.018, 6);
  }
  for (let k = 0; k < 17; k++) w.box([-0.3, 0.315, -0.93 + k * 0.077], [0.3, 0.33, -0.875 + k * 0.077]);
  for (let k = 0; k < 9; k++) {
    const [z, y] = [0.37 + k * 0.064, 0.325 + k * 0.0438];
    w.quad([[-0.3, y, z], [0.3, y, z], [0.3, y + 0.036, z + 0.05], [-0.3, y + 0.036, z + 0.05]], [0, 1, -0.7]);
    w.quad([[-0.3, y, z], [0.3, y, z], [0.3, y + 0.036, z + 0.05], [-0.3, y + 0.036, z + 0.05]], [0, -1, 0.7]);
  }
}

function parasol(w) {
  w.set({ color: [0.5, 0.49, 0.45], kind: KIND.smooth });
  w.tube([[0, 0, 0], [0, 2.35, 0]], 0.022, 7);
  for (let k = 0; k < 8; k++) {
    const [a, b] = [(k / 8) * Math.PI * 2, ((k + 1) / 8) * Math.PI * 2];
    for (const up of [1, -1]) {
      w.set({ color: k % 2 ? [0.62, 0.59, 0.52] : [1, 1, 1], kind: k % 2 ? KIND.cloth : KIND.dyed, shade: up > 0 ? 1 : 0.6 });
      w.sheet((s, t) => {
        const angle = a + (b - a) * (up > 0 ? s : 1 - s);
        const r = t * 1.15 * (1 - 0.045 * Math.sin(s * Math.PI));
        return [Math.cos(angle) * r, 2.36 - t * t * 0.42 - (t > 0.93 ? 0.06 : 0) - 0.03 * t * Math.sin(s * Math.PI), Math.sin(angle) * r];
      }, 3, 7);
    }
    w.set({ color: [0.4, 0.4, 0.38], kind: KIND.metal }).tube([[0, 1.75, 0], [Math.cos(a) * 0.72, 2.18, Math.sin(a) * 0.72]], 0.006, 3);
  }
}

function scooter(w) {
  w.set({ color: [1, 1, 1], kind: KIND.gloss });
  w.sheet((s, t) => { const a = (s - 0.5) * Math.PI * 1.05; const r = 0.2 + 0.05 * Math.sin(t * Math.PI); return [Math.sin(a) * r * (1.1 - t * 0.35), 0.32 + t * 0.62, -0.42 - Math.cos(a) * 0.1 + t * 0.16]; }, 10, 8, { both: true });
  w.sheet((s, t) => { const a = (s - 0.5) * Math.PI; const r = 0.17 * Math.sqrt(Math.max(0.02, Math.sin((0.08 + t * 0.9) * Math.PI))); return [Math.sin(a) * r * 1.1, 0.42 + Math.cos(a) * r * 1.5 + t * 0.08, 0.02 + t * 0.78]; }, 10, 10, { both: true });
  w.box([-0.15, 0.27, -0.42], [0.15, 0.32, 0.1]);
  w.set({ color: DARK, kind: KIND.rubber });
  w.sheet((s, t) => { const a = (s - 0.5) * Math.PI; return [Math.sin(a) * 0.15, 0.74 + Math.cos(a) * 0.07 + 0.05 * t, 0.0 + t * 0.66]; }, 8, 6, { both: true });
  for (const z of [-0.58, 0.6]) {
    w.set({ color: DARK, kind: KIND.rubber }).tube(ring(0.19, 18, (a, b) => [0, 0.235 + a, z + b]), 0.047, 8, { closed: true });
    w.set({ color: [0.4, 0.4, 0.4], kind: KIND.chrome }).lathe([0, 0.235, z], [[0, -0.02], [0.03, -0.02], [0.03, 0.02], [0, 0.02]], 8);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283; w.tube([[0, 0.235, z], [0, 0.235 + Math.cos(a) * 0.15, z + Math.sin(a) * 0.15]], 0.016, 5); }
  }
  w.set({ color: [0.3, 0.3, 0.3], kind: KIND.chrome });
  w.tube([[0, 0.3, -0.55], [0, 0.98, -0.3], [0, 1.03, -0.28]], 0.022, 7);
  w.tube([[-0.31, 1.03, -0.2], [-0.1, 1.05, -0.28], [0.1, 1.05, -0.28], [0.31, 1.03, -0.2]], 0.014, 6);
  w.tube([[0.12, 0.3, 0.3], [0.15, 0.33, 0.85]], 0.035, 7, { capped: true });
  for (const s of [-1, 1]) w.set({ color: DARK, kind: KIND.smooth }).lathe([s * 0.33, 1.16, -0.26], [[0, 0], [0.05, 0.02], [0.06, 0.06], [0.03, 0.1], [0, 0.1]], 8, 0.3);
  w.set({ color: [0.7, 0.7, 0.68], kind: KIND.lamp }).lathe([0, 0.9, -0.42], [[0, 0], [0.06, 0.03], [0.07, 0.07], [0.04, 0.12], [0, 0.13]], 10);
}

function fishingBoat(w) {
  const [long, wide, deep] = [8.4, 2.9, 1.5];
  const line = (t) => {
    const u = Math.max(0, (0.52 - t) / 0.52);
    const v = Math.max(0, (t - 0.52) / 0.48);
    return { u, v, top: deep * (0.8 + 0.62 * u ** 2.1 + 0.16 * v ** 2), keel: 0.2 + 0.62 * u ** 5 + 0.16 * v ** 3, beam: (wide / 2) * Math.max(0.012, (1 - u ** 2.5) ** 0.72) * (1 - 0.2 * v ** 2) };
  };
  const skin = (s, t, a, out = 0) => {
    const { u, v, top, keel, beam } = line(t);
    const h = a;
    const full = 0.62 - 0.12 * v + 0.75 * u;
    const x = (beam + out) * Math.min(1, h * 1.02) ** (full * (1 - 0.3 * h)) * (0.93 + 0.07 * h + 0.16 * u * h * h);
    return [s * x, keel + (top - keel) * h, (t - 0.5) * long - 0.75 * h * u ** 4];
  };
  const band = (a0, a1, look, columns = 34, rows = 6, out = 0) => {
    w.set(look);
    for (const s of [1, -1]) w.sheet((p, q) => skin(s, s > 0 ? 1 - p : p, a0 + (a1 - a0) * q, out), columns, rows);
  };
  band(0, 0.4, { color: [0.17, 0.055, 0.04], kind: KIND.concrete, shade: 0.9 });
  band(0.4, 0.44, { color: [0.5, 0.49, 0.45], kind: KIND.planks, shade: 1 }, 34, 1, 0.004);
  band(0.44, 0.93, { color: [1, 1, 1], kind: KIND.planks, shade: 1 });
  band(0.93, 1, { color: [0.5, 0.49, 0.44], kind: KIND.planks, shade: 1 }, 34, 1, 0.012);
  w.set({ color: [0.34, 0.31, 0.26], kind: KIND.planks, shade: 0.7 });
  for (const s of [1, -1]) w.sheet((p, q) => { const a = skin(s, s > 0 ? p : 1 - p, 0.6 + 0.4 * q); return [a[0] - s * Math.min(Math.abs(a[0]), 0.06), a[1], a[2]]; }, 30, 2);
  const lines = (a, out, r, look) => { w.set(look); for (const s of [1, -1]) w.tube(Array.from({ length: 31 }, (_, k) => skin(s, k / 30, a, out)), r, 7); };
  lines(1, 0, 0.045, { color: [0.24, 0.16, 0.09], kind: KIND.planks, shade: 1 });
  lines(0.72, 0.03, 0.042, { color: [0.2, 0.14, 0.09], kind: KIND.planks, shade: 0.95 });
  for (let k = 0; k < 6; k++) for (const s of [1, -1]) {
    const t = 0.3 + k * 0.11;
    w.set({ color: [0.02, 0.02, 0.021], kind: KIND.rubber, shade: 0.9 });
    if (k % 2) { const p = skin(s, t, 0.8, 0.09); w.tube(ring(0.2, 14, (a, b) => [p[0], p[1] + a - 0.12, p[2] + b]), 0.065, 7, { closed: true }); }
  }
  const [stern] = [line(1)];
  w.set({ color: [1, 1, 1], kind: KIND.planks, shade: 0.95 });
  for (let k = 0; k < 8; k++) {
    const [a, b] = [skin(1, 1, k / 8), skin(1, 1, (k + 1) / 8)];
    w.set({ color: k < 3 ? [0.17, 0.055, 0.04] : [1, 1, 1] });
    w.quad([[-a[0], a[1], a[2]], [a[0], a[1], a[2]], [b[0], b[1], b[2]], [-b[0], b[1], b[2]]], [0, 0, 1]);
  }
  w.set({ color: [0.11, 0.05, 0.04], kind: KIND.concrete, shade: 0.75 });
  w.box([-0.06, 0, -long * 0.36], [0.06, 0.26, long * 0.5]);
  w.box([-0.035, 0.05, long * 0.5], [0.035, stern.top * 0.75, long * 0.5 + 0.32]);
  w.set({ color: [0.3, 0.24, 0.1], kind: KIND.chrome, shade: 0.8 });
  for (let k = 0; k < 4; k++) { const a = k * 1.571; w.quad([[0, 0.32, 4.13], [Math.cos(a - 0.3) * 0.2, 0.32 + Math.sin(a - 0.3) * 0.2, 4.1], [Math.cos(a) * 0.23, 0.32 + Math.sin(a) * 0.23, 4.13], [Math.cos(a + 0.3) * 0.2, 0.32 + Math.sin(a + 0.3) * 0.2, 4.16]], [0, 0, 1]); }
  const dice = randomFrom(4);
  for (let k = 0; k < 520; k++) {
    const s = k % 2 ? 1 : -1;
    const [t, a, size] = [0.1 + dice() * 0.88, 0.05 + dice() ** 0.7 * 0.36, 0.03 + dice() * 0.09];
    const [p, q] = [skin(s, t, a, 0.008), skin(s, Math.min(1, t + size / long * 0.5), a + dice() * 0.02, 0.008)];
    const drop = size * (0.8 + dice() * 1.4);
    w.set(k % 3 ? { color: [0.055, 0.066, 0.022], kind: KIND.cloth, shade: 0.8 } : { color: [0.3, 0.28, 0.22], kind: KIND.leafy, shade: 0.9 });
    w.quad([[p[0], p[1], p[2]], [q[0], q[1], q[2]], [q[0], q[1] - drop, q[2] - size * 0.2], [p[0], p[1] - drop * 0.8, p[2] + size * 0.1]], unit([s, -0.4, 0]));
  }
  w.set({ color: [0.33, 0.27, 0.19], kind: KIND.planks, shade: 0.8 });
  w.sheet((s, t) => { const p = skin(1, 0.1 + t * 0.895, 0.7); return [(p[0] - 0.05) * (1 - s * 2), deep * 0.78 + 0.5 * Math.max(0, 0.4 - t) ** 2, p[2]]; }, 2, 14);
  for (let k = 0; k < 22; k++) {
    const a = k * 2.4;
    const r = 0.18 + (k % 5) * 0.09;
    w.set({ color: [[0.5, 0.17, 0.03], [0.5, 0.36, 0.05], [0.42, 0.42, 0.4]][k % 3], kind: KIND.smooth, shade: 0.9 });
    w.lathe([Math.cos(a) * r, deep * 0.8 + 0.34 - r * 0.25 + (k % 3) * 0.03, 2.5 + Math.sin(a) * r * 1.1], [[0, 0], [0.05, 0.02], [0.062, 0.06], [0.05, 0.1], [0, 0.12]], 8);
  }
  w.set({ color: [0.28, 0.24, 0.17], kind: KIND.cloth, shade: 0.9 });
  for (let k = 0; k < 4; k++) w.tube(ring(0.2 + k * 0.012, 16, (a, b) => [0.5 + a, deep * 0.82 + 0.03 + k * 0.035, -2.1 + b]), 0.018, 5, { closed: true });
  for (const x of [-0.55, 0.05]) { w.set({ color: [0.12, 0.2, 0.28], kind: KIND.smooth, shade: 0.85 }); w.box([x, deep * 0.79, 1.55], [x + 0.5, deep * 0.79 + 0.26, 1.9]); }
  const [y, z0, z1] = [deep * 0.8, -0.6, 1.3];
  w.set({ color: [0.6, 0.6, 0.56], kind: KIND.planks });
  for (const [a, b] of [[[-0.8, y, z0], [-0.76, y + 1.05, z1]], [[0.76, y, z0], [0.8, y + 1.05, z1]], [[-0.8, y, z1 - 0.04], [0.8, y + 1.9, z1]], [[-0.8, y, z0], [0.8, y + 1.05, z0 + 0.04]]]) w.box(a, b);
  for (const x of [-0.8, 0.72]) for (const z of [z0, (z0 + z1) / 2, z1 - 0.08]) w.box([x, y + 1.05, z], [x + 0.08, y + 1.9, z + 0.08], 'xXzZ');
  w.set({ color: [0.35, 0.1, 0.07] }).box([-0.95, y + 1.9, z0 - 0.3], [0.95, y + 1.98, z1 + 0.15]);
  w.set({ color: [0.3, 0.31, 0.3], kind: KIND.metal });
  w.tube([[0, y + 1.9, 0.6], [0, y + 4.3, 0.7]], [0.05, 0.03], 8);
  w.tube([[0, y + 2.4, 0.75], [0, y + 3.1, 3.4]], 0.035, 6);
  for (const s of [-1, 1]) w.tube([[0, y + 4.1, 0.7], [s * 1.2, y + 0.3, 1.8]], 0.008, 3);
  w.tube([[0, y + 4.1, 0.7], [0, y + 0.75, -3.9]], 0.008, 3);
  w.set({ color: [0.45, 0.16, 0.05], kind: KIND.smooth });
  for (const [x, z] of [[-1.35, -1.4], [1.4, -0.3], [-1.38, 1]]) w.lathe([x, 0.95, z], [[0, 0], [0.13, 0.06], [0.16, 0.2], [0.13, 0.34], [0, 0.4]], 10);
  w.set({ color: [0.08, 0.16, 0.14], kind: KIND.cloth });
  w.sheet((s, t) => [Math.sin(s * 6.283) * 0.55 * Math.sin(t * 1.5), y + 0.42 * Math.cos(t * 1.5) + 0.05 * Math.sin(s * 25), 2.4 + Math.cos(s * 6.283) * 0.65 * Math.sin(t * 1.5)], 20, 6, { both: true });
}

export const PROPS = {
  lamp: { size: [0.4, 7.2, 1.8], mass: 140, write(w) {
    w.set({ color: [0.16, 0.18, 0.17], kind: KIND.metal });
    w.lathe([0, 0, 0], [[0.13, 0], [0.13, 0.7], [0.085, 0.8], [0.075, 3.5], [0.05, 6.6]], 10);
    w.tube([[0, 6.5, 0], [0, 7, -0.25], [0, 7.15, -0.9], [0, 7.12, -1.35]], 0.035, 7);
    w.sheet((s, t) => { const a = s * 6.283; const r = Math.sin(Math.min(1, t * 1.02) * Math.PI) ** 0.6; return [Math.cos(a) * 0.13 * r, 7.11 + Math.sin(a) * 0.055 * r, -1.25 - t * 0.62]; }, 12, 8, { both: true });
    w.set({ color: [0.95, 0.62, 0.28], kind: KIND.glow }).box([-0.09, 7.02, -1.76], [0.09, 7.06, -1.36]);
    w.sheet((s, t) => { const a = s * 6.283; const r = Math.sin(t * Math.PI) ** 0.7; return [Math.cos(a) * 0.085 * r, 7.06 - 0.075 * Math.sin(t * Math.PI) * (0.6 + 0.4 * Math.cos(a) ** 2), -1.34 - t * 0.44]; }, 12, 6, { both: true });
    w.set({ color: DARK, kind: KIND.metal }).box([-0.05, 0.25, 0.115], [0.05, 0.6, 0.135]);
  } },
  pole: { size: [1.7, 8.6, 0.4], mass: 320, write(w) {
    w.set({ color: [0.2, 0.16, 0.12], kind: KIND.planks });
    w.tube([[0, 0, 0], [0.01, 4, 0.02], [0, 8.6, 0]], [0.15, 0.125, 0.1], 10, { capped: true });
    w.box([-0.85, 7.9, -0.13], [0.85, 8.02, -0.03]);
    w.box([-0.6, 7.2, -0.13], [0.6, 7.31, -0.03]);
    w.set({ color: [0.3, 0.22, 0.17], kind: KIND.gloss });
    for (const x of [-0.75, -0.35, 0.35, 0.75]) w.lathe([x, 8.02, -0.08], [[0.02, 0], [0.045, 0.03], [0.03, 0.06], [0.05, 0.09], [0.02, 0.14], [0, 0.14]], 8);
    w.set({ color: [0.3, 0.32, 0.32], kind: KIND.metal }).lathe([0.32, 6.1, 0.1], [[0, 0], [0.2, 0.02], [0.21, 0.05], [0.21, 0.72], [0.2, 0.76], [0, 0.8]], 12);
  } },
  bin: { size: [0.62, 1.1, 0.72], mass: 16, write(w) {
    w.set({ color: [1, 1, 1], kind: KIND.dyedHard });
    w.sheet((s, t) => { const a = s * 6.283; const p = (v) => Math.sign(v) * Math.abs(v) ** 0.35; return [p(Math.cos(a)) * (0.22 + t * 0.06), 0.09 + t * 0.87, p(Math.sin(a)) * (0.25 + t * 0.07)]; }, 28, 3);
    w.box([-0.3, 0.95, -0.36], [0.3, 0.98, 0.36]);
    w.sheet((s, t) => [(s - 0.5) * 0.6, 0.98 + 0.09 * Math.sin(t * Math.PI) ** 0.6, (t - 0.5) * -0.72], 3, 8, { both: true });
    w.set({ color: DARK, kind: KIND.rubber });
    for (const x of [-0.26, 0.26]) w.tube([[x - 0.03, 0.1, 0.28], [x + 0.03, 0.1, 0.28]], 0.1, 14, { capped: true });
    w.tube([[-0.24, 0.93, 0.4], [0.24, 0.93, 0.4]], 0.017, 6);
  } },
  bench: { size: [1.8, 0.85, 0.65], mass: 65, write(w) {
    w.set({ color: [0.05, 0.06, 0.055], kind: KIND.metal });
    for (const x of [-0.72, 0.72]) { w.tube([[x, 0, -0.22], [x, 0.42, -0.24], [x, 0.44, 0.18], [x, 0.85, 0.32]], 0.024, 6); w.tube([[x, 0.43, 0.15], [x, 0, 0.27]], 0.024, 6); }
    w.set({ color: [0.33, 0.2, 0.11], kind: KIND.planks });
    for (let k = 0; k < 4; k++) w.box([-0.9, 0.445, -0.27 + k * 0.115], [0.9, 0.48, -0.17 + k * 0.115]);
    for (let k = 0; k < 3; k++) w.box([-0.9, 0.54 + k * 0.115, 0.17 + k * 0.034], [0.9, 0.63 + k * 0.115, 0.2 + k * 0.034]);
  } },
  planter: { size: [0.9, 0.55, 0.9], mass: 260, write(w) {
    w.set({ color: [0.42, 0.4, 0.36], kind: KIND.concrete });
    w.lathe([0, 0, 0], [[0.3, 0], [0.43, 0.46], [0.46, 0.46], [0.46, 0.55], [0.46, 0.55], [0.39, 0.55], [0.39, 0.55], [0.37, 0.45]], 20);
    w.set({ color: [0.06, 0.045, 0.03], kind: KIND.concrete, shade: 0.7 }).lathe([0, 0.46, 0], [[0.38, 0], [0, 0.03]], 12);
  } },
  bollard: { size: [0.2, 0.95, 0.2], mass: 30, write(w) { w.set({ color: [0.1, 0.11, 0.11], kind: KIND.metal }).lathe([0, 0, 0], [[0.09, 0], [0.09, 0.08], [0.06, 0.1], [0.06, 0.78], [0.075, 0.8], [0.06, 0.84], [0.075, 0.9], [0, 0.96]], 12); } },
  fence: { size: [0.1, 1.05, 3], mass: 60, write(w) {
    w.set({ color: [0.5, 0.52, 0.52], kind: KIND.metal });
    for (const z of [-1.48, 0]) w.box([-0.03, 0, z - 0.03], [0.03, 1.02, z + 0.03]);
    w.tube([[0, 1.03, -1.5], [0, 1.03, 1.5]], 0.032, 8);
    for (const y of [0.12, 0.36, 0.58, 0.8]) w.tube([[0, y, -1.5], [0, y, 1.5]], 0.012, 5);
  } },
  table: { size: [0.8, 0.75, 0.8], mass: 14, write(w) {
    w.set({ color: [0.55, 0.53, 0.48], kind: KIND.smooth });
    w.lathe([0, 0, 0], [[0.22, 0], [0.22, 0.03], [0.03, 0.05], [0.03, 0.7], [0.4, 0.71], [0.4, 0.74], [0, 0.74]], 16);
  } },
  chair: { size: [0.44, 0.92, 0.48], mass: 4, write(w) {
    w.set({ color: [0.05, 0.055, 0.05], kind: KIND.metal });
    for (const x of [-0.18, 0.18]) {
      w.tube([[x, 0, -0.2], [x, 0.45, -0.17]], 0.014, 5);
      w.tube([[x, 0, 0.23], [x, 0.45, 0.17], [x, 0.9, 0.22]], 0.015, 5);
    }
    w.set({ color: [0.34, 0.2, 0.09], kind: KIND.planks });
    for (let k = 0; k < 4; k++) w.box([-0.21, 0.445, -0.2 + k * 0.103], [0.21, 0.47, -0.11 + k * 0.103]);
    for (const [v, z] of [[0.64, 0.19], [0.78, 0.205]]) w.box([-0.21, v, z - 0.012], [0.21, v + 0.09, z + 0.014]);
  } },
  menu: { size: [0.56, 0.86, 0.5], mass: 8, write(w) {
    for (const s of [-1, 1]) {
      const at = (x, v, out = 0) => [x, v, s * (0.22 * (1 - v / 0.86) + 0.02 + out)];
      const face = (x0, x1, v0, v1, out) => w.quad([at(x0, v0, out), at(x1, v0, out), at(x1, v1, out), at(x0, v1, out)], [0, 0.25, s]);
      w.set({ color: [0.3, 0.18, 0.08], kind: KIND.planks });
      face(-0.27, 0.27, 0.12, 0.86, 0);
      for (const x of [-0.27, 0.23]) face(x, x + 0.04, 0, 0.12, 0);
      for (const x of [-0.27, 0.23]) w.quad([at(x, 0), at(x + 0.04, 0), at(x + 0.04, 0.12), at(x, 0.12)], [0, -0.25, -s]);
      w.set({ color: [0.018, 0.024, 0.022], kind: KIND.rubber });
      face(-0.22, 0.22, 0.2, 0.8, 0.004);
      w.set({ color: [0.55, 0.55, 0.5], kind: KIND.smooth });
      for (let k = 0; k < 6; k++) face(-0.17, -0.17 + 0.2 + ((k * 7) % 5) * 0.035, 0.66 - k * 0.075, 0.68 - k * 0.075, 0.007);
    }
  } },
  crate: { size: [0.62, 0.3, 0.42], mass: 5, write(w) {
    w.set({ color: [1, 1, 1], kind: KIND.dyedHard });
    w.box([-0.31, 0, -0.21], [0.31, 0.03, 0.21]);
    for (const x of [-0.29, 0.29]) for (const z of [-0.19, 0.19]) w.box([x - 0.02, 0.03, z - 0.02], [x + 0.02, 0.3, z + 0.02]);
    for (const v of [0.07, 0.19]) {
      for (const z of [-0.2, 0.2]) w.box([-0.31, v, z - 0.01], [0.31, v + 0.08, z + 0.01]);
      for (const x of [-0.3, 0.3]) w.box([x - 0.01, v, -0.19], [x + 0.01, v + 0.08, 0.19]);
    }
  } },
  pigeon: { size: [0.16, 0.24, 0.34], mass: 0.4, write(w) {
    w.set({ color: [1, 1, 1], kind: KIND.dyed });
    w.sheet((s, t) => { const a = -s * Math.PI * 2; const r = 0.068 * Math.sin(Math.PI * t) ** 0.7; return [Math.cos(a) * r, 0.11 + Math.sin(a) * r * 0.85 + 0.03 * (1 - t) - 0.01, -0.12 + t * 0.26]; }, 10, 8);
    w.lathe([0, 0.14, -0.09], [[0, 0], [0.026, 0.02], [0.022, 0.05], [0.03, 0.07], [0.026, 0.09], [0, 0.1]], 8);
    w.set({ color: [0.25, 0.14, 0.05], kind: KIND.smooth });
    w.box([-0.006, 0.205, -0.14], [0.006, 0.217, -0.11]);
    w.set({ color: [0.3, 0.07, 0.06], kind: KIND.smooth });
    for (const x of [-0.022, 0.022]) w.tube([[x, 0, 0], [x, 0.07, 0.01]], 0.006, 4);
  } },
  parasol: { size: [2.3, 2.4, 2.3], mass: 7, write: parasol }, sunbed: { size: [0.65, 0.75, 1.95], mass: 9, write: sunbed },
  scooter: { size: [0.7, 1.2, 1.7], mass: 105, write: scooter },
  rowboat: { size: [1.5, 0.75, 3.9], mass: 130, write(w) {
    w.set({ kind: KIND.planks });
    hull(w, 3.9, 1.5, 0.56, [1, 1, 1], [0.4, 0.36, 0.28]);
    w.set({ color: [0.36, 0.27, 0.17], kind: KIND.planks });
    for (const [z, x] of [[-0.6, 0.66], [0.35, 0.7], [1.45, 0.56]]) w.box([-x, 0.36, z - 0.13], [x, 0.4, z + 0.13]);
    for (const s of [-1, 1]) { w.tube([[s * 0.3, 0.46, -1.2], [s * 0.45, 0.43, 1.6]], 0.022, 6); w.box([s * 0.3 - 0.06, 0.45, -1.6], [s * 0.3 + 0.06, 0.47, -1.15]); }
  } },
  fishingBoat: { size: [2.9, 3.4, 8.4], mass: 3600, write: fishingBoat },
};
