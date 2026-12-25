import { clamp, mix, smooth } from '../ground/noise.js';
import { KIND } from '../materials/solid.js';

export const CORNER = 0.33;
const TURN = 0.42;
const EDGE = 0.62;
const FIRST = Math.asin(1 - CORNER / TURN);
const DARK = [0.012, 0.013, 0.014];
const PLASTIC = [0.045, 0.046, 0.048];
const RED = [0.3, 0.008, 0.008];
const AMBER = [0.5, 0.17, 0.012];
const PALE = [0.5, 0.5, 0.5];

const cornerZ = (half, k) => half - TURN + TURN * Math.sin(mix(FIRST, Math.PI / 2, k));
export const cornerStations = (half, count) => Array.from({ length: count + 1 }, (_, i) => cornerZ(half, i / count));

// One skin goes round both corners, because lamps set onto a flat end stick out as boxes.
export function writeEnd(end, spec, shape, { solid, glass, printed, corners, fine }) {
  const { half, low, side, shoulder } = shape;
  const floor = low(end * half);
  const front = end < 0;
  const bump = floor + (front ? 0.29 : 0.27);
  const paint = { color: [1, 1, 1], kind: KIND.gloss, shade: 1 };
  const bumperLook = spec.dark ? { color: PLASTIC, kind: KIND.smooth, shade: 1 } : paint;

  const placeOf = (u) => {
    const a = Math.abs(u);
    if (a <= EDGE) return { z: half, q: a / EDGE, k: 1 };
    const k = clamp((1 - a) / (1 - EDGE), 0, 1);
    return { z: cornerZ(half, k), q: 1, k };
  };
  const topAt = (u) => {
    const { z, q } = placeOf(u);
    return q >= 1 ? shoulder(end * z) : shape.at(end * z, 0.75 + 0.25 * (Math.acos(q) * 2 / Math.PI))[1];
  };
  const lowAt = (u) => low(end * placeOf(u).z);
  const skin = (u, y, inward = 0) => {
    const { z, q, k } = placeOf(u);
    const s = Math.sign(u) || 1;
    const [bottom, top] = [lowAt(u), topAt(u)];
    const h = clamp((y - bottom) / (top - bottom), 0, 1);
    const belly = 0.06 * (1 - q * q) ** 1.3 * (1 - h ** 5);
    const bumper = (0.034 * smooth(bump + 0.01, bump - 0.01, y) - 0.05 * smooth(0.12, 0, y - bottom)) * smooth(0, 0.45, k);
    const [dx, dz] = [Math.cos(k * Math.PI * 0.5), Math.sin(k * Math.PI * 0.5)];
    const out = belly + bumper - inward;
    return [s * (q * side(end * z, y) + dx * out), y, end * (z + dz * out)];
  };
  const normalAt = (u, y) => {
    const [e, f] = [0.004, 0.003];
    const [a, b] = [skin(clamp(u - e, -1, 1), y), skin(clamp(u + e, -1, 1), y)];
    const [c, d] = [skin(u, y - f), skin(u, y + f)];
    const p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const q = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const size = (Math.hypot(...n) || 1) * (n[2] * end + n[0] * u * 0.5 < 0 ? -1 : 1);
    return n.map((v) => v / size);
  };

  const wide = side(end * half, bump + 0.05);
  const plateU = (0.268 / wide) * EDGE;
  const [lampIn, lampOut] = front ? [spec.lamps?.[0] ?? 0.44, 0.93] : [spec.lamps?.[1] ?? 0.6, 0.96];
  const mouth = lampIn - 0.035;
  const lampTop = (u) => (front ? topAt(u) - 0.022 : Math.min(topAt(u) - 0.035, spec.tailTop ?? 9));
  const lampLow = (u) => {
    const out = clamp((Math.abs(u) - lampIn) / (lampOut - lampIn), 0, 1);
    return front ? Math.max(bump + 0.022, lampTop(u) - mix(0.09, 0.15, out)) : bump + 0.06 + 0.02 * out;
  };
  const plate = front ? [bump - 0.135, bump - 0.022] : [bump + 0.095, bump + 0.208];
  const rows = front
    ? [lowAt, () => floor + 0.035, () => floor + 0.12, () => plate[0], () => plate[1], () => bump - 0.012, () => bump - 0.004, () => bump + 0.004, () => bump + 0.012, lampLow, lampTop, topAt]
    : [lowAt, () => floor + 0.05, () => floor + 0.14, () => bump - 0.012, () => bump - 0.004, () => bump + 0.004, () => bump + 0.012, lampLow, () => plate[0], () => plate[1], lampTop, topAt];
  const [gapRow, lampRow, plateRow] = front ? [6, [9, 10], [3, 4]] : [4, [7, 10], [8, 9]];
  const heights = (u) => {
    const [bottom, top] = [lowAt(u), topAt(u)];
    let last = bottom - 1;
    return rows.map((row, j) => { last = j === rows.length - 1 ? top : Math.min(top - 0.002 * (rows.length - j), Math.max(last + 0.001, bottom + 0.001 * j, row(u))); return last; });
  };
  const fineRows = rows.slice(1).flatMap((_, j) => {
    const [a, b] = [heights(0)[j], heights(0)[j + 1]];
    const parts = Math.max(1, Math.ceil((b - a) / (fine ? 0.05 : 0.4)));
    return Array.from({ length: parts }, (_, k) => [j, k / parts]);
  }).concat([[rows.length - 1, 0]]);
  const heightAt = (list, [j, part]) => (part ? mix(list[j], list[j + 1], part) : list[j]);

  const marks = [...new Set([0, 0.42, plateU, mouth, lampIn, mix(lampIn, lampOut, 0.42), lampOut, EDGE, 1].flatMap((v) => [v, -v]).map((v) => Math.round(v * 1e4) / 1e4 + 0))].sort((a, b) => a - b);
  const columns = marks.slice(1).flatMap((b, i) => {
    const a = marks[i];
    const parts = Math.max(1, Math.ceil((b - a) / (fine ? 0.036 : 0.2)));
    return Array.from({ length: parts }, (_, k) => mix(a, b, k / parts));
  }).concat([1]);
  const lists = columns.map(heights);

  const within = (v, [a, b]) => v > a && v < b;
  const regionOf = (u, j) => {
    const a = Math.abs(u);
    if (j >= lampRow[0] && j < lampRow[1] && within(a, [lampIn, lampOut])) return 'lamp';
    if (front && j >= lampRow[0] && j < lampRow[1] && a < mouth) return 'grille';
    if (front && j === 1 && a < 0.42) return 'intake';
    if (j >= plateRow[0] && j < plateRow[1] && a < plateU) return 'plate';
    if (j === gapRow) return 'gap';
    return j < gapRow ? (j === 0 ? 'under' : 'bumper') : 'body';
  };
  const LOOKS = { body: paint, bumper: bumperLook, under: { color: DARK, kind: KIND.smooth, shade: 0.7 }, gap: { color: DARK, kind: KIND.rubber, shade: 0.15 } };
  const DEPTH = { lamp: front ? 0.085 : 0.012, grille: 0.07, intake: 0.1, plate: 0.02 };
  const extra = (u, y) => [u, y, 9, 0.4];

  const cell = (writer, us, js, inward, bend = null, values = null) => {
    const ring = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
      const u = columns[us + a];
      const y = heightAt(lists[us + a], fineRows[js + b]);
      const n = normalAt(u, y);
      if (bend) { n[0] += bend * (a - 0.5); n[1] += bend * (b - 0.5); }
      const size = Math.hypot(...n);
      return writer.point(skin(u, y, inward), n.map((v) => v / size), writer.pen.shade, values?.(u, y));
    });
    if (end < 0) { writer.triangle(ring[0], ring[2], ring[1]); writer.triangle(ring[0], ring[3], ring[2]); } else { writer.triangle(ring[0], ring[1], ring[2]); writer.triangle(ring[0], ring[2], ring[3]); }
  };
  const wall = (p, q, inward, towards) => {
    solid.quad([skin(...p), skin(...q), skin(...q, inward), skin(...p, inward)], towards, [0.6, 0.6, 0.12, 0.12]);
  };

  const names = [];
  for (let i = 0; i < columns.length - 1; i++) {
    names.push(fineRows.slice(1).map((_, r) => regionOf((columns[i] + columns[i + 1]) / 2, fineRows[r][0])));
  }
  for (let i = 0; i < names.length; i++) for (let r = 0; r < names[i].length; r++) {
    const name = names[i][r];
    const deep = DEPTH[name];
    if (!deep) { solid.set(LOOKS[name]); cell(solid, i, r, 0); continue; }
    const middle = (columns[i] + columns[i + 1]) / 2;
    if (name === 'lamp' && !front) {
      const share = (Math.abs(middle) - lampIn) / (lampOut - lampIn);
      const upper = fineRows[r][0] > 7 || fineRows[r][1] > 0.4;
      solid.set({ color: share > 0.42 ? RED : upper ? AMBER : PALE, kind: KIND.lamp, shade: 1 });
      cell(solid, i, r, 0.005, fine ? 0.5 : 0);
    } else {
      const outer = name === 'lamp' && (Math.abs(middle) - lampIn) / (lampOut - lampIn) > 0.7;
      solid.set(outer ? { color: [0.42, 0.4, 0.36], kind: KIND.chrome, shade: 0.9 } : name === 'lamp' ? { color: [0.07, 0.072, 0.075], kind: KIND.smooth, shade: 0.6 } : { color: DARK, kind: KIND.rubber, shade: 0.16 });
      cell(solid, i, r, outer ? 0.03 : deep, outer && fine ? 0.7 : 0);
      if (name === 'lamp') { glass.set({ color: [0, 1, 0.8], kind: KIND.gloss, shade: 1 }); cell(glass, i, r, 0.001, 0, extra); }
    }
    solid.set({ color: name === 'lamp' ? PLASTIC : DARK, kind: KIND.smooth });
    const at = (a, b) => [columns[i + a], heightAt(lists[i + a], fineRows[r + b])];
    if (names[i - 1]?.[r] !== name) wall(at(0, 0), at(0, 1), deep, [1, 0, 0]);
    if (names[i + 1]?.[r] !== name) wall(at(1, 0), at(1, 1), deep, [-1, 0, 0]);
    if (names[i][r - 1] !== name) wall(at(0, 0), at(1, 0), deep, [0, 1, 0]);
    if (names[i][r + 1] !== name) wall(at(0, 1), at(1, 1), deep, [0, -1, 0]);
  }

  const strip = (from, to, y, tall, inward, deep) => {
    const parts = fine ? 10 : 3;
    for (let k = 0; k < parts; k++) {
      const [a, b] = [mix(from, to, k / parts), mix(from, to, (k + 1) / parts)];
      solid.quad([skin(a, y(a), inward), skin(b, y(b), inward), skin(b, y(b) + tall, inward), skin(a, y(a) + tall, inward)], [0, 0, end]);
      if (fine) solid.quad([skin(a, y(a) + tall, inward), skin(b, y(b) + tall, inward), skin(b, y(b) + tall, inward + deep), skin(a, y(a) + tall, inward + deep)], [0, 1, 0]);
    }
  };
  if (front) {
    solid.set(spec.dark ? { color: [0.03, 0.03, 0.032], kind: KIND.smooth, shade: 0.8 } : { color: [0.34, 0.35, 0.36], kind: KIND.chrome, shade: 0.8 });
    const bars = fine ? 4 : 2;
    for (let k = 0; k < bars; k++) strip(-mouth, mouth, (u) => mix(lampLow(u), lampTop(u), (k + 0.62) / (bars + 0.4)), 0.009, 0.012, 0.03);
    solid.set({ color: PLASTIC, kind: KIND.smooth, shade: 0.6 });
    for (let k = 0; k < 2; k++) strip(-0.42, 0.42, () => floor + 0.055 + k * 0.03, 0.008, 0.02, 0.04);
    for (const s of [-1, 1]) for (const [share, scale] of fine ? [[0.19, 1], [0.5, 0.86]] : [[0.35, 1.1]]) {
      const u = s * mix(lampIn, lampOut, share);
      const [a, b] = [lampLow(u), lampTop(u)];
      const r = (b - a) * 0.41 * scale;
      const c = skin(u, (a + b) / 2, 0.026 + share * 0.02);
      const bowl = (from, to, sides) => solid.sheet((v, t) => {
        const d = mix(from, to, t);
        return [c[0] + Math.cos(v * Math.PI * 2) * r * d, c[1] + Math.sin(v * Math.PI * 2) * r * d, c[2] - end * 0.045 * (1 - d * d)];
      }, sides, 4, { both: true });
      solid.set({ color: [0.78, 0.79, 0.8], kind: KIND.chrome, shade: 1 });
      bowl(1, 0.05, fine ? 20 : 8);
      if (!fine) continue;
      solid.set({ color: [0.16, 0.165, 0.17], kind: KIND.chrome, shade: 0.9 });
      solid.sheet((v, t) => [c[0] + Math.cos(v * Math.PI * 2) * r * (1 + 0.1 * t), c[1] + Math.sin(v * Math.PI * 2) * r * (1 + 0.1 * t), c[2] + end * 0.004 * Math.sin(t * 3.1)], 20, 2, { both: true });
      solid.set({ color: [0.9, 0.88, 0.8], kind: KIND.lamp, shade: 1 });
      solid.sheet((v, t) => [c[0] + Math.cos(v * Math.PI * 2) * 0.011 * Math.sin(t * Math.PI), c[1] + Math.sin(v * Math.PI * 2) * 0.011 * Math.sin(t * Math.PI), c[2] - end * (0.03 - 0.022 * t)], 8, 5, { both: true });
    }
  }
  const y = (plate[0] + plate[1]) / 2;
  const [edgeZ, x] = [skin(plateU, y)[2] - end * 0.001, 0.26];
  printed.set({ color: [1, 1, 1], kind: 0, shade: 1 });
  printed.quad([[-x, y - 0.055], [x, y - 0.055], [x, y + 0.055], [-x, y + 0.055]].map(([a, b]) => [a * -end, b, edgeZ]), [0, 0, end], null, corners);
  if (!front && fine) {
    solid.set({ color: [0.25, 0.25, 0.25], kind: KIND.chrome, shade: 0.6 });
    solid.tube([[0.42, floor + 0.01, half - 0.2], [0.42, floor + 0.01, half + 0.03]], 0.024, 10);
  }
}
