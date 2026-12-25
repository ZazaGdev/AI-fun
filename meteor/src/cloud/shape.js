// Thinner matter must not count: it is a veil that hides nothing.
const HELD = 0.15;
const HEAD_FROM = 0.6;
const MIDDLE = 0.55;

/** `dims` must be the probe's: its `slice` holds rgba for every fourth cell each way, not for every cell. */
export function headShape({ slice, cell, origin, ground }, dims = [32, 40, 32]) {
  const [nx, ny, nz] = dims;
  const at = (axis, i) => origin[axis] + (i * 4 + 1.5) * cell;
  const held = (i, j, k) => {
    const n = (i + nx * (j + ny * k)) * 4;
    return slice[n] + slice[n + 1];
  };
  const thick = [];
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) if (held(i, j, k) > HELD) thick.push([i, j, k]);
    }
  }
  if (!thick.length) return { top: 0, wide: 0, filled: 0 };
  const top = at(1, Math.max(...thick.map((c) => c[1]))) - ground;
  const head = thick.filter((c) => at(1, c[1]) - ground > top * HEAD_FROM);
  const low = [0, 1, 2].map((axis) => Math.min(...head.map((c) => c[axis])));
  const high = [0, 1, 2].map((axis) => Math.max(...head.map((c) => c[axis])));
  const wide = Math.max(high[0] - low[0] + 1, high[2] - low[2] + 1) * cell * 4;
  const middle = [0, 1, 2].map((axis) => head.reduce((sum, c) => sum + c[axis], 0) / head.length);
  const reach = (wide / (cell * 4) / 2) * MIDDLE;
  const tall = high[1] - low[1];
  const rows = [Math.ceil(low[1] + tall * 0.15), Math.floor(high[1] - tall * 0.25)];

  const seen = (axis) => {
    const taken = new Set(head.filter((c) => axis === 1 || (c[1] >= rows[0] && c[1] <= rows[1])).map((c) => c.filter((_, other) => other !== axis).join()));
    let all = 0;
    let full = 0;
    const [a, b] = [0, 1, 2].filter((other) => other !== axis);
    for (let u = 0; u < dims[a]; u++) {
      for (let v = 0; v < dims[b]; v++) {
        const inside = axis === 1
          ? Math.hypot(u - middle[a], v - middle[b]) <= reach
          : (a === 1 ? u >= rows[0] && u <= rows[1] && Math.abs(v - middle[b]) <= reach : v >= rows[0] && v <= rows[1] && Math.abs(u - middle[a]) <= reach);
        if (!inside) continue;
        all++;
        if (taken.has(`${u},${v}`)) full++;
      }
    }
    return all ? full / all : 0;
  };
  // The worst view counts, because a hoop is open only from above and a torn head only from a side.
  return { top, wide, filled: Math.min(seen(0), seen(1), seen(2)) };
}
