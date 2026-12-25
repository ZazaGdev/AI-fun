import { cityHeight } from '../ground/height.js';
import { spot } from './facade.js';

const TINY = 1e-3;

export function part(pieces, writer, kind, at, size, mass, building = -1, more = {}) {
  const id = pieces.add({ kind, at, size, mass, building, ...more });
  writer.set({ piece: id, middle: at, shade: 1, matrix: null });
  return id;
}

export const rectHole = (a, c, d, e) => ({ a, c, bottom: () => d, top: () => e, steps: 1 });
export function archHole(cu, r, sill, spring, { from = cu - r, to = cu + r } = {}) {
  return { a: from, c: to, bottom: () => sill, top: (u) => spring + Math.sqrt(Math.max(0, r * r - (u - cu) ** 2)), steps: 14, cu, r };
}
export function roundHole(cu, cv, r) {
  const half = (u) => Math.sqrt(Math.max(0, r * r - (u - cu) ** 2));
  return { a: cu - r, c: cu + r, bottom: (u) => cv - half(u), top: (u) => cv + half(u), steps: 20, cu, r };
}

// Spaced by angle, because even steps leave the steep ends of an arc with long straight edges.
export function across({ a, c, cu, r, steps }) {
  if (!r) return Array.from({ length: steps + 1 }, (_, i) => a + ((c - a) * i) / steps);
  const [t0, t1] = [Math.acos(Math.min(1, Math.max(-1, (cu - a) / r))), Math.acos(Math.min(1, Math.max(-1, (cu - c) / r)))];
  return Array.from({ length: steps + 1 }, (_, i) => (i === 0 ? a : i === steps ? c : cu - r * Math.cos(t0 + ((t1 - t0) * i) / steps)));
}

