// Several hulls where one would fill a corner that is cut out, or a part would rest on air and push what stands in the hole.
import { sidesOf } from '../../src/city/facade.js';
import { materialOf } from '../../src/damage/walls.js';

export const DENSITY = { brick: 1800, concrete: 2300, timber: 600 };
const SHRINK = 0.008;
const WALL_THICK = { timber: 0.12, other: 0.22 };
// A board of siding lies up to this far before its wall.
const PROUD = 0.035;
const HOLLOW = 0.12;
const WASTE = 0.04;
// Long thin things of many separate bits, whose one hull would fill the storey they run past.
const SPREAD = new Set(['trim', 'fittings', 'cable', 'pipe', 'railing', 'awning', 'shopfront', 'sign']);
const LONGEST = 1.5;

export const thickOf = (b) => (b.family === 'timber' || b.family === 'kiosk' ? WALL_THICK.timber : WALL_THICK.other);

export function boundsOf(points) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (points[i + k] < low[k]) low[k] = points[i + k];
      if (points[i + k] > high[k]) high[k] = points[i + k];
    }
  }
  return { low, high };
}

export function shrunk(points, by = SHRINK) {
  const { low, high } = boundsOf(points);
  const out = new Float32Array(points.length);
  for (let k = 0; k < 3; k++) {
    const middle = (low[k] + high[k]) / 2, half = (high[k] - low[k]) / 2;
    const share = half > 0.02 ? Math.max(0.4, (half - by) / half) : 1;
    // A flat set of points has no hull.
    const least = half < 0.005 ? 0.005 : 0;
    for (let i = k; i < points.length; i += 3) out[i] = middle + (points[i] - middle) * share + (i % 6 < 3 ? least : -least);
  }
  return out;
}

export function hull2(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && turn(out.at(-2), out.at(-1), p) <= 1e-9) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return half(sorted).concat(half(sorted.reverse()));
}

const areaOf = (ring) => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(sum) / 2;
};

export function cutRing(ring, axis, at, side) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const a = (p[axis] - at) * side, b = (q[axis] - at) * side;
    if (a <= 0) out.push(p);
    if (a * b < 0) {
      const t = a / (a - b);
      out.push(p.map((v, k) => v + (q[k] - v) * t));
    }
  }
  return out;
}

function convexParts(polygons, depth = 0) {
  const points = polygons.flat();
  const ring = hull2(points);
  const area = polygons.reduce((sum, p) => sum + areaOf(p), 0);
  const hull = areaOf(ring);
  if (depth >= 3 || hull - area < Math.max(WASTE, HOLLOW * hull)) return [ring];
  let best = null;
  for (const axis of [0, 1]) {
    const marks = [...new Set(points.map((p) => Math.round(p[axis] * 100) / 100))].sort((a, b) => a - b);
    const step = Math.max(1, Math.floor(marks.length / 12));
    for (let m = step; m < marks.length - 1; m += step) {
      const halves = [1, -1].map((side) => polygons.map((p) => cutRing(p, axis, marks[m], side)).filter((p) => p.length > 2 && areaOf(p) > 1e-5));
      if (halves.some((h) => !h.length)) continue;
      const waste = halves.reduce((sum, h) => sum + areaOf(hull2(h.flat())), 0);
      if (!best || waste < best.waste) best = { waste, halves };
    }
  }
  if (!best || best.waste > hull - Math.max(WASTE / 2, 0.05 * hull)) return [ring];
  return best.halves.flatMap((h) => convexParts(h, depth + 1));
}

function wallHulls(part, tris, b) {
  const side = sidesOf(b)[part.on[0]];
  const [tx, tz] = side.t, [nx, nz] = side.n;
  const thick = thickOf(b);
  const [ax, ay, az] = part.at;
  const [fx, fz] = side.from;
  const front = [];
  for (let t = 0; t < tris.length; t += 9) {
    const ring = [];
    let out = false;
    for (let c = 0; c < 9; c += 3) {
      const x = ax + tris[t + c] - fx, y = ay + tris[t + c + 1] - side.y, z = az + tris[t + c + 2] - fz;
      const w = x * nx + z * nz;
      if (Math.abs(w) > PROUD) out = true;
      ring.push([x * tx + z * tz, y]);
    }
    if (!out && areaOf(ring) > 1e-6) front.push(ring);
  }
  if (!front.length) return null;
  const long = side.long;
  const place = (u, v, w) => [fx + tx * u + nx * w - ax, side.y + v - ay, fz + tz * u + nz * w - az];
  return convexParts(front).map((ring) => Float32Array.from(ring.flatMap(([u, v]) => [
    ...place(u, v, 0),
    // The inner face ends at the mitre, as in damage/walls.js, or the two walls of a corner would start inside each other.
    ...place(Math.min(long - thick, Math.max(thick, u)), v, -thick),
  ])));
}

