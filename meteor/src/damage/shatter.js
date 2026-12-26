// Shapes are kept as slabs between upright lines, [u0, u1, low0, low1, high0, high1], because a cut by a line u -> v stays exact in them.
export const BOARD = 0.17;
export const COURSE = 0.075;
export const BRICK_LONG = 0.25;
export const THIN = 0.15;

const EPS = 1e-6;
const lerp = (a, b, t) => a + (b - a) * t;

export const areaOf = (slabs) => slabs.reduce((sum, [a, c, l0, l1, h0, h1]) => sum + ((c - a) * (h0 - l0 + h1 - l1)) / 2, 0);

const heightOn = (p, q, x) => lerp(p[1], q[1], (x - p[0]) / (q[0] - p[0]));

export function slabsOfRing(ring) {
  const cuts = ring.map((p) => p[0]).sort((a, b) => a - b);
  const out = [];
  let x0 = cuts[0];
  for (let i = 1; i < cuts.length; i++) {
    const x1 = cuts[i];
    if (x1 - x0 < EPS) continue;
    const mid = (x0 + x1) / 2;
    let [low, high, lowP, lowQ, highP, highQ, found] = [Infinity, -Infinity, 0, 0, 0, 0, 0];
    for (let k = 0; k < ring.length; k++) {
      const p = ring[k];
      const q = ring[(k + 1) % ring.length];
      if ((p[0] - mid) * (q[0] - mid) >= 0) continue;
      const v = heightOn(p, q, mid);
      found++;
      if (v < low) [low, lowP, lowQ] = [v, heightOn(p, q, x0), heightOn(p, q, x1)];
      if (v > high) [high, highP, highQ] = [v, heightOn(p, q, x0), heightOn(p, q, x1)];
    }
    if (found > 1) out.push([x0, x1, lowP, lowQ, highP, highQ]);
    x0 = x1;
  }
  return out;
}

export const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

// Searched and not walked, because a long wall has hundreds of points and every shard asks several times.
function past(line, u) {
  let [low, high] = [0, line.length];
  while (low < high) {
    const mid = (low + high) >> 1;
    if (line[mid][0] > u) high = mid;
    else low = mid + 1;
  }
  return low;
}

export function lineAt(line, u, side = 0) {
  const i = past(line, side > 0 ? u + EPS : u - EPS);
  if (i === 0) return line[0][1];
  if (i === line.length) return line.at(-1)[1];
  // Not destructured, because this is asked millions of times while the page loads.
  const from = line[i - 1];
  const to = line[i];
  return lerp(from[1], to[1], (u - from[0]) / (to[0] - from[0]));
}

export function lowest(line, u0, u1) {
  let low = Math.min(lineAt(line, u0, 1), lineAt(line, u1, -1));
  for (let i = past(line, u0 + EPS); i < line.length && line[i][0] < u1 - EPS; i++) low = Math.min(low, line[i][1]);
  return low;
}

// Nowhere above the line and with far fewer corners. A shard cut by it reaches a little into the wall that stays, where
// both are the same plane in the same paint, so nothing of it is seen before they part.
export function under(line, long, span = 0.5) {
  const count = Math.max(1, Math.ceil(long / span));
  const at = (i) => (long * Math.min(count, Math.max(0, i))) / count;
  return Array.from({ length: count + 1 }, (_, i) => [at(i), lowest(line, at(i - 1), at(i + 1))]);
}

export function capLine(line, a, c, top) {
  const before = line.filter(([u]) => u < a - EPS);
  const after = line.filter(([u]) => u > c + EPS);
  const inside = line.filter(([u]) => u > a + EPS && u < c - EPS);
  const [left, right] = [lineAt(line, a, -1), lineAt(line, c, 1)];
  const between = [[a, lineAt(line, a, 1)], ...inside, [c, lineAt(line, c, -1)]];
  const capped = [between[0]];
  for (let i = 0; i + 1 < between.length; i++) {
    const [[p, s], [q, t]] = [between[i], between[i + 1]];
    if (q - p > EPS && (s - top) * (t - top) < 0) capped.push([lerp(p, q, (top - s) / (t - s)), top]);
    capped.push(between[i + 1]);
  }
  return [...before, [a, left], ...capped.map(([u, v]) => [u, Math.min(v, top)]), [c, right], ...after];
}

function crossed(out, p, q, low, high, cut, above) {
  const stops = [0, 1];
  for (const edge of [low, high]) {
    const [s, t] = [cut[0] - edge[0], cut[1] - edge[1]];
    if (s * t < -EPS * EPS) stops.push(s / (s - t));
  }
  stops.sort((a, b) => a - b);
  for (let k = 0; k + 1 < stops.length; k++) {
    const [r, t] = [stops[k], stops[k + 1]];
    if (t - r < 1e-6) continue;
    const mid = (r + t) / 2;
    const onLine = above ? lerp(cut[0], cut[1], mid) > lerp(low[0], low[1], mid) : lerp(cut[0], cut[1], mid) < lerp(high[0], high[1], mid);
    const bottom = !above || !onLine ? low : cut;
    const top = above || !onLine ? high : cut;
    if (lerp(top[0], top[1], mid) - lerp(bottom[0], bottom[1], mid) < 1e-5) continue;
    const [b0, b1] = [lerp(bottom[0], bottom[1], r), lerp(bottom[0], bottom[1], t)];
    out.push([lerp(p, q, r), lerp(p, q, t), b0, b1, Math.max(b0, lerp(top[0], top[1], r)), Math.max(b1, lerp(top[0], top[1], t))]);
  }
}

