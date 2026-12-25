import { clamp, mix, noise2, smooth } from './noise.js';
import { END_U, uAt } from './path.js';

export const GRAVITY = 9.81;
export const WATER = -0.338;
export const BED = -0.448;
export const POOL = -2.75;
export const APEX_U = END_U + 1.38;
export const LIP_DROP = 0.035;
export const FOOT = POOL - 0.12;
export const UPSTREAM = 3.6;

// Where the water leaves the lip in a glassy tongue: place along the lip, depth of the cut.
export const NOTCHES = [[-2.9, 0.24], [-1.35, 0.12], [1.55, 0.17], [2.95, 0.18]];
export const notchAt = (a) => NOTCHES.reduce((most, [at, deep]) => Math.max(most, Math.exp(-(((a - at) / 0.2) ** 2)) * (deep / 0.24)), 0);
// Held open by hand, because chance gaps would break the wide curtain that the ledge must see on each side.
const CURTAINS = [[-7.55, 1.45], [7.35, 1.4]];
const curtainAt = (a) => CURTAINS.reduce((most, [at, half]) => Math.max(most, smooth(half + 0.35, half - 0.35, Math.abs(a - at))), 0);

// The arms bulge and come back in, because water on a straight arm is seen edge-on from the ledge.
const CONTROL = [[-10, 8.2], [-8.4, 8.5], [-6.2, 8.8], [-4.2, 8.3], [-3.5, 6.9], [-4.15, 5.4], [-4.8, 3.9], [-4.5, 2.4], [-3.35, 1.25], [-1.6, 0.42], [0, 0], [1.65, 0.36], [3.45, 1.15], [4.65, 2.3], [4.95, 3.8], [4.35, 5.35], [3.65, 6.9], [4.3, 8.25], [6.2, 8.75], [8.4, 8.45], [10, 8.1]];

const spline = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);

function sampled() {
  const points = [];
  for (let i = 1; i < CONTROL.length - 2; i++) {
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      points.push([0, 1].map((c) => spline(CONTROL[i - 1][c], CONTROL[i][c], CONTROL[i + 1][c], CONTROL[i + 2][c], t)));
    }
  }
  points.push(CONTROL[CONTROL.length - 2]);
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  let apex = 0;
  points.forEach((p, i) => { if (Math.hypot(...p) < Math.hypot(...points[apex])) apex = i; });
  const a = along.map((v) => v - along[apex]);
  const normal = (i) => {
    const [from, to] = [points[Math.max(0, i - 3)], points[Math.min(points.length - 1, i + 3)]];
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    return [-(to[1] - from[1]) / long, (to[0] - from[0]) / long];
  };
  const normals = points.map((_, i) => normal(i));
  // Broken up after the normals are taken, because a normal of a jagged line would cross its neighbours.
  const jagged = points.map((p, i) => {
    const push = (noise2(a[i] * 1.25, 0.5, 41) * 0.2 + noise2(a[i] * 3.7, 2.5, 42) * 0.085) * smooth(0.3, 1.2, Math.abs(a[i]));
    const notches = NOTCHES.reduce((sum, [at, deep]) => sum - deep * Math.exp(-(((a[i] - at) / 0.22) ** 2)), 0);
    return [p[0] + normals[i][0] * (push + notches), p[1] + normals[i][1] * (push + notches)];
  });
  return jagged.map((p, i) => ({ a: a[i], x: p[0], u: APEX_U + p[1], nx: normals[i][0], nu: normals[i][1] }));
}

export const LIP = sampled();
export const A_FROM = LIP[0].a;
export const A_TO = LIP[LIP.length - 1].a;

export function lipAt(a) {
  let lo = 0;
  let hi = LIP.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (LIP[mid].a < a) lo = mid;
    else hi = mid;
  }
  const [p, q] = [LIP[lo], LIP[hi]];
  const t = clamp((a - p.a) / (q.a - p.a), 0, 1);
  const nx = mix(p.nx, q.nx, t);
  const nu = mix(p.nu, q.nu, t);
  const long = Math.hypot(nx, nu);
  return { x: mix(p.x, q.x, t), u: mix(p.u, q.u, t), nx: nx / long, nu: nu / long };
}

