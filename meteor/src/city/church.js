import { cityHeight } from '../ground/height.js';
import { randomFrom } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';
import { sidesOf } from './facade.js';
import { across, archHole, createMason, part, rectHole, ringOf, roundHole } from './masonry.js';
import { slab } from './pieces.js';
import { createWriter, unit } from './writer.js';

export const CHURCH_ID = -2;
export const NAVE = { x0: 162, x1: 177, z0: -24, z1: -10 };
export const TOWER = { x0: 158, x1: 164, z0: -10, z1: -4 };
export const FLOOR_Y = cityHeight(NAVE.x0) + 0.54;
export const EAVES = 11;
const RISE = 3.6;
export const TOWER_TOP = 24.4;
const APEX = 27.3;
const THICK = 0.6;

const PLASTER = [0.6, 0.53, 0.4];
const OCHRE = [0.42, 0.27, 0.11];
const STONE = [0.44, 0.39, 0.3];
const IRON = [0.035, 0.037, 0.04];
const TILE = [0.34, 0.14, 0.08];

export function writeChurch(pieces) {
  const w = createWriter();
  const random = randomFrom(71);
  const from = pieces.list.length;
  const piece = (kind, at, size, mass, more) => part(pieces, w, kind, at, size, mass, CHURCH_ID, more);
  const paint = (color, kind, shade = 1) => w.set({ color, kind, shade });

  const wallPiece = (m, kind, u0, u1, v0, v1) => {
    const lo = v0 ?? Math.min(m.ground(u0), m.ground(u1));
    const hi = typeof v1 === 'function' ? Math.max(v1(u0), v1(u1)) : v1;
    const [nx] = m.face.n;
    piece(kind, m.at((u0 + u1) / 2, (lo + hi) / 2, -THICK / 2), nx ? [THICK, hi - lo, u1 - u0] : [u1 - u0, hi - lo, THICK], 1900 * (u1 - u0) * (hi - lo) * THICK * 0.6);
    paint(PLASTER, KIND.plaster);
  };

  // The faces along x also cover the small square where two sides meet, which would otherwise stay open.
  const quoins = (m, long, v0, v1, left) => {
    const proud = 0.05;
    const overlap = m.face.n[0] ? proud : 0;
    for (let k = Math.ceil((v0 - 0.02) / 0.46); k * 0.46 < v1 - 0.1; k++) {
      const wide = (k + (left ? 0 : 1)) % 2 ? 0.72 : 0.44;
      const [a, c] = left ? [-overlap, wide] : [long - wide, long + overlap];
      const tone = 0.85 + random() * 0.3;
      paint(OCHRE.map((v) => v * tone), KIND.concrete);
      m.box(a, c, Math.max(v0, k * 0.46 + 0.012), Math.min(v1, (k + 1) * 0.46 - 0.012), -0.02, proud);
    }
  };

  const cornice = (m, long, v, { deep = 0.3, high = 0.3, kind = 'church cornice' } = {}) => {
    const along = m.face.n[0] ? [-deep, long / 2, long + deep] : [0.12, long / 2, long - 0.12];
    for (let i = 0; i < 2; i++) {
      const [a, c] = [along[i], along[i + 1]];
      piece(kind, m.at((a + c) / 2, v, deep / 2), m.face.n[0] ? [deep + 0.2, high, c - a] : [c - a, high, deep + 0.2], 260 * (c - a));
      paint(STONE, KIND.concrete);
      m.box(a, c, v - high / 2, v, -0.1, deep * 0.6);
      paint(OCHRE, KIND.concrete);
      m.box(a, c, v, v + high / 2, -0.1, deep);
    }
  };

  const glazing = (m, hole, { depth = 0.42, lit = 1, mullions = 1 } = {}) => {
    const mid = (hole.a + hole.c) / 2;
    const [low, high] = [hole.bottom(mid), hole.top(mid)];
    piece('church window', m.at(mid, (low + high) / 2, -depth), [0.15, high - low, hole.c - hole.a], 40);
    const us = [];
    const cols = Math.max(2, Math.round((hole.c - hole.a) / 0.26));
    for (let i = 0; i <= cols; i++) us.push(hole.a + ((hole.c - hole.a) * i) / cols);
    for (let i = 0; i < cols; i++) {
      const [a, c] = [us[i], us[i + 1]];
      const [bottom, top] = [Math.max(hole.bottom(a), hole.bottom(c)), Math.min(hole.top(a), hole.top(c))];
      const edge = (u, f) => [u, f(u), -depth];
      const rows = Math.max(1, Math.round((top - bottom) / 0.34));
      for (let j = 0; j < rows; j++) {
        const glow = lit * (0.55 + random() * 0.75) * (1 - 0.35 * (j / rows));
        const blue = random() < 0.12;
        paint(blue ? [0.03 * glow, 0.05 * glow, 0.09 * glow] : [0.2 * glow, (0.085 + random() * 0.035) * glow, 0.022 * glow], KIND.glow);
        const [p, q] = [bottom + ((top - bottom) * j) / rows, bottom + ((top - bottom) * (j + 1)) / rows];
        m.quad([[a, p, -depth], [c, p, -depth], [c, q, -depth], [a, q, -depth]], m.out(1));
      }
      paint([0.02 * lit, 0.009 * lit, 0.003 * lit], KIND.glow);
      if (hole.top(a) - top > 0.01 || hole.top(c) - top > 0.01) m.quad([[a, top, -depth], [c, top, -depth], edge(c, hole.top), edge(a, hole.top)], m.out(1));
      if (bottom - hole.bottom(a) > 0.01 || bottom - hole.bottom(c) > 0.01) m.quad([edge(a, hole.bottom), edge(c, hole.bottom), [c, bottom, -depth], [a, bottom, -depth]], m.out(1));
    }
    paint(IRON, KIND.metal);
    for (let k = 1; k <= mullions; k++) {
      const u = hole.a + ((hole.c - hole.a) * k) / (mullions + 1);
      m.box(u - 0.025, u + 0.025, hole.bottom(u), hole.top(u), -depth, -depth + 0.05);
    }
    for (let v = low + 0.55; v < high - 0.2; v += 0.55) {
      const inside = across(hole).filter((u) => hole.top(u) >= v && hole.bottom(u) <= v);
      if (inside.length > 1) m.box(inside[0], inside.at(-1), v - 0.018, v + 0.018, -depth, -depth + 0.04);
    }
  };

  const surround = (m, hole, spring, wide, proud) => {
    const { cu, r } = hole;
    const sill = hole.bottom(cu);
    const inner = [[cu + r, sill], ...ringOf(cu, spring, r, 0, Math.PI, 14), [cu - r, sill]];
    const outer = [[cu + r + wide, sill], ...ringOf(cu, spring, r + wide, 0, Math.PI, 14), [cu - r - wide, sill]];
    paint(STONE, KIND.concrete);
    m.band(inner, outer, -0.05, proud);
  };

  const nave = sidesOf({ ...NAVE, ground: FLOOR_Y });
  const naveFront = createMason(w, nave[0]);
  const door = archHole(7, 1.3, 0, 2.9);
  const rose = roundHole(7, 6.45, 1.1);

  const lancet = (cu) => archHole(cu, 0.52, 4.3, 6.35);
  const rows = [null, 3.9, 7.9, EAVES];
  for (const [index, side] of nave.entries()) {
    const m = createMason(w, side);
    const front = index === 0;
    const columns = front ? [0, 2.5, 5, 9, 11.5, 14] : side.long === 14 ? [0, 3.5, 7, 10.5, 14] : [0, 3, 6, 9, 12, 15];
    const heights = front ? [null, 4.6, 7.9, EAVES] : rows;
    const windows = front ? [] : index === 1 ? [1, 2] : [1, 3];
    for (let row = 0; row < 3; row++) for (let c = 0; c + 1 < columns.length; c++) {
      const [u0, u1, v0, v1] = [columns[c], columns[c + 1], heights[row], heights[row + 1]];
      let hole = null;
      if (front && c === 2) hole = row === 0 ? door : row === 1 ? rose : null;
      if (row === 1 && windows.includes(c)) hole = lancet((u0 + u1) / 2);
      wallPiece(m, 'church wall', u0, u1, v0, v1);
      m.block(u0, u1, v0, v1, { hole, thick: THICK });
      if (row === 0) {
        paint(OCHRE, KIND.concrete);
        const spans = front && c === 2 ? [[u0, door.a - 0.45], [door.c + 0.45, u1]] : [[u0, u1]];
        for (const [a, b] of spans) {
          const top = 0.45;
          m.quad([[a, m.ground(a), 0.09], [b, m.ground(b), 0.09], [b, top, 0.09], [a, top, 0.09]], m.out(1));
          m.quad([[a, top, 0], [b, top, 0], [b, top, 0.09], [a, top, 0.09]], [0, 1, 0]);
          for (const [u, s] of [[a, -1], [b, 1]]) m.quad([[u, m.ground(u), 0], [u, m.ground(u), 0.09], [u, top, 0.09], [u, top, 0]], m.flat(s, 0));
        }
      }
      if (c === 0 || c + 2 === columns.length) quoins(m, side.long, v0 ?? 0.45, v1, c === 0);
      if (front && (c === 1 || c === 3)) {
        paint(OCHRE, KIND.concrete);
        const u = c === 1 ? u1 - 0.55 : u0 + 0.1;
        m.box(u, u + 0.45, Math.max(0.45, v0 ?? 0.45), v1 - 0.01, -0.02, 0.11);
      }
      if (hole && row === 1 && !front) {
        surround(m, hole, 6.35, 0.2, 0.07);
        paint(STONE, KIND.concrete);
        m.box(hole.a - 0.3, hole.c + 0.3, 4.08, 4.3, -0.3, 0.16);
        glazing(m, hole);
      }
    }
    cornice(m, side.long, EAVES, { deep: 0.34, high: 0.34 });
  }

  wallPiece(naveFront, 'church portal', 5, 9, 0.4, 4.6);
  surround(naveFront, door, 2.9, 0.26, 0.14);
  surround(naveFront, archHole(7, 1.56, 0, 2.9), 2.9, 0.22, 0.24);
  paint(OCHRE, KIND.concrete);
  for (const s of [-1, 1]) {
    const u = 7 + s * 1.56;
    naveFront.box(u - 0.3, u + 0.3, 2.78, 3.02, 0, 0.32);
    naveFront.box(u - 0.28, u + 0.28, 0, 0.35, 0, 0.3);
  }
  naveFront.box(4.75, 9.25, 4.74, 4.96, -0.05, 0.42);
  paint(STONE, KIND.concrete);
  naveFront.box(4.9, 9.1, 4.62, 4.74, -0.05, 0.3);

  piece('church window', naveFront.at(7, 6.45, 0.1), [0.3, 2.9, 2.9], 420);
  paint(STONE, KIND.concrete);
  naveFront.band(ringOf(7, 6.45, 1.1, 0, Math.PI * 2, 32), ringOf(7, 6.45, 1.42, 0, Math.PI * 2, 32), -0.05, 0.14);
  paint(OCHRE, KIND.concrete);
  naveFront.band(ringOf(7, 6.45, 1.42, 0, Math.PI * 2, 32), ringOf(7, 6.45, 1.55, 0, Math.PI * 2, 32), -0.02, 0.08);
  glazing(naveFront, rose, { depth: 0.34, mullions: 0 });
  paint(STONE, KIND.concrete);
  naveFront.band(ringOf(7, 6.45, 0.3, 0, Math.PI * 2, 24), ringOf(7, 6.45, 0.42, 0, Math.PI * 2, 24), -0.34, -0.22);
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * Math.PI * 2;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const line = (off) => [0.42, 1.1].map((r) => [7 + c * r - s * off, 6.45 + s * r + c * off]);
    naveFront.band(line(-0.04), line(0.04), -0.34, -0.24);
  }

  for (const [u0, u1, sign] of [[door.a, 7, -1], [7, door.c, 1]]) {
    piece('church door', naveFront.at((u0 + u1) / 2, 2.1, -0.45), [0.12, 4.2, 1.3], 120);
    for (let u = u0; u < u1 - 0.01; u += 0.216) {
      const b = Math.min(u1, u + 0.216) - 0.008;
      const tone = 0.8 + random() * 0.35;
      paint([0.115 * tone, 0.06 * tone, 0.03 * tone], KIND.planks);
      naveFront.quad([[u, 0.02, -0.45], [b, 0.02, -0.45], [b, door.top(b), -0.45], [u, door.top(u), -0.45]], naveFront.out(1));
    }
    paint([0.07, 0.038, 0.02], KIND.planks, 0.7);
    naveFront.quad([[u0, 0.02, -0.52], [u1, 0.02, -0.52], [u1, door.top(u1), -0.52], [u0, door.top(u0), -0.52]], naveFront.out(-1));
    paint(IRON, KIND.metal);
    for (const v of [0.55, 1.75, 2.85]) {
      naveFront.box(u0 + 0.05, u1 - 0.05, v, v + 0.07, -0.45, -0.425);
      for (let u = u0 + 0.16; u < u1 - 0.1; u += 0.22) naveFront.box(u, u + 0.045, v + 0.3, v + 0.345, -0.45, -0.415);
    }
    paint([0.3, 0.2, 0.08], KIND.chrome);
    naveFront.box(7 + sign * 0.14 - 0.03, 7 + sign * 0.14 + 0.03, 1.3, 1.55, -0.45, -0.37);
  }

  piece('church lamp', naveFront.at(7, 5.35, 0.35), [0.6, 0.6, 0.3], 8);
  paint(IRON, KIND.metal);
  w.tube([naveFront.at(7, 5.75, 0), naveFront.at(7, 5.72, 0.45), naveFront.at(7, 5.58, 0.55)], 0.022, 6);
  w.lathe(naveFront.at(7, 5.48, 0.55), [[0.17, 0], [0.11, 0.08], [0, 0.13]], 8);
  w.lathe(naveFront.at(7, 5.12, 0.55), [[0, 0], [0.07, 0.03], [0.09, 0.05]], 8);
  paint([0.42, 0.24, 0.09], KIND.glow);
  w.lathe(naveFront.at(7, 5.17, 0.55), [[0.075, 0], [0.12, 0.31]], 8);

  // One band of stone for each step, because nested boxes would share side faces and flicker.
  for (let k = 0; k < 3; k++) {
    const [x0, x1] = [NAVE.x0 - 0.38 * (3 - k), NAVE.x0 - 0.38 * (2 - k)];
    const top = FLOOR_Y - 0.18 * (2 - k);
    const [z0, z1] = [-20.6 + k * 0.38, -13.4 - k * 0.38];
    for (let i = 0; i < 3; i++) {
      const [a, b] = [z0 + ((z1 - z0) * i) / 3, z0 + ((z1 - z0) * (i + 1)) / 3];
      const lo = cityHeight(x0);
      piece('church step', [(x0 + x1) / 2, (lo + top) / 2, (a + b) / 2], [x1 - x0, top - lo, b - a], 600);
      const tone = 0.85 + random() * 0.2;
      paint(STONE.map((v) => v * tone), KIND.concrete);
      w.quad([[x0, lo, a + 0.006], [x0, top, a + 0.006], [x0, top, b - 0.006], [x0, lo, b - 0.006]], [-1, 0, 0]);
      w.quad([[x0, top, a + 0.006], [x1, top, a + 0.006], [x1, top, b - 0.006], [x0, top, b - 0.006]], [0, 1, 0]);
      for (const [z, s] of [[a + 0.006, -1], [b - 0.006, 1]]) w.quad([[x0, lo, z], [x1, cityHeight(x1), z], [x1, top, z], [x0, top, z]], [0, 0, s]);
    }
  }

  const slopeUp = (u) => EAVES + 0.17 + RISE * (1 - Math.abs(u - 7) / 7);
  for (const side of [nave[0], nave[1]]) {
    const m = createMason(w, side);
    for (const [u0, u1] of [[0, 3.5], [3.5, 7], [7, 10.5], [10.5, 14]]) {
      wallPiece(m, 'church gable', u0, u1, EAVES + 0.17, slopeUp);
      m.block(u0, u1, EAVES + 0.17, slopeUp, { thick: THICK });
      paint(STONE, KIND.concrete);
      m.band([[u0, slopeUp(u0) - 0.05], [u1, slopeUp(u1) - 0.05]], [[u0, slopeUp(u0) + 0.32], [u1, slopeUp(u1) + 0.32]], -THICK, 0.16);
    }
    piece('church cross', m.at(7, slopeUp(7) + 0.75, -0.2), [0.5, 0.9, 0.3], 60);
    paint(STONE, KIND.concrete);
    m.box(6.82, 7.18, slopeUp(7) + 0.25, slopeUp(7) + 0.5, -0.4, 0.05);
    paint(IRON, KIND.metal);
    m.box(6.965, 7.035, slopeUp(7) + 0.5, slopeUp(7) + 1.25, -0.2, -0.13);
    m.box(6.75, 7.25, slopeUp(7) + 0.95, slopeUp(7) + 1.02, -0.2, -0.13);
  }

  const half = (NAVE.z1 - NAVE.z0) / 2;
  const cz = (NAVE.z0 + NAVE.z1) / 2;
  const slope = RISE / half;
  const edge = half + 0.4;
  const roofY = (s) => FLOOR_Y + EAVES + 0.14 + RISE - s * slope;
  const long = NAVE.x1 - NAVE.x0 - 1.1;
  for (const side of [-1, 1]) for (let k = 0; k < 5; k++) for (let j = 0; j < 2; j++) {
    const [x0, x1] = [NAVE.x0 + 0.55 + (long * k) / 5, NAVE.x0 + 0.55 + (long * (k + 1)) / 5];
    const [s0, s1] = [(edge * j) / 2, (edge * (j + 1)) / 2];
    const at = [(x0 + x1) / 2, roofY((s0 + s1) / 2) + 0.05, cz + (side * (s0 + s1)) / 2];
    piece('church roof', at, [x1 - x0, (s1 - s0) * slope + 0.3, s1 - s0], 900, { lay: slab([0, side], slope, x1 - x0, s1 - s0, 0.22) });
    const normal = unit([0, 1, side * slope]);
    const ring = (lift) => [[x0, roofY(s0) + lift, cz + side * s0], [x1, roofY(s0) + lift, cz + side * s0], [x1, roofY(s1) + lift, cz + side * s1], [x0, roofY(s1) + lift, cz + side * s1]];
    const tone = 0.85 + random() * 0.3;
    paint(TILE.map((v) => v * tone), KIND.tilesX);
    w.quad(ring(0.13), normal);
    paint([0.2, 0.14, 0.09], KIND.planks, 0.5);
    w.quad(ring(-0.06), normal.map((v) => -v));
    const [p, q] = [ring(0.13), ring(-0.06)];
    for (const [a, b, out] of [[0, 1, [0, 0, -side]], [1, 2, [1, 0, 0]], [2, 3, [0, 0, side]], [3, 0, [-1, 0, 0]]]) w.quad([p[a], p[b], q[b], q[a]], out);
    paint(TILE.map((v) => v * 0.8), KIND.tilesX);
    if (j === 1) for (let x = x0 + 0.14; x < x1; x += 0.31) w.tube([[x, roofY(s1) + 0.14, cz + side * (s1 + 0.04)], [x, roofY(s1 - 0.5) + 0.17, cz + side * (s1 - 0.5)]], 0.07, 6, { capped: true });
    if (j === 0 && side > 0) {
      paint(TILE.map((v) => v * 0.9), KIND.dyedHard);
      w.tube([[x0, roofY(0) + 0.14, cz], [x1 - 0.02, roofY(0) + 0.14, cz]], 0.14, 9, { capped: true });
    }
  }

  const tower = sidesOf({ ...TOWER, ground: FLOOR_Y });
  const stages = [
    { rows: [null, 3.7, 7.4], window: [0, 4.5, 5.5] },
    { rows: [7.4, 10.8, 14.2], window: [1, 11.2, 12.7] },
    { rows: [14.2, 16.8, 19.4] },
  ];
  for (const side of tower) {
    const m = createMason(w, side);
    const full = side.n[0] !== 0;
    const columns = full ? [0, 2, 4, 6] : [THICK, 2, 4, 6 - THICK];
    for (const stage of stages) {
      for (let row = 0; row < 2; row++) {
        const [v0, v1] = [stage.rows[row], stage.rows[row + 1]];
        const cuts = stage.window ? columns : [columns[0], 3, columns.at(-1)];
        for (let c = 0; c + 1 < cuts.length; c++) {
          const [u0, u1] = [cuts[c], cuts[c + 1]];
          const slit = stage.window && c === 1 && row === stage.window[0] ? archHole(3, 0.34, stage.window[1], stage.window[2]) : null;
          wallPiece(m, 'church tower', u0, u1, v0, v1);
          m.block(u0, u1, v0, v1, { hole: slit, thick: THICK });
          if (c === 0 || c === cuts.length - 2) quoins(m, 6, v0 ?? 0.45, v1, c === 0);
          if (v0 === null) {
            paint(OCHRE, KIND.concrete);
            m.quad([[u0, m.ground(u0), 0.1], [u1, m.ground(u1), 0.1], [u1, 0.45, 0.1], [u0, 0.45, 0.1]], m.out(1));
            m.quad([[u0, 0.45, 0], [u1, 0.45, 0], [u1, 0.45, 0.1], [u0, 0.45, 0.1]], [0, 1, 0]);
          }
          if (slit) {
            surround(m, slit, stage.window[2], 0.17, 0.08);
            paint(STONE, KIND.concrete);
            m.box(slit.a - 0.25, slit.c + 0.25, stage.window[1] - 0.2, stage.window[1], -0.3, 0.14);
            glazing(m, slit, { lit: 0.35, mullions: 0 });
          }
        }
      }
      cornice(m, 6, stage.rows[2], { deep: 0.36, high: 0.36 });
    }

    for (const [u0, u1] of full ? [[0, 3], [3, 6]] : [[THICK, 3], [3, 6 - THICK]]) {
      const left = u0 < 3;
      const span = left ? { from: 1.45, to: 3 } : { from: 3, to: 4.55 };
      for (const [v0, v1, hole] of [[19.4, 22.1, { ...rectHole(span.from, span.to, 20.1, 22.1), steps: 1 }], [22.1, TOWER_TOP, archHole(3, 1.55, 22.1, 22.1, span)]]) {
        wallPiece(m, 'church belfry', u0, u1, v0, v1);
        m.block(u0, u1, v0, v1, { hole, thick: THICK, backShade: 0.45 });
        quoins(m, 6, v0, v1, left);
        paint(STONE, KIND.concrete);
        if (v0 === 19.4) {
          const jamb = left ? [1.45 - 0.22, 1.45] : [4.55, 4.77];
          m.box(jamb[0], jamb[1], 20.1, 22.1, -0.05, 0.1);
          m.box(left ? 1.15 : 3, left ? 3 : 4.85, 19.88, 20.1, -0.45, 0.2);
          paint(IRON, KIND.metal);
          for (let u = span.from + 0.12; u < span.to - 0.05; u += 0.2) w.tube([m.at(u, 20.1, -0.2), m.at(u, 20.95, -0.2)], 0.012, 4);
          w.tube([m.at(span.from, 20.95, -0.2), m.at(span.to, 20.95, -0.2)], 0.022, 5);
          paint(OCHRE, KIND.concrete);
          m.box(left ? 1.1 : 4.5, left ? 1.5 : 4.9, 21.95, 22.2, -0.05, 0.16);
        } else {
          const [t0, t1] = left ? [Math.PI / 2, Math.PI] : [0, Math.PI / 2];
          m.band(ringOf(3, 22.1, 1.55, t0, t1, 9), ringOf(3, 22.1, 1.83, t0, t1, 9), -0.05, 0.11);
        }
      }
    }
    cornice(m, 6, TOWER_TOP, { deep: 0.48, high: 0.44 });
  }

  const [tx, tz] = [(TOWER.x0 + TOWER.x1) / 2, (TOWER.z0 + TOWER.z1) / 2];
  piece('church belfry floor', [tx, FLOOR_Y + 19.3, tz], [4.8, 0.2, 4.8], 3000);
  paint([0.2, 0.15, 0.1], KIND.planks, 0.55);
  w.box([tx - 2.45, FLOOR_Y + 19.2, tz - 2.45], [tx + 2.45, FLOOR_Y + 19.42, tz + 2.45]);
  piece('church belfry beam', [tx, FLOOR_Y + 22.75, tz], [4.8, 0.35, 0.3], 400);
  paint([0.13, 0.085, 0.05], KIND.planks, 0.8);
  w.box([tx - 0.16, FLOOR_Y + 22.6, tz - 2.45], [tx + 0.16, FLOOR_Y + 22.95, tz + 2.45]);
  piece('church bell', [tx, FLOOR_Y + 21.6, tz], [1.7, 1.8, 1.7], 1400);
  paint([0.36, 0.2, 0.07], KIND.chrome);
  w.lathe([tx, FLOOR_Y + 20.75, tz], [[0.86, 0], [0.87, 0.08], [0.72, 0.2], [0.6, 0.5], [0.52, 0.9], [0.46, 1.2], [0.33, 1.36], [0, 1.42]], 24);
  paint([0.14, 0.08, 0.03], KIND.chrome, 0.4);
  w.lathe([tx, FLOOR_Y + 20.75, tz], [[0, 1.3], [0.42, 1.14], [0.55, 0.5], [0.78, 0.04], [0.86, 0]], 24);
  paint(IRON, KIND.metal);
  w.tube([[tx, FLOOR_Y + 21.9, tz], [tx, FLOOR_Y + 20.6, tz]], 0.04, 6);
  w.lathe([tx, FLOOR_Y + 20.45, tz], [[0, 0], [0.1, 0.07], [0.1, 0.13], [0, 0.2]], 8);
  w.box([tx - 0.25, FLOOR_Y + 22.1, tz - 0.6], [tx + 0.25, FLOOR_Y + 22.6, tz + 0.6]);

  const rim = 3.45;
  const base = FLOOR_Y + TOWER_TOP + 0.24;
  const apex = FLOOR_Y + APEX + 0.3;
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const corner = (share, s, lift) => {
      const r = rim * (1 - share);
      return [tx + nx * r - nz * r * s, base + (apex - base) * share + lift, tz + nz * r + nx * r * s];
    };
    const normal = unit([nx * (apex - base), rim, nz * (apex - base)]);
    for (const [a, b] of [[0, 0.5], [0.5, 1]]) {
      const mid = corner((a + b) / 2, 0, 0);
      piece('church spire roof', mid, nx ? [rim / 2, (apex - base) / 2, rim * (2 - a - b)] : [rim * (2 - a - b), (apex - base) / 2, rim / 2], 700);
      const ring = (lift) => (b === 1 ? [corner(a, -1, lift), corner(a, 1, lift), corner(1, 0, lift)] : [corner(a, -1, lift), corner(a, 1, lift), corner(b, 1, lift), corner(b, -1, lift)]);
      paint(TILE, nx ? KIND.tilesZ : KIND.tilesX);
      w.quad(ring(0.08), normal);
      paint([0.2, 0.14, 0.09], KIND.planks, 0.45);
      w.quad(ring(-0.08), normal.map((v) => -v));
      paint(TILE.map((v) => v * 0.8), KIND.dyedHard);
      w.tube([corner(a, 1, 0.1), corner(Math.min(b, 0.985), 1, 0.1)], 0.09, 7, { capped: true });
      if (a === 0) {
        paint(STONE, KIND.concrete);
        const [p, q] = [corner(0, -1, -0.08), corner(0, 1, -0.08)];
        w.quad([p, q, [q[0], q[1] + 0.16, q[2]], [p[0], p[1] + 0.16, p[2]]], [nx, 0, nz]);
      }
    }
  }
  piece('church cross', [tx, apex + 0.8, tz], [0.9, 1.7, 0.2], 90);
  paint([0.28, 0.17, 0.06], KIND.chrome);
  w.lathe([tx, apex - 0.12, tz], [[0.1, 0], [0.22, 0.14], [0.2, 0.3], [0.06, 0.4], [0, 0.42]], 12);
  paint(IRON, KIND.metal);
  w.box([tx - 0.045, apex + 0.25, tz - 0.045], [tx + 0.045, apex + 1.65, tz + 0.045]);
  w.box([tx - 0.045, apex + 1.15, tz - 0.42], [tx + 0.045, apex + 1.24, tz + 0.42]);

  for (const side of [tower[0], tower[1], tower[2]]) {
    const m = createMason(w, side);
    const [cu, cv] = [3, 16.8];
    piece('church clock', m.at(cu, cv, 0.08), side.n[0] ? [0.2, 2.6, 2.6] : [2.6, 2.6, 0.2], 180);
    paint([0.1, 0.085, 0.055], KIND.glow);
    const face = ringOf(cu, cv, 1.02, 0, Math.PI * 2, 36);
    for (let i = 0; i < 36; i++) m.quad([[cu, cv, 0.07], [...face[i], 0.07], [...face[i + 1], 0.07]], m.out(1));
    paint(OCHRE, KIND.concrete);
    m.band(face, ringOf(cu, cv, 1.28, 0, Math.PI * 2, 36), -0.02, 0.13);
    paint(IRON, KIND.metal);
    const stroke = (angle, r0, r1, wide, lift) => {
      // Mirrored by side, because u runs towards the viewer's left on some faces.
      const flip = side.n[0] * side.t[1] - side.n[1] * side.t[0] > 0 ? 1 : -1;
      const [s, c] = [Math.sin(angle) * flip, Math.cos(angle)];
      const line = (off) => [r0, r1].map((r) => [cu + s * r + c * off, cv + c * r - s * off]);
      m.band(line(-wide), line(wide), 0.07, lift);
    };
    for (let k = 0; k < 12; k++) stroke((k / 12) * Math.PI * 2, k % 3 ? 0.84 : 0.76, 0.95, k % 3 ? 0.016 : 0.035, 0.085);
    stroke((7.67 / 12) * Math.PI * 2, -0.12, 0.55, 0.045, 0.1);
    stroke((8 / 12) * Math.PI * 2, -0.15, 0.85, 0.028, 0.115);
  }

  const lights = [{ x: NAVE.x0 - 1.1, z: (NAVE.z0 + NAVE.z1) / 2, y: FLOOR_Y + 4.9, power: 30, reach: 13 }];
  const blocks = [NAVE, TOWER].map((b) => ({ ...b, ground: cityHeight(b.x0), height: b === NAVE ? EAVES + 0.5 : TOWER_TOP }));
  const walls = [{ ...NAVE, y0: -5, y1: FLOOR_Y + EAVES + RISE }, { ...TOWER, y0: -5, y1: FLOOR_Y + APEX + 1 }];
  return { writer: w, from, to: pieces.list.length, lights, blocks, walls };
}
