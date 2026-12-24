import { GRAVITY, STEP } from '../event/script.js';

const RHO = 1000;
const CORNERS = [];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) CORNERS.push([x, y, z]);
const clamp = (v, most) => Math.max(-most, Math.min(most, v));

// Below 1, because these boxes are hollow or have gaps, and only the closed share pushes water away.
export const FULL = {
  car: 0.62, rowboat: 0.62, fishingBoat: 0.5, bin: 0.75, planter: 0.3, bench: 0.12, sunbed: 0.05, parasol: 0.02, scooter: 0.07, 'road sign': 0.006, tree: 0.6, lamp: 0.02, pole: 0.3, furniture: 0.3,
  roof: 0.4, wall: 0.8, infill: 0.5, door: 0.95, shutter: 0.4, awning: 0.05, sign: 0.9, cooler: 0.25, railing: 0.02, tank: 0.9, plank: 1, beam: 1, sheet: 0.5, fence: 0.03, bush: 0.05, plant: 0.4, gable: 0.7, 'sea wall': 0.5,
};

/** In m/s: nothing goes faster, so no water pulls as if it did, or its pull on a body held at this speed never ends and tips it over. */
export const FASTEST = 13;

export const filled = (mass, [sx, , sz], sinks) => (sinks ? 0.75 : 1) * mass / (RHO * sx * sz * 0.92);

// Clamped at every stage, because water a few steps old would otherwise fling light bodies.
export function waterForce(body, water, out, time = 0) {
  const { at, turn: [a, b, c, d], speed, spin, size, mass, full, low = 0, side = low / 2, top = Infinity } = body;
  const m = [1 - 2 * (b * b + c * c), 2 * (a * b - c * d), 2 * (a * c + b * d), 2 * (a * b + c * d), 1 - 2 * (a * a + c * c), 2 * (b * c - a * d), 2 * (a * c - b * d), 2 * (b * c + a * d), 1 - 2 * (a * a + b * b)];
  const [sx, sy, sz] = [size[0], size[1] - low, size[2]];
  const high = (Math.abs(m[3]) * sx + Math.abs(m[4]) * sy + Math.abs(m[5]) * sz) / 2;
  const volume = (sx * sy * sz * full) / 8;
  // As it lies now and not in its own measures, because a wall piece afloat lies on its face: braked by its thin edge alone it
  // bounced on still water for ever.
  const shadow = (row) => Math.abs(m[row]) * sy * sz + Math.abs(m[row + 1]) * sx * sz + Math.abs(m[row + 2]) * sx * sy;
  const above = shadow(3);
  const beside = Math.max(shadow(0), shadow(6));
  out.fill(0);
  let wet = 0;
  let deepest = 0;
  for (const [i, j, k] of CORNERS) {
    const [lx, ly, lz] = [(i * sx) / 4, low / 2 + (j * sy) / 4, (k * sz) / 4];
    const [rx, ry, rz] = [m[0] * lx + m[1] * ly + m[2] * lz, m[3] * lx + m[4] * ly + m[5] * lz, m[6] * lx + m[7] * ly + m[8] * lz];
    const here = water(at[0] + rx, at[2] + rz);
    if (!here) continue;
    const pace = Math.hypot(here.u, here.w);
    const bob = Math.min(0.16, pace * 0.03) * Math.min(1, here.depth) * Math.sin(time * 2.1 + at[0] * 0.8 + rx * 1.7 + (at[2] + rz) * 1.1);
    const under = Math.min(1, Math.max(0, (Math.min(here.level, top) + bob - (at[1] + ry - high / 2)) / high));
    if (!under) continue;
    wet += under / 8;
    deepest = Math.max(deepest, here.depth);
    const lift = RHO * GRAVITY * volume * under;
    const [vx, vy, vz] = [speed[0] + spin[1] * rz - spin[2] * ry, speed[1] + spin[2] * rx - spin[0] * rz, speed[2] + spin[0] * ry - spin[1] * rx];
    const slowed = Math.min(1, (FASTEST - 0.5) / Math.max(pace, 1));
    const [dx, dy, dz] = [here.u * slowed - vx, -vy, here.w * slowed - vz];
    const face = (0.55 * beside * under) / 8;
    const grip = Math.min(RHO * 0.55 * face * Math.hypot(dx, dz) + mass * 0.02, (mass / 8) * 0.09 / STEP);
    const heave = Math.min(RHO * 0.6 * (above / 8) * (Math.abs(dy) + 0.5) * under, (mass / 8) * 0.14 / STEP);
    const fx = grip * dx - lift * clamp(here.sx ?? 0, 0.2);
    const fz = grip * dz - lift * clamp(here.sz ?? 0, 0.2);
    const fy = lift + heave * dy;
    out[0] += fx;
    out[1] += fy;
    out[2] += fz;
    const arm = ry + m[4] * (side - low / 2);
    out[3] += arm * fz - rz * fy;
    out[4] += rz * fx - rx * fz;
    out[5] += rx * fy - arm * fx;
  }
  const most = mass * GRAVITY * 4;
  const size3 = Math.hypot(out[0], out[1], out[2]);
  if (size3 > most) for (let i = 0; i < 6; i++) out[i] *= most / size3;
  const twist = mass * GRAVITY * Math.max(sx, sy, sz) * 0.5;
  for (let i = 3; i < 6; i++) out[i] = clamp(out[i], twist);
  out.wet = wet;
  out.depth = deepest;
  return out;
}