export function clipSlabs(slabs, line, above) {
  const out = [];
  for (const [x0, x1, l0, l1, h0, h1] of slabs) {
    let i = past(line, x0 + EPS);
    for (let p = x0; p < x1; i++) {
      const q = i < line.length && line[i][0] < x1 - EPS ? line[i][0] : x1;
      if (q - p >= EPS) {
        const s = (p - x0) / (x1 - x0);
        const t = (q - x0) / (x1 - x0);
        const lowP = lerp(l0, l1, s);
        const lowQ = lerp(l0, l1, t);
        const highP = lerp(h0, h1, s);
        const highQ = lerp(h0, h1, t);
        const cutP = lineAt(line, p, 1);
        const cutQ = lineAt(line, q, -1);
        // Most of a wall lies wholly on one side of the line, and building the crossing for it slowed loading.
        const under = cutP <= lowP && cutQ <= lowQ;
        const over = cutP >= highP && cutQ >= highQ;
        if (!under && !over) crossed(out, p, q, [lowP, lowQ], [highP, highQ], [cutP, cutQ], above);
        else if ((above ? under && !over : over && !under) && (highP - lowP + highQ - lowQ) / 2 >= 1e-5) out.push([p, q, lowP, lowQ, Math.max(lowP, highP), Math.max(lowQ, highQ)]);
      }
      p = q;
    }
  }
  return out;
}

export function band(slabs, low, high) {
  const out = [];
  for (const slab of slabs) {
    const [a, c, l0, l1, h0, h1] = slab;
    if (Math.max(h0, h1) <= low + 1e-5 || Math.min(l0, l1) >= high - 1e-5) continue;
    if (Math.min(l0, l1) >= low && Math.max(h0, h1) <= high) out.push(slab);
    else if (Math.max(l0, l1) <= low && Math.min(h0, h1) >= high) out.push([a, c, low, low, high, high]);
    else out.push(...clipSlabs(clipSlabs([slab], [[-99, low], [99, low]], true), [[-99, high], [99, high]], false));
  }
  return out;
}

export function runsOf(slabs) {
  if (slabs.length < 2) return slabs.length ? [slabs] : [];
  const out = [];
  for (const slab of [...slabs].sort((a, b) => a[0] - b[0])) {
    const run = out.at(-1);
    const last = run?.at(-1);
    if (last && Math.abs(last[1] - slab[0]) < 1e-4 && Math.min(last[5], slab[4]) - Math.max(last[3], slab[2]) > 1e-4) run.push(slab);
    else out.push([slab]);
  }
  return out;
}

export function contour(run) {
  // Most parts are one slab, which needs no tidying but the ends that close to a point.
  if (run.length === 1) {
    const [a, c, l0, l1, h0, h1] = run[0];
    if (c - a >= 2e-4) {
      const out = [[a, l0], [c, l1]];
      if (h1 - l1 >= 2e-4) out.push([c, h1]);
      if (h0 - l0 >= 2e-4) out.push([a, h0]);
      return out;
    }
  }
  const points = [];
  for (const [a, c, l0, l1] of run) points.push([a, l0], [c, l1]);
  for (let i = run.length - 1; i >= 0; i--) {
    const [a, c, , , h0, h1] = run[i];
    points.push([c, h1], [a, h0]);
  }
  const out = [];
  for (let i = 0; i < points.length; i++) if (!near(points[i], points[(i + points.length - 1) % points.length])) out.push(points[i]);
  for (let i = out.length - 1; i >= 0 && out.length > 3; i--) {
    const p = out[(i + out.length - 1) % out.length];
    const q = out[i % out.length];
    const r = out[(i + 1) % out.length];
    const cross = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
    const onward = (q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]);
    if (near(p, q) || (Math.abs(cross) < 1e-6 && onward > 0)) out.splice(i, 1);
  }
  return out;
}

const near = (p, q) => Math.abs(p[0] - q[0]) < 2e-4 && Math.abs(p[1] - q[1]) < 2e-4;

export function convex(ring) {
  const count = ring.length;
  let way = 0;
  for (let i = 0; i < count; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % count];
    const r = ring[(i + 2) % count];
    const turn = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
    if (Math.abs(turn) < 1e-9) continue;
    if (way && turn > 0 !== way > 0) return false;
    way = turn;
  }
  return true;
}

export function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && turn(out.at(-2), out.at(-1), p) <= 1e-12) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

