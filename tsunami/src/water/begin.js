import { LEAD_IN, incoming, swellAt } from '../event/script.js';
import { GRID, groundHeight } from '../ground/height.js';
import { createLine } from './line.js';

export const SETTLE = 14;
const LINE_DX = 1;

export function groundWithBuildings(buildings, { nx, nz, dx, x0, z0 } = GRID) {
  const ground = new Float32Array(nx * nz);
  const solid = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) ground[j * nx + i] = groundHeight(x0 + (i + 0.5) * dx, z0 + (j + 0.5) * dx);
  for (const b of buildings) {
    const top = b.ground + b.height;
    for (let j = Math.max(0, Math.round((b.z0 - z0) / dx)); j < Math.min(nz, Math.round((b.z1 - z0) / dx)); j++) {
      for (let i = Math.round((b.x0 - x0) / dx); i < Math.round((b.x1 - x0) / dx); i++) {
        ground[j * nx + i] = top;
        solid[j * nx + i] = 255;
      }
    }
  }
  return { ground, solid };
}

export function startState(ground) {
  const { nx, nz, dx, x0, z0 } = GRID;
  const count = Math.round((-x0 + 50) / LINE_DX);
  const profile = Array.from({ length: count }, (_, i) => {
    let sum = 0;
    for (let k = 0; k < 40; k++) sum += groundHeight(x0 + (i + 0.5) * LINE_DX, z0 + (k + 0.5) * 15);
    return sum / 40;
  });
  const line = createLine({ ground: profile, dx: LINE_DX, rough: () => 0.025, sea: (t) => incoming(t - LEAD_IN) + swellAt(t - LEAD_IN, 0) });
  const steps = Math.round((LEAD_IN - SETTLE) * 25);
  for (let s = 0; s < steps; s++) line.step(1 / 25);
  let shore = count - 1;
  while (shore > 0 && line.h[shore] < 0.05) shore--;
  const state = new Float32Array(nx * nz * 4);
  for (let i = 0; i < nx; i++) {
    const at = ((i + 0.5) * dx) / LINE_DX - 0.5;
    const a = Math.min(shore, Math.max(0, Math.floor(at)));
    const b = Math.min(shore, a + 1);
    const t = Math.min(1, Math.max(0, at - a));
    const level = (line.h[a] + line.z[a]) * (1 - t) + (line.h[b] + line.z[b]) * t;
    const speed = (line.q[a] / Math.max(0.05, line.h[a])) * (1 - t) + (line.q[b] / Math.max(0.05, line.h[b])) * t;
    for (let j = 0; j < nz; j++) {
      const k = j * nx + i;
      const h = at < shore + 25 ? Math.max(0, level - ground[k]) : 0;
      state[k * 4] = h;
      state[k * 4 + 1] = h * speed;
      state[k * 4 + 3] = ground[k];
    }
  }
  return state;
}
