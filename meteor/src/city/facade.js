import { KIND } from '../materials/solid.js';
import { FLOOR } from './layout.js';

export const INDOORS = 0.2;
export const DEEP = 0.2;
const RAIL = 1.1;
const BOARD = 0.17;

export function sidesOf(b) {
  const [w, d] = [b.x1 - b.x0, b.z1 - b.z0];
  return [
    { n: [-1, 0], t: [0, -1], from: [b.x0, b.z1], long: d }, { n: [1, 0], t: [0, 1], from: [b.x1, b.z0], long: d },
    { n: [0, 1], t: [-1, 0], from: [b.x1, b.z1], long: w }, { n: [0, -1], t: [1, 0], from: [b.x0, b.z0], long: w },
  ].map((s) => ({ ...s, y: b.ground }));
}

export const spot = ({ from, t, n, y }, u, v, w) => [from[0] + t[0] * u + n[0] * w, y + v, from[1] + t[1] * u + n[1] * w];

const draw = (...words) => words.reduce((h, w) => Math.imul(h ^ Math.round(w), 0x5bd1e995) ^ (h >>> 13), 0x2545f491) >>> 0;
const share = (...words) => (draw(...words, 41) % 10007) / 10007;

// 0 is a dark window, 0.2 to 0.8 a lamp from warm white to amber, above 0.9 the blue of a television.
export function windowLight(building, level, side, along) {
  const mood = share(building, level, 2);
  const rate = (0.16 + 0.36 * share(building, 1)) * (mood < 0.25 ? 0.35 : mood > 0.75 ? 1.65 : 1);
  if (share(building, level, side, along, 3) >= rate) return 0;
  if (share(building, level, side, along, 4) < 0.1) return 0.95;
  return 0.2 + 0.3 * share(building, 5) + 0.3 * share(building, level, side, along, 6);
}