export function lipNear(x, u) {
  let best = Infinity;
  let a = 0;
  let side = 1;
  // Every eighth first, because the ground asks this a hundred thousand times while it loads.
  let near = 0;
  for (let i = 0, far = Infinity; i < LIP.length; i += 8) {
    const d = (x - LIP[i].x) ** 2 + (u - LIP[i].u) ** 2;
    if (d < far) [near, far] = [i, d];
  }
  for (let i = Math.max(1, near - 9); i < Math.min(LIP.length, near + 10); i++) {
    const p = LIP[i - 1];
    const q = LIP[i];
    const dx = q.x - p.x;
    const du = q.u - p.u;
    const t = clamp(((x - p.x) * dx + (u - p.u) * du) / (dx * dx + du * du), 0, 1);
    const ex = x - p.x - dx * t;
    const eu = u - p.u - du * t;
    const far = ex * ex + eu * eu;
    if (far < best) {
      best = far;
      a = p.a + (q.a - p.a) * t;
      side = dx * eu - du * ex >= 0 ? 1 : -1;
    }
  }
  return { d: Math.sqrt(best) * side, a };
}

export const GAPS = [[-11.4, 0.55, 0.5], [-9.35, 0.25, 0.24], [-5.85, 0.22, 0.22], [-3.9, 0.2, 0.2], [3.95, 0.2, 0.2], [5.75, 0.22, 0.22], [9.1, 0.25, 0.24], [11.3, 0.55, 0.5]];

export function fluxAt(a) {
  let open = 1;
  for (const [at, half] of GAPS) open *= smooth(half - 0.12, half + 0.2, Math.abs(a - at) + noise2(a * 4, 3, 43) * 0.08);
  const main = curtainAt(a);
  const uneven = mix(0.84 + 0.28 * noise2(a * 1.9, 7.5, 44), 1.14 + 0.12 * noise2(a * 2.3, 2.5, 48), main)
    + 0.14 * noise2(a * 6.3, 1.5, 45) * smooth(0.7, 1.8, Math.abs(a));
  return clamp(open * uneven, 0, 1.2) * smooth(-11.6, -10.6, a) * smooth(11.6, 10.6, a);
}

export const throwAt = (a) => 0.92 + 0.2 * noise2(a * 1.4, 4.5, 46) + 0.08 * noise2(a * 5, 8.5, 47) + 0.18 * curtainAt(a) + 0.35 * notchAt(a);

const upstreamSpeed = (n, v0) => mix(0.5, v0, smooth(-2.6, 0, n) ** 2);

export function flowLine(a, fallSteps = 56) {
  const lip = lipAt(a);
  const v0 = throwAt(a);
  const ns = [];
  for (let n = -UPSTREAM; n < -1.5; n += 0.16) ns.push(n);
  for (let n = -1.5; n < -0.14; n += 0.028) ns.push(n);
  for (let n = -0.14; n < -0.001; n += 0.02) ns.push(n);
  ns.push(0);
  const rows = [];
  let tau = 0;
  let before = ns[0];
  const top = WATER - LIP_DROP;
  // Shorter at the far ends, because there the lip turns so tightly that longer rows would fold over each other.
  const reach = mix(1, 0.25, smooth(9.6, 11.2, Math.abs(a)));
  for (const whole of ns) {
    const n = whole * reach;
    const speed = upstreamSpeed(n, v0);
    tau += (n - before) / upstreamSpeed((n + before) / 2, v0);
    before = n;
    rows.push({ n, x: lip.x + lip.nx * n, u: lip.u + lip.nu * n, y: WATER - LIP_DROP * smooth(-0.7, 0, n) ** 2, tau, speed, fall: 0 });
  }
  const whole = Math.sqrt((2 * (top - FOOT)) / GRAVITY);
  for (let i = 1; i <= fallSteps; i++) {
    const t = whole * (i / fallSteps) ** 1.25;
    const n = v0 * t;
    const drop = (GRAVITY * t * t) / 2;
    rows.push({ n, x: lip.x + lip.nx * n, u: lip.u + lip.nu * n, y: top - drop, tau: tau + t, speed: Math.hypot(v0, GRAVITY * t), fall: drop / (top - FOOT) });
  }
  return rows;
}

export function strikeAt(a) {
  const lip = lipAt(a);
  const far = throwAt(a) * Math.sqrt((2 * (WATER - LIP_DROP - POOL)) / GRAVITY);
  return { x: lip.x + lip.nx * far, u: lip.u + lip.nu * far, nx: lip.nx, nu: lip.nu };
}

const FROM_U = uAt(16.9);
const TO_U = uAt(17.9);

export const zoneAt = (u) => smooth(FROM_U, TO_U, u) * (1 - smooth(APEX_U + 9.8, APEX_U + 13, u));