function spreadHulls(tris) {
  const polygons = [];
  for (let t = 0; t < tris.length; t += 9) polygons.push([0, 3, 6].map((c) => [tris[t + c], tris[t + c + 1], tris[t + c + 2]]));
  const split = (list, depth) => {
    const { low, high } = boundsOf(list.flat(2));
    const wide = high.map((v, k) => v - low[k]);
    const axis = wide.indexOf(Math.max(...wide));
    if (depth >= 3 || wide[axis] <= LONGEST) return [Float32Array.from(list.flat(2))];
    const at = (low[axis] + high[axis]) / 2;
    return [1, -1].flatMap((side) => {
      const half = list.map((p) => cutRing(p, axis, at, side)).filter((p) => p.length > 2);
      return half.length ? split(half, depth + 1) : [];
    });
  };
  return split(polygons, 0);
}

// The height of the largest level surface is where a floor or a deck is walked on.
export function levelOf(part, tris) {
  const areas = new Map();
  for (let t = 0; t < tris.length; t += 9) {
    if (Math.abs(tris[t + 1] - tris[t + 4]) > 0.01 || Math.abs(tris[t + 1] - tris[t + 7]) > 0.01) continue;
    const area = Math.abs((tris[t + 3] - tris[t]) * (tris[t + 8] - tris[t + 2]) - (tris[t + 6] - tris[t]) * (tris[t + 5] - tris[t + 2])) / 2;
    const key = Math.round(tris[t + 1] * 20);
    areas.set(key, (areas.get(key) ?? 0) + area);
  }
  const best = [...areas].sort((a, b) => b[1] - a[1])[0];
  return best && best[1] > 0.3 ? best[0] / 20 : null;
}

// A floor or deck is drawn as one surface with the parapet and whatever stands on it, which one hull would fill up to the
// top of. So the slab is one hull and the rest another for each side of the house, held clear of the walls.
function floorHulls(part, tris, b) {
  const level = levelOf(part, tris);
  if (level === null) return [tris];
  const inset = thickOf(b) + 0.01;
  const [ax, , az] = part.at;
  const [x0, x1, z0, z1] = [b.x0 + inset - ax, b.x1 - inset - ax, b.z0 + inset - az, b.z1 - inset - az];
  const inward = (x, y, z) => [Math.min(x1, Math.max(x0, x)), y, Math.min(z1, Math.max(z0, z))];
  const groups = [[], [], [], [], []];
  const slab = [];
  for (let t = 0; t < tris.length; t += 9) {
    const ring = [0, 3, 6].map((c) => inward(tris[t + c], tris[t + c + 1], tris[t + c + 2]));
    if (ring.every((p) => Math.abs(p[1] - level) < 0.2)) {
      for (const [x, , z] of ring) slab.push(x, level + 0.02, z, x, level - 0.14, z);
      continue;
    }
    const [x, , z] = [0, 1, 2].map((k) => (ring[0][k] + ring[1][k] + ring[2][k]) / 3);
    const near = [x - x0, x1 - x, z - z0, z1 - z];
    const side = near.indexOf(Math.min(...near));
    groups[near[side] < 0.6 ? side : 4].push(...ring.flat());
  }
  return [slab, ...groups].filter((points) => points.length).map((points) => Float32Array.from(points));
}

function without(points) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < points.length; i += 3) {
    const key = `${Math.round(points[i] * 500)} ${Math.round(points[i + 1] * 500)} ${Math.round(points[i + 2] * 500)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(points[i], points[i + 1], points[i + 2]);
  }
  return Float32Array.from(out);
}

// The gable of a pitched roof is drawn as a surface of no thickness. As a body it slips into a wall unfelt and is then
// shot out of it, so it gets the thickness of the wall it ends, toward the inside of the house.
export function gableOf(part, tris, b) {
  if (part.kind !== 'lid') return null;
  const { low, high } = boundsOf(tris);
  const thin = [0, 2].find((k) => high[k] - low[k] < 0.01);
  if (thin === undefined) return null;
  const middle = thin === 0 ? (b.x0 + b.x1) / 2 : (b.z0 + b.z1) / 2;
  const deep = Math.sign(middle - part.at[thin] - low[thin]) * thickOf(b);
  const corners = [];
  for (let i = 0; i < tris.length; i += 3) {
    const p = [tris[i], tris[i + 1], tris[i + 2]];
    corners.push(...p, ...p.map((v, k) => (k === thin ? v + deep : v)));
  }
  let area = 0;
  const [u, v] = [2 - thin, 1];
  for (let t = 0; t < tris.length; t += 9) area += areaOf([0, 3, 6].map((c) => [tris[t + c + u], tris[t + c + v]]));
  return { points: without(Float32Array.from(corners)), mass: area * thickOf(b) * DENSITY[materialOf(b)] };
}

export function hullsOf(part, tris, b) {
  const made = (part.kind === 'shard' && part.on ? wallHulls(part, tris, b) : null)
    ?? (part.kind === 'lid' ? floorHulls(part, tris, b) : SPREAD.has(part.kind) ? spreadHulls(tris) : [tris]);
  return made.map(without).filter((points) => points.length >= 9);
}

export function volumeOfBounds(hulls) {
  return hulls.reduce((sum, points) => {
    const { low, high } = boundsOf(points);
    return sum + Math.max(0.01, high[0] - low[0]) * Math.max(0.01, high[1] - low[1]) * Math.max(0.01, high[2] - low[2]);
  }, 0);
}