export function thickness(points) {
  const shell = convex(points) ? points : hull(points);
  if (shell.length < 3) return 0;
  let least = Infinity;
  for (let i = 0; i < shell.length; i++) {
    const p = shell[i];
    const q = shell[(i + 1) % shell.length];
    const du = q[0] - p[0];
    const dv = q[1] - p[1];
    const size = Math.sqrt(du * du + dv * dv);
    if (size < 1e-9) continue;
    let most = 0;
    for (const r of shell) most = Math.max(most, Math.abs(du * (r[1] - p[1]) - dv * (r[0] - p[0])) / size);
    least = Math.min(least, most);
  }
  return least;
}

function longest(ring) {
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of ring) {
    left = Math.min(left, p[0]);
    right = Math.max(right, p[0]);
    bottom = Math.min(bottom, p[1]);
    top = Math.max(top, p[1]);
  }
  return right - left > top - bottom ? [right - left, 1, 0] : [top - bottom, 0, 1];
}

export function half(ring, [nx, ny], offset, sign) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
    const [s, t] = [(p[0] * nx + p[1] * ny - offset) * sign, (q[0] * nx + q[1] * ny - offset) * sign];
    if (s <= 0) out.push(p);
    if (s * t < 0) out.push([lerp(p[0], q[0], s / (s - t)), lerp(p[1], q[1], s / (s - t))]);
  }
  return out;
}

const ringArea = (ring) => Math.abs(ring.reduce((sum, p, i) => {
  const q = ring[(i + 1) % ring.length];
  return sum + p[0] * q[1] - q[0] * p[1];
}, 0)) / 2;

export function cutPlate(ring, random, { most = 2, least = 0.4 } = {}) {
  const out = [];
  const cut = (one) => {
    const [long, dx, dy] = longest(one);
    if (long <= most) {
      out.push(one);
      return;
    }
    const lean = Math.atan2(dy, dx);
    for (let tries = 0; tries < 10; tries++) {
      const angle = lean + (tries < 8 ? (random() - 0.5) * 0.9 : 0);
      const way = [Math.cos(angle), Math.sin(angle)];
      const reach = one.map((p) => p[0] * way[0] + p[1] * way[1]);
      const offset = lerp(Math.min(...reach), Math.max(...reach), tries < 8 ? 0.42 + random() * 0.16 : 0.5);
      const parts = [half(one, way, offset, 1), half(one, way, offset, -1)];
      if (parts.every((part) => part.length > 2 && ringArea(part) > 0.08 && thickness(part) >= THIN && longest(part)[0] >= least)) {
        parts.forEach(cut);
        return;
      }
    }
    out.push(one);
  };
  cut(ring);
  return out;
}

// Boards break across and not along, so their shards are a few boards high and end in slanting splinters.
export function cutBoards([u0, u1, v0, v1], random, { most = 2, run: least = 0.9, tall = 4 } = {}) {
  const rows = [v0];
  let k = Math.floor(v0 / BOARD + 1e-6) + 2 + Math.floor(random() * 3);
  for (; k * BOARD < v1 - 1e-6; k += tall + Math.floor(random() * 3)) if (k * BOARD - rows.at(-1) >= THIN) rows.push(k * BOARD);
  if (rows.length > 1 && v1 - rows.at(-1) < THIN) rows.pop();
  rows.push(v1);
  const out = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    let ends = [u0, u0];
    while (ends[0] < u1 - 1e-6) {
      const next = Math.max(...ends) + least + (most - least - 0.3) * random();
      const last = u1 - next < least;
      const jag = (random() - 0.5) * 0.3;
      const cut = last ? [u1, u1] : [next - jag, next + jag];
      out.push([[ends[0], rows[i]], [cut[0], rows[i]], [cut[1], rows[i + 1]], [ends[1], rows[i + 1]]]);
      ends = cut;
    }
  }
  return out;
}

export function breakLine(material, standsAt, long, high, random) {
  const clean = (v) => (v > high - 0.06 ? 99 : Math.max(0.12, v));
  const line = [];
  if (material === 'brick') {
    const count = Math.max(1, Math.round(long / BRICK_LONG));
    for (let k = 0; k < count; k++) {
      const [a, c] = [(long * k) / count, (long * (k + 1)) / count];
      const v = clean(Math.round(standsAt(k === 0 ? 0 : k === count - 1 ? long : (a + c) / 2) / COURSE) * COURSE);
      line.push([a, v], [c, v]);
    }
    return line;
  }
  const boards = material === 'timber';
  for (let u = 0; ;) {
    const end = u === 0 || u >= long;
    const h = standsAt(u);
    const jag = end ? 0 : (random() - 0.5) * (boards ? 0.34 : 0.36);
    const v = boards ? Math.round(h / BOARD) * BOARD : h;
    line.push([u, h > high - 0.06 ? 99 : clean(Math.min(high - 0.07, v + jag))]);
    if (u >= long) return line;
    u = Math.min(long, u + (boards ? 0.13 + random() * 0.17 : 0.22 + random() * 0.25));
    if (long - u < 0.1) u = long;
  }
}