export function createFace(kit, b, side) {
  const { pieces, core, trim, glass, clear } = kit;
  const at = (u, v, w) => spot(side, u, v, w);
  const [nx, nz] = side.n;
  const letters = { l: side.t[0] ? (side.t[0] > 0 ? 'x' : 'X') : (side.t[1] > 0 ? 'z' : 'Z'), f: nx ? (nx > 0 ? 'X' : 'x') : (nz > 0 ? 'Z' : 'z'), t: 'Y', d: 'y' };
  const other = (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase());
  letters.r = other(letters.l);
  letters.b = other(letters.f);

  const piece = (kind, [u0, u1, v0, v1, w0, w1], mass, lay = null) => {
    const middle = at((u0 + u1) / 2, (v0 + v1) / 2, (w0 + w1) / 2);
    const size = [Math.abs(u1 - u0), Math.abs(v1 - v0), Math.abs(w1 - w0)];
    const id = pieces.add({ kind, at: middle, size: nx ? [size[2], size[1], size[0]] : size, mass, building: b.id, lay });
    return { piece: id, middle };
  };
  const box = (writer, u0, u1, v0, v1, w0, w1, faces = 'lrtdf') => {
    const [p, q] = [at(u0, v0, w0), at(u1, v1, w1)];
    writer.box(p.map((v, i) => Math.min(v, q[i])), p.map((v, i) => Math.max(v, q[i])), [...faces].map((c) => letters[c]).join(''));
  };
  const flat = (writer, u0, u1, v0, v1, w, out = 1, shades = null) => {
    if (b.detailed && writer.pen.kind === KIND.siding && w === 0 && out > 0) {
      for (let k = Math.floor(v0 / BOARD); k * BOARD < v1 - 1e-3; k++) {
        const [low, high] = [Math.max(v0, k * BOARD), Math.min(v1, (k + 1) * BOARD)];
        const lap = (v) => 0.026 * (1 - (v / BOARD - k)) + 0.002;
        const { shade } = writer.pen;
        writer.quad([at(u0, low, lap(low)), at(u1, low, lap(low)), at(u1, high, 0.002), at(u0, high, 0.002)], [nx * 0.988, 0.155, nz * 0.988], [shade, shade, shade * 0.72, shade * 0.72]);
        if (low > v0) writer.quad([at(u0, low, 0), at(u1, low, 0), at(u1, low, lap(low)), at(u0, low, lap(low))], [0, -1, 0], [0.3, 0.3, 0.3, 0.3]);
      }
      return;
    }
    if (u1 - u0 > 1e-3 && v1 - v0 > 1e-3) writer.quad([at(u0, v0, w), at(u1, v0, w), at(u1, v1, w), at(u0, v1, w)], [nx * out, 0, nz * out], shades);
  };

  function panel(writer, [u0, u1, v0, v1], hole, { thick = DEEP, back = 0 } = {}) {
    if (!hole) {
      flat(writer, u0, u1, v0, v1, 0);
      if (back) {
        const { shade } = writer.pen;
        writer.set({ shade: back });
        flat(writer, u0, u1, v0, v1, -thick, -1);
        writer.set({ shade });
      }
      return;
    }
    const [a, c, d, e] = hole;
    const { shade } = writer.pen;
    for (const [w, out] of back ? [[0, 1], [-thick, -1]] : [[0, 1]]) {
      if (out < 0) writer.set({ shade: back });
      flat(writer, u0, a, v0, v1, w, out);
      flat(writer, c, u1, v0, v1, w, out);
      flat(writer, a, c, e, v1, w, out);
      flat(writer, a, c, v0, d, w, out, out > 0 ? [1, 1, 0.75, 0.75] : null);
    }
    writer.set({ shade });
    const inner = [0.95, 0.5, 0.5, 0.95];
    const along = side.t;
    const reveal = (p, q, out, shades = inner) => writer.quad([at(...p, 0), at(...p, -thick), at(...q, -thick), at(...q, 0)], out, shades);
    reveal([a, d], [a, e], [along[0], 0, along[1]]);
    reveal([c, d], [c, e], [-along[0], 0, -along[1]]);
    reveal([a, e], [c, e], [0, -1, 0], [0.7, 0.4, 0.4, 0.7]);
    reveal([a, d], [c, d], [0, 1, 0]);
  }

  function pane([u0, u1, v0, v1], w, { roomAt, see = false, seed, dim = 1, mass = 12 }) {
    const writer = see ? clear : glass;
    const id = piece('glass', [u0, u1, v0, v1, w - 0.006, w], mass * (u1 - u0) * (v1 - v0));
    const light = windowLight(b.id, Math.floor((v0 + 0.3) / FLOOR), nx * 2 + nz, u0 * 10);
    // Squared, because the writer keeps the square root of a colour.
    writer.set({ ...id, color: [light * light, dim, dim], kind: KIND.gloss, shade: 1 });
    const [r0, r1, floor] = roomAt;
    writer.quad([at(u0, v0, w), at(u1, v0, w), at(u1, v1, w), at(u0, v1, w)], [nx, 0, nz], null, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => [u - r0, v - floor, r1 - r0, seed]));
    return id.piece;
  }

  function frame(writer, [a, c, d, e], { bars = 1, cross = 0, w = -DEEP + 0.02, thick = 0.055, wide = 0.055, back = true }) {
    const faces = back ? 'lrtdf' : 'f';
    const [w0, w1] = [w, w + thick];
    box(writer, a, a + wide, d, e, w0, w1, back ? 'rf' : faces);
    box(writer, c - wide, c, d, e, w0, w1, back ? 'lf' : faces);
    box(writer, a + wide, c - wide, d, d + wide, w0, w1, back ? 'tf' : faces);
    box(writer, a + wide, c - wide, e - wide, e, w0, w1, back ? 'df' : faces);
    for (let k = 1; k <= bars; k++) {
      const u = a + ((c - a) * k) / (bars + 1);
      box(writer, u - wide * 0.6, u + wide * 0.6, d + wide, e - wide, w0, w1 + 0.012, back ? 'lrf' : 'f');
    }
    if (cross) box(writer, a + wide, c - wide, d + (e - d) * cross - 0.025, d + (e - d) * cross + 0.025, w0, w1, 'tdf');
  }

  function shutters([a, c, d, e], color, random, home) {
    const half = (c - a) / 2;
    for (const sign of [-1, 1]) {
      if (random() < 0.06) continue;
      const shut = random() < 0.18;
      const inner = sign < 0 ? a : c;
      const [u0, u1] = shut ? [sign < 0 ? a : a + half, sign < 0 ? a + half : c] : [sign < 0 ? inner - half : inner, sign < 0 ? inner : inner + half];
      const w = shut ? -0.07 : 0.012;
      core.set({ ...piece('shutter', [u0, u1, d, e, w, w + 0.04], 14), color, kind: KIND.metal, shade: 1 });
      box(core, u0 + 0.008, u1 - 0.008, d + 0.01, e - 0.01, w, w + 0.028);
      const slats = Math.floor((e - d - 0.2) / 0.075);
      for (let k = 0; k < slats; k++) {
        const v = d + 0.1 + k * 0.075;
        if (Math.abs(v - (d + e) / 2) < 0.06) continue;
        trim.set({ ...core.pen, shade: 0.85 });
        trim.quad([at(u0 + 0.06, v, w + 0.048), at(u1 - 0.06, v, w + 0.048), at(u1 - 0.06, v + 0.062, w + 0.03), at(u0 + 0.06, v + 0.062, w + 0.03)], [nx, 0.35, nz]);
      }
    }
    core.set(home);
  }

  function railing(u0, u1, v, w, style, color, random, home) {
    const id = piece('railing', [u0, u1, v, v + RAIL, 0, w], 18 * (u1 - u0));
    const pen = { ...id, color, kind: KIND.metal, shade: 1 };
    if (style === 'solid') {
      core.set({ ...pen, color: home.color, kind: KIND.plaster });
      box(core, u0, u1, v - 0.1, v + RAIL - 0.12, w - 0.1, w, 'lrtfb');
      box(core, u0, u0 + 0.1, v - 0.1, v + RAIL - 0.12, 0, w - 0.1, 'lrt');
      box(core, u1 - 0.1, u1, v - 0.1, v + RAIL - 0.12, 0, w - 0.1, 'lrt');
      return;
    }
    core.set(pen);
    const rail = (a, c, d, e) => box(core, Math.min(a, c), Math.max(a, c), v + RAIL - 0.04, v + RAIL, d, e, 'lrtdfb');
    rail(u0, u1, w - 0.05, w);
    rail(u0, u0 + 0.04, 0, w - 0.05);
    rail(u1 - 0.04, u1, 0, w - 0.05);
    trim.set(pen);
    const low = (a, c, d, e) => box(trim, a, c, v + 0.09, v + 0.12, d, e, 'lrtdfb');
    low(u0, u1, w - 0.04, w - 0.012);
    low(u0 + 0.008, u0 + 0.03, 0, w);
    low(u1 - 0.03, u1 - 0.008, 0, w);
    const gap = style === 'wide' ? 0.17 : 0.115;
    const bar = (u, d) => box(trim, u - 0.007, u + 0.007, v + 0.1, v + RAIL - 0.03, d - 0.014, d, 'lrfb');
    for (let u = u0 + 0.06; u < u1 - 0.03; u += gap) bar(u, w - 0.02);
    for (let d = 0.1; d < w - 0.05; d += gap) { bar(u0 + 0.02, d); bar(u1 - 0.02, d); }
    if (random() < 0.12) {
      core.set({ ...piece('cloth', [u0, u1, v + 0.1, v + 1, w, w + 0.02], 2), color: [0.12 + random() * 0.5, 0.2 + random() * 0.3, 0.2 + random() * 0.4], kind: KIND.cloth });
      flat(core, u0 + 0.1, u1 - 0.1, v + 0.14, v + RAIL - 0.06, w + 0.01);
    }
  }

  const FLOOR_PEN = { kind: KIND.concrete, shade: 0.9 };
  function balcony(u0, u1, v, { deep = 1.15, style, color, slab, home, random }) {
    core.set({ ...home, ...FLOOR_PEN, color: slab });
    box(core, u0, u1, v - 0.16, v, 0, deep, 'lrtf');
    core.set({ shade: 0.5 });
    box(core, u0, u1, v - 0.16, v, 0, deep, 'd');
    railing(u0 + 0.03, u1 - 0.03, v, deep - 0.03, style, color, random, home);
    core.set(home);
  }

  return { at, box, flat, piece, panel, pane, frame, shutters, railing, balcony, side, long: side.long, nx, nz };
}

export function baysOf(long, wish, corner = 0.35) {
  const count = Math.max(1, Math.round((long - corner * 2) / wish));
  const wide = (long - corner * 2) / count;
  return Array.from({ length: count }, (_, i) => [corner + i * wide, corner + (i + 1) * wide]);
}

export const floorAt = (i) => 0.12 + i * FLOOR;
