import { DataTexture, RedFormat, StorageBufferAttribute } from 'three/webgpu';
import { Fn, float, globalId, int, ivec2, mix, select, smoothstep, storage, textureLoad, vec2 } from 'three/tsl';
import { RUSH, STEP } from '../event/script.js';
import { GRID, SHORE_ROAD } from '../ground/height.js';
import { SETTLE, groundWithBuildings, startState } from './begin.js';
import { asphaltMask } from '../materials/ground-material.js';
import { createDress } from './dress.js';
import { createCopies } from './copies.js';
import { createFalls } from './fall.js';
import { createRoller } from './roller.js';
import { SUBSTEPS, createSolver } from './solver.js';

const SEA_ROUGH = 0.022;
// Two values, because with one for the whole town the smooth streets drained as slowly as the yards.
const STREET_ROUGH = 0.016;
const YARD_ROUGH = 0.03;
// Higher than any street, because columns, walls that still stand and furniture brake the water in a torn-out ground floor.
const HALL_ROUGH = 0.075;

// A front that pushes planks and rubbish through a street is held back at its foot and stands up as a wall, where clean water
// would run ahead as a thin sheet. From the beach on only, because the small waves of the calm sea carry nothing.
const HELD = { rough: 0.09, seconds: 0.4, share: (x) => smoothstep(42, 62, x) };