export function createMason(writer, face) {
  const at = (u, v, w = 0) => spot(face, u, v, w);
  const [nx, nz] = face.n;
  const [tx, tz] = face.t;
  const ground = (u, w = 0) => cityHeight(at(u, 0, w)[0]) - face.y;
  const out = (s) => [nx * s, 0, nz * s];
  const flat = (du, dv) => {
    const size = Math.hypot(du, dv) || 1;
    return [(tx * du) / size, dv / size, (tz * du) / size];
  };

  const quad = (points, normal, shades = null) => {
    // The writer reads the winding from the first three corners, so two that coincide would turn the face inward.
    const kept = points.filter((p, i) => p.some((v, k) => Math.abs(v - points[(i + points.length - 1) % points.length][k]) > 1e-6));
    if (kept.length > 2) writer.quad(kept.map((p) => at(...p)), normal, shades);
  };

  // A part of a wall with its own back and edges, so that it stays solid when it flies off. v0 null stands on the ground.
  function block(u0, u1, v0, v1, { hole = null, thick = 0.6, backShade = 0.3 } = {}) {
    const low = v0 === null ? (u, w) => ground(u, w) : () => v0;
    const high = typeof v1 === 'function' ? v1 : () => v1;
    const { shade } = writer.pen;
    const sheet = (w, facing) => {
      const normal = out(facing);
      const piece = (a, c, bottomA, bottomC, topA, topC) => {
        if (c - a < TINY || (topA - bottomA < TINY && topC - bottomC < TINY)) return;
        quad([[a, bottomA, w], [c, bottomC, w], [c, topC, w], [a, topA, w]], normal);
      };
      if (!hole) {
        piece(u0, u1, low(u0, w), low(u1, w), high(u0), high(u1));
        return;
      }
      piece(u0, hole.a, low(u0, w), low(hole.a, w), high(u0), high(hole.a));
      piece(hole.c, u1, low(hole.c, w), low(u1, w), high(hole.c), high(u1));
      const us = across(hole);
      for (let i = 0; i + 1 < us.length; i++) {
        const [a, c] = [us[i], us[i + 1]];
        piece(a, c, low(a, w), low(c, w), Math.max(low(a, w), hole.bottom(a)), Math.max(low(c, w), hole.bottom(c)));
        piece(a, c, hole.top(a), hole.top(c), high(a), high(c));
      }
    };
    sheet(0, 1);
    writer.set({ shade: backShade });
    sheet(-thick, -1);
    writer.set({ shade: shade * 0.75 });
    const rim = (p, q, normal) => quad([[...p, 0], [...p, -thick], [...q, -thick], [...q, 0]], normal);
    const open = (u, edge) => hole && u > hole.a + TINY && u < hole.c - TINY && edge(u);
    const spans = (edgeAt) => (hole && edgeAt ? [[u0, hole.a], [hole.c, u1]] : [[u0, u1]]).filter(([a, c]) => c - a > TINY);
    for (const [a, c] of spans(open((hole?.a + hole?.c) / 2, (u) => hole.top(u) >= high(u) - TINY))) rim([a, high(a)], [c, high(c)], flat(-(high(c) - high(a)), c - a));
    if (v0 !== null) for (const [a, c] of spans(open((hole?.a + hole?.c) / 2, (u) => hole.bottom(u) <= v0 + TINY))) rim([a, v0], [c, v0], [0, -1, 0]);
    for (const [u, sign] of [[u0, -1], [u1, 1]]) {
      const through = hole && (sign < 0 ? hole.a <= u0 + TINY : hole.c >= u1 - TINY);
      if (!through) rim([u, low(u, 0)], [u, high(u)], flat(sign, 0));
      else {
        if (hole.bottom(u) - low(u, 0) > TINY) rim([u, low(u, 0)], [u, hole.bottom(u)], flat(sign, 0));
        if (high(u) - hole.top(u) > TINY) rim([u, hole.top(u)], [u, high(u)], flat(sign, 0));
      }
    }
    if (hole) {
      writer.set({ shade: shade * 0.62 });
      const us = across(hole);
      for (let i = 0; i + 1 < us.length; i++) {
        const [a, c] = [us[i], us[i + 1]];
        const [ta, tc] = [hole.top(a), hole.top(c)];
        if (Math.min(ta - high(a), tc - high(c)) < -TINY) rim([a, ta], [c, tc], flat(tc - ta, -(c - a)));
        const [ba, bc] = [hole.bottom(a), hole.bottom(c)];
        if (v0 === null ? ba - low(a, 0) > TINY : Math.max(ba - v0, bc - v0) > TINY) rim([a, ba], [c, bc], flat(-(bc - ba), c - a));
      }
      for (const [u, sign, edge] of [[hole.a, 1, u0], [hole.c, -1, u1]]) {
        if (Math.abs(u - edge) > TINY && hole.top(u) - hole.bottom(u) > TINY) rim([u, hole.bottom(u)], [u, hole.top(u)], flat(sign, 0));
      }
    }
    writer.set({ shade });
  }

  const box = (u0, u1, v0, v1, w0, w1) => {
    const [p, q] = [at(u0, v0, w0), at(u1, v1, w1)];
    writer.box(p.map((v, i) => Math.min(v, q[i])), p.map((v, i) => Math.max(v, q[i])));
  };

  function band(inner, outer, w0, w1) {
    for (let i = 0; i + 1 < inner.length; i++) {
      const [a, b, c, d] = [inner[i], inner[i + 1], outer[i + 1], outer[i]];
      quad([[...a, w1], [...b, w1], [...c, w1], [...d, w1]], out(1));
      for (const [p, q, from] of [[d, c, a], [a, b, d]]) {
        const [du, dv] = [q[0] - p[0], q[1] - p[1]];
        const side = -dv * (p[0] - from[0]) + du * (p[1] - from[1]) >= 0 ? 1 : -1;
        if (Math.hypot(du, dv) > TINY) quad([[...p, w0], [...q, w0], [...q, w1], [...p, w1]], flat(-dv * side, du * side));
      }
    }
  }

  return { at, ground, quad, block, box, band, out, flat, writer, face };
}

export const ringOf = (cu, cv, r, from, to, steps) => Array.from({ length: steps + 1 }, (_, i) => {
  const t = from + ((to - from) * i) / steps;
  return [cu + Math.cos(t) * r, cv + Math.sin(t) * r];
});
