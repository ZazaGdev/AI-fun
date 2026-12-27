// Parts overlap at home where floors go into walls and roofs over them, and would push each other apart in a burst. A
// shallow overlap is cut off both; a deep one is left, and the two ignore each other until they have come apart.
import { boundsOf } from './hulls.mjs';
import { STILL, deepest, nearPairs, shapeOf, xyz } from './overlap.mjs';

const SHALLOW = 0.08;
const LEAST = 0.003;

function clipped(points, at, normal, limit) {
  const inside = [], outside = [], out = [];
  for (let i = 0; i < points.length; i += 3) {
    const far = (points[i] + at[0]) * normal[0] + (points[i + 1] + at[1]) * normal[1] + (points[i + 2] + at[2]) * normal[2] - limit;
    (far <= 0 ? inside : outside).push([points[i], points[i + 1], points[i + 2], far]);
  }
  for (const p of inside) out.push(p[0], p[1], p[2]);
  for (const p of inside) {
    for (const q of outside) {
      const t = p[3] / (p[3] - q[3]);
      out.push(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t);
    }
  }
  const seen = new Set();
  const kept = [];
  for (let i = 0; i < out.length; i += 3) {
    const key = `${Math.round(out[i] * 300)} ${Math.round(out[i + 1] * 300)} ${Math.round(out[i + 2] * 300)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(out[i], out[i + 1], out[i + 2]);
  }
  return Float32Array.from(kept);
}

function reach(points, at, normal) {
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    const v = (points[i] + at[0]) * normal[0] + (points[i + 1] + at[1]) * normal[1] + (points[i + 2] + at[2]) * normal[2];
    if (v < low) low = v;
    if (v > high) high = v;
  }
  return [low, high];
}

function cut(item, n, normal, by) {
  const points = item.body.hulls[n];
  const [low, high] = reach(points, item.body.at, normal);
  if (high - low < 2.5 * by) return false;
  const made = clipped(points, item.body.at, normal, high - by);
  const shape = made.length >= 12 ? shapeOf(made) : null;
  if (!shape) return false;
  item.body.hulls[n] = made;
  item.shapes[n] = shape;
  return true;
}

export function trimHome(bodies, standing, ground) {
  for (const body of bodies) buried(body, ground);
  const items = bodies.map((body) => {
    body.hulls = body.hulls.filter((points) => shapeOf(points));
    return { body, shapes: body.hulls.map(shapeOf), pos: xyz(body.at), rot: STILL, low: body.low, high: body.high };
  });
  standing.forEach((points) => {
    const { low, high } = boundsOf(points);
    items.push({ body: null, shapes: [shapeOf(points)], pos: { x: 0, y: 0, z: 0 }, rot: STILL, low, high });
  });
  const pairs = [];
  nearPairs(items, (i, j) => {
    // A thing and the wall part it rides on are one while it rides.
    if (i < bodies.length || j < bodies.length) pairs.push(i < j ? [i, j] : [j, i]);
  });
  const left = [];
  for (const [i, j] of pairs) {
    const a = items[i], b = items[j];
    if (a.body.host || b.body?.host) continue;
    for (let turn = 0; turn < 3; turn++) {
      const hit = deepest(a, b);
      if (!hit || hit.depth <= LEAST) break;
      const n = [hit.normal.x, hit.normal.y, hit.normal.z];
      const share = b.body ? hit.depth / 2 + 0.001 : hit.depth + 0.002;
      const first = hit.depth <= SHALLOW && cut(a, hit.m, n, share);
      const second = hit.depth <= SHALLOW && b.body ? cut(b, hit.n, n.map((v) => -v), share) : false;
      if (!first && !second) break;
    }
    const hit = deepest(a, b);
    if (hit && hit.depth > LEAST) left.push([i, b.body ? j : -1 - (j - bodies.length)]);
  }
  return left;
}

// What reaches into the ground at home is cut off at it; what lies all under it never moves.
export function buried(body, ground) {
  const floor = (x, z) => ground(x, z) - 0.005;
  let above = false;
  const hulls = body.hulls.map((points) => {
    const out = Float32Array.from(points);
    let kept = false;
    for (let i = 0; i < out.length; i += 3) {
      const least = floor(out[i] + body.at[0], out[i + 2] + body.at[2]) - body.at[1];
      if (out[i + 1] >= least + 0.03) kept = true;
      out[i + 1] = Math.max(out[i + 1], least);
    }
    above ||= kept;
    return kept ? out : null;
  }).filter(Boolean);
  body.hulls = hulls;
  body.sunk = !above;
}