export function createSim(renderer, buildings, stir) {
  const { ground, solid } = groundWithBuildings(buildings);
  const solidAt = new DataTexture(solid, GRID.nx, GRID.nz, RedFormat);
  solidAt.needsUpdate = true;
  const start = startState(ground);
  const solver = createSolver(renderer, {
    ...GRID, start, sea: true, open: true, held: HELD,
    substepsAt: (time) => (time > RUSH.from && time < RUSH.to ? RUSH.substeps : SUBSTEPS),
    rough(x, z, place) {
      const outside = mix(float(SEA_ROUGH), mix(float(YARD_ROUGH), STREET_ROUGH, asphaltMask(vec2(x, z))), smoothstep(40, 90, x));
      const hall = textureLoad(solidAt, place).x;
      return select(hall.greaterThan(0.1).and(hall.lessThan(0.5)), HALL_ROUGH, outside);
    },
  });
  const roller = createRoller(renderer, { solver });
  const dress = createDress(renderer, solver, solidAt, stir, roller.tumbling);
  const falls = createFalls(renderer, { solver, buildings, ground, solid, solidAt });
  const device = renderer.backend.device;
  const settled = () => device.queue.onSubmittedWorkDone();

  const copies = createCopies(renderer, dress.coarseAttribute, dress.thinOut);

  const spare = storage(new StorageBufferAttribute(new Float32Array(GRID.nx * GRID.nz * 4), 4), 'vec4', GRID.nx * GRID.nz);
  const readers = ['fields', 'carry', 'marks', 'flow', 'jump'].map((name) => {
    const { width, height } = dress[name].image;
    return [name, Fn(() => {
      spare.element(int(globalId.y).mul(width).add(int(globalId.x))).assign(textureLoad(dress[name], ivec2(globalId.xy)));
    })().compute([Math.ceil(width / 4), Math.ceil(height / 4)], [4, 4])];
  });

  function step(time, number) {
    falls.step();
    solver.step(time);
    roller.step();
    dress.step(time + STEP);
    copies.after(number);
  }

  function restart() {
    copies.restart();
    falls.restart();
    solver.restart();
    roller.restart();
    dress.restart();
    dress.show();
    dress.thinOut();
  }

  return {
    ground, solver, dress, step, copies, solidAt, restart, settled, dropBuilding: falls.drop, openHall: falls.open, fallen: falls.fallen,
    async leadIn(onProgress) {
      const steps = Math.round(SETTLE / STEP);
      for (let s = 0; s < steps; s++) {
        solver.step((s - steps) * STEP);
        if (s % 60 === 59) {
          await settled();
          onProgress(s / steps);
        }
      }
      solver.keepFirst();
      restart();
      await settled();
    },
    show: dress.show,
    waterAt(x, z) {
      const [nx, nz] = dress.coarseSize;
      const i = Math.floor((x - GRID.x0) / 2);
      const j = Math.floor((z - GRID.z0) / 2);
      if (i < 0 || j < 0 || i >= nx || j >= nz) return null;
      const k = (j * nx + i) * 4;
      const { data } = copies;
      return data && data[k + 1] > 0.02 ? { level: data[k], depth: data[k + 1], u: data[k + 2], w: data[k + 3] } : null;
    },
    async buffers() {
      const { state, edge } = solver.attributes;
      const out = { solid: solid.slice().buffer, ground: ground.slice().buffer, state: await renderer.getArrayBufferAsync(state), edge: await renderer.getArrayBufferAsync(edge), coarse: await renderer.getArrayBufferAsync(dress.coarseAttribute) };
      for (const [name, reader] of readers) {
        renderer.compute(reader);
        out[name] = await renderer.getArrayBufferAsync(spare.value);
      }
      return out;
    },
    async over(id) {
      const b = buildings[id];
      const state = new Float32Array(await renderer.getArrayBufferAsync(solver.attributes.state));
      const { nx, dx, x0, z0 } = GRID;
      const out = { cells: 0, wet: 0, depth: 0, speed: 0, ground: [Infinity, -Infinity], level: 0, beside: 0, solid: 0 };
      const row = Math.floor(((b.z0 + b.z1) / 2 - z0) / dx) * nx;
      const side = (row + Math.round((b.x0 - x0) / dx) - 3) * 4;
      out.beside = state[side] + state[side + 3];
      for (let j = Math.round((b.z0 - z0) / dx); j < Math.round((b.z1 - z0) / dx); j++) for (let i = Math.round((b.x0 - x0) / dx); i < Math.round((b.x1 - x0) / dx); i++) {
        const [h, u, v, g] = state.subarray((j * nx + i) * 4, (j * nx + i) * 4 + 4);
        out.cells++;
        out.solid += solid[j * nx + i] ? 1 : 0;
        out.ground = [Math.min(out.ground[0], g), Math.max(out.ground[1], g)];
        if (h < 0.05) continue;
        out.wet++;
        out.depth += h;
        out.level += h + g;
        out.speed = Math.max(out.speed, Math.hypot(u, v) / h);
      }
      return { ...out, depth: out.depth / Math.max(1, out.wet), level: out.level / Math.max(1, out.wet) };
    },
    async roadDepth() {
      const state = new Float32Array(await renderer.getArrayBufferAsync(solver.attributes.state));
      const { nx, dx, x0, z0 } = GRID;
      let sum = 0;
      let count = 0;
      for (let z = -120 + dx / 2; z < 120; z += dx) {
        const row = Math.floor((z - z0) / dx) * nx;
        for (let i = Math.ceil((SHORE_ROAD.from - x0) / dx); i < (SHORE_ROAD.to - x0) / dx; i++, count++) sum += state[(row + i) * 4];
      }
      return sum / count;
    },
    async measure() {
      const state = new Float32Array(await renderer.getArrayBufferAsync(solver.attributes.state));
      const edge = new Float32Array(await renderer.getArrayBufferAsync(solver.attributes.edge));
      const { nx, nz, dx, x0, z0 } = GRID;
      const out = { lowest: Infinity, broken: 0, fastest: 0, road: 0, front: -Infinity, volume: 0 };
      let roadCells = 0;
      let shore = 0;
      for (let j = 0; j < nz; j++) {
        const z = z0 + (j + 0.5) * dx;
        let edgeHere = null;
        for (let i = 0; i < nx; i++) {
          const k = (j * nx + i) * 4;
          const h = state[k];
          const x = x0 + (i + 0.5) * dx;
          if (!Number.isFinite(h + state[k + 1] + state[k + 2])) out.broken++;
          out.lowest = Math.min(out.lowest, h);
          out.volume += h * dx * dx;
          if (h > 0.05) {
            out.fastest = Math.max(out.fastest, Math.hypot(state[k + 1], state[k + 2]) / h);
            if (state[k + 3] < 12) out.front = Math.max(out.front, x);
          } else edgeHere ??= x;
          if (x > SHORE_ROAD.from && x < SHORE_ROAD.to && Math.abs(z) < 120) {
            out.road += h;
            roadCells++;
          }
        }
        shore += (edgeHere ?? 0) / nz;
      }
      let through = 0;
      for (const v of edge) through += v;
      let first = 0;
      const begin = new Float32Array(await renderer.getArrayBufferAsync(solver.attributes.first));
      for (let k = 0; k < begin.length; k += 4) first += begin[k] * dx * dx;
      return { ...out, road: out.road / roadCells, shore, balance: (out.volume - first - through) / out.volume };
    },
  };
}
