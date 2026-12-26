import { CLAW, TOES, clawRoot, padDistance, pawDistance } from './paw-shape.js';
import { surfaceNets } from './surface-nets.js';
import { toeEnd, weightsAt } from './skeleton.js';

export const CELL = 0.0046;
export const BOUNDS = { lo: [-0.14, -0.014, -0.2], hi: [0.14, 0.45, 0.7] };

let built = null;

export function buildPaw(cell = CELL) {
  if (built?.cell === cell) return built;
  const mesh = surfaceNets(pawDistance, BOUNDS.lo, BOUNDS.hi, cell);
  const count = mesh.positions.length / 3;
  const bones = new Float32Array(count * 4);
  const weights = new Float32Array(count * 4);
  const pad = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const p = [mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]];
    const w = weightsAt(p);
    bones.set(w.bones, i * 4);
    weights.set(w.weights, i * 4);
    const leather = 1 - Math.min(1, Math.max(0, (padDistance(p) - 0.0006) / 0.003));
    pad[i] = leather * Math.min(1, Math.max(0, (0.03 - p[1]) / 0.006));
  }
  built = { ...mesh, bones, weights, pad, cell };
  return built;
}

export function mirrored(mesh) {
  const positions = mesh.positions.slice();
  const normals = mesh.normals.slice();
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] *= -1;
    normals[i] *= -1;
  }
  const indices = mesh.indices.slice();
  for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  return { ...mesh, positions, normals, indices };
}

const RINGS = 40;
const SIDES = 18;

const angleAt = (s) => CLAW.lift - CLAW.turn * (s / CLAW.length) ** CLAW.late;
const STEPS = 24;

export function clawCurve(toe, s) {
  const root = clawRoot(toe);
  let y = root[1];
  let z = root[2];
  for (let i = 0; i < STEPS; i++) {
    const here = angleAt((s * (i + 0.5)) / STEPS);
    y += (Math.sin(here) * s) / STEPS;
    z -= (Math.cos(here) * s) / STEPS;
  }
  const angle = angleAt(s);
  return {
    at: [root[0], y, z],
    forward: [0, Math.sin(angle), -Math.cos(angle)],
    up: [0, Math.cos(angle), Math.sin(angle)],
  };
}

export function buildClaws(side) {
  const positions = [];
  const uvs = [];
  const bones = [];
  const indices = [];
  TOES.forEach((toe, i) => {
    const first = positions.length / 3;
    for (let r = 0; r <= RINGS; r++) {
      const t = r / RINGS;
      const { at, up } = clawCurve(toe, CLAW.length * t);
      const thin = 1 - t ** 1.7;
      const end = t > 0.965 ? Math.sqrt(Math.max(0, 1 - ((t - 0.965) / 0.035) ** 2)) : 1;
      const high = (CLAW.blunt + (CLAW.high - CLAW.blunt) * thin) * end * toe.size;
      const wide = (CLAW.blunt * 0.8 + (CLAW.wide - CLAW.blunt * 0.8) * thin ** 1.2) * end * toe.size;
      for (let a = 0; a <= SIDES; a++) {
        const angle = (a / SIDES) * Math.PI * 2;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const w = wide * c * (s < 0 ? 1 + 0.3 * s : 1);
        positions.push(side * (at[0] + w), at[1] + up[1] * high * s, at[2] + up[2] * high * s);
        uvs.push(t, a / SIDES);
        bones.push(toeEnd(i));
      }
    }
    for (let r = 0; r < RINGS; r++) {
      for (let a = 0; a < SIDES; a++) {
        const p = first + r * (SIDES + 1) + a;
        const q = p + SIDES + 1;
        if (side > 0) indices.push(p, q, p + 1, p + 1, q, q + 1);
        else indices.push(p, p + 1, q, p + 1, q + 1, q);
      }
    }
  });
  const count = positions.length / 3;
  const boneData = new Float32Array(count * 4);
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    boneData[i * 4] = bones[i];
    weights[i * 4] = 1;
  }
  return { positions: new Float32Array(positions), uvs: new Float32Array(uvs), bones: boneData, weights, indices: new Uint32Array(indices) };
}
