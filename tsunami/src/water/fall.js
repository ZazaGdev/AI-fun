import { Fn, If, float, globalId, int, uniform, vec3, vec4 } from 'three/tsl';
import { STEP } from '../event/script.js';
import { GRID, RUBBLE } from '../ground/height.js';

export const FALL_SECONDS = 1;
const WORK = 8;

const cellsOf = (b, { dx, x0, z0 } = GRID) => [Math.round((b.x0 - x0) / dx), Math.round((b.x1 - x0) / dx), Math.round((b.z0 - z0) / dx), Math.round((b.z1 - z0) / dx)];

export function createFalls(renderer, { solver, buildings, ground, solid, solidAt }) {
  const { nx, nz, state } = solver;
  const [firstGround, firstSolid] = [ground.slice(), solid.slice()];
  const [i0, i1, j0, j1, height] = [0, 0, 0, 0, 0].map((v) => uniform(v, 'float'));
  const most = Math.max(...buildings.flatMap((b) => { const [a, c, d, e] = cellsOf(b); return [c - a, e - d]; }));
  const groups = Math.ceil(most / WORK);
  const lower = Fn(() => {
    const i = int(globalId.x).add(int(i0));
    const j = int(globalId.y).add(int(j0));
    If(i.lessThan(int(i1)).and(j.lessThan(int(j1))), () => {
      const cell = state.element(j.mul(nx).add(i));
      const old = cell.toVar();
      // The depth stays, because changing it with the ground would make or lose water.
      cell.assign(vec4(vec3(old.xyz), float(height)));
    });
  })().compute([groups, groups], [WORK, WORK]);

  const falls = new Map();
  const write = (b, y, isWall) => {
    const [a, c, d, e] = cellsOf(b);
    for (let j = Math.max(0, d); j < Math.min(nz, e); j++) for (let i = a; i < c; i++) {
      ground[j * nx + i] = y;
      solid[j * nx + i] = isWall;
    }
  };

  return {
    drop(id, to = null, seconds = FALL_SECONDS) {
      const b = buildings[id];
      if (!b) throw new Error(`There is no building ${id}: use an id from __tsunami.buildings, which has ${buildings.length} entries.`);
      const goal = to ?? b.ground + RUBBLE;
      if (!Number.isFinite(goal) || goal > b.ground + b.height) throw new Error(`Building ${id} cannot fall to ${goal} m: give a height under its roof at ${(b.ground + b.height).toFixed(1)} m.`);
      if (!falls.has(id)) falls.set(id, { b, from: b.ground + b.height, to: goal, steps: Math.max(1, Math.round(seconds / STEP)), done: 0 });
    },
    fallen: (id) => { const f = falls.get(id); return f ? f.done / f.steps : 0; },
    step() {
      for (const f of falls.values()) {
        if (f.done >= f.steps) continue;
        f.done++;
        const t = f.done / f.steps;
        [i0.value, i1.value, j0.value, j1.value] = cellsOf(f.b);
        height.value = f.from + (f.to - f.from) * t * t;
        renderer.compute(lower);
        if (f.done < f.steps) continue;
        // Only now, because a half fallen wall that no longer counts as solid reads as a step of the water.
        write(f.b, f.to, 0);
        solidAt.needsUpdate = true;
      }
    },
    restart() {
      if (!falls.size) return;
      falls.clear();
      ground.set(firstGround);
      solid.set(firstSolid);
      solidAt.needsUpdate = true;
    },
  };
}
