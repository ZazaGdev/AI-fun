import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, float, globalId, int, select, storage, texture, uniform, vec2, vec4 } from 'three/tsl';
import { GRID, WALL_X, isMouth } from '../ground/height.js';
import { SOFT_REACH } from './drawn.js';
import { gridUv } from './shape.js';

export function createDrawnCheck(renderer, { shape, sim }) {
  const { nx, nz, dx, x0, z0 } = GRID;
  const attribute = new StorageBufferAttribute(new Float32Array(nx * nz * 4), 4);
  const out = storage(attribute, 'vec4', nx * nz);
  const { state } = sim.solver;
  const read = Fn(() => {
    const [i, j] = [int(globalId.x), int(globalId.y)];
    const k = j.mul(nx).add(i);
    const xz = vec2(globalId.xy).add(0.5).mul(dx).add(vec2(x0, z0));
    const me = state.element(k).toVar();
    const around = texture(sim.dress.broad, gridUv(xz), 0).toVar();
    const mean = select(around.y.greaterThan(0.05), around.x.div(around.y.max(0.05)), float(1000));
    // A film on a roof is left out, because its drawn level lies hidden inside the building.
    const shown = select(texture(sim.dress.flow, gridUv(xz), 0).y.greaterThan(0.01), me.x, 0);
    out.element(k).assign(vec4(shape.surface(xz, float(dx)).y, shown, me.x.add(me.w), select(around.z.greaterThan(0.02), mean, float(1000))));
  })().compute([Math.ceil(nx / 8), Math.ceil(nz / 8)], [8, 8]);

  // The front is drawn softened, so its foot stands metres over the cell below it and still under the crest beside
  // it. What must not happen is water higher than any that the solver has within the softening.
  const highestNear = (data, k) => {
    const [i, j] = [k % nx, Math.floor(k / nx)];
    let highest = -Infinity;
    for (let b = Math.max(0, j - SOFT_REACH); b <= Math.min(nz - 1, j + SOFT_REACH); b++) {
      for (let a = Math.max(0, i - SOFT_REACH); a <= Math.min(nx - 1, i + SOFT_REACH); a++) {
        const q = (b * nx + a) * 4;
        if (data[q + 1] >= 0.05) highest = Math.max(highest, data[q + 2]);
      }
    }
    return highest;
  };

  // The surface leans forward at the front, so its height is read where a drawn point really is and not in the cell it comes from.
  const [ALONG, ROWS, FINE] = [1024, 7, 0.0625];
  const line = new StorageBufferAttribute(new Float32Array(ALONG * ROWS * 4), 4);
  const lineOut = storage(line, 'vec4', ALONG * ROWS);
  const [from, middle] = [uniform(0), uniform(0)];
  const follow = Fn(() => {
    const xz = vec2(from.add(float(globalId.x).mul(FINE)), middle.add(float(globalId.y).sub((ROWS - 1) / 2)));
    const wet = texture(sim.dress.flow, gridUv(xz), 0).x.greaterThan(-15);
    lineOut.element(int(globalId.y).mul(ALONG).add(int(globalId.x))).assign(select(wet, vec4(shape.surface(xz, float(FINE)), 1), vec4(0)));
  })().compute([Math.ceil(ALONG / 8), 1], [8, 8]);

  async function frontIn(z, start, groundAt, behind = 2) {
    [from.value, middle.value] = [start, z];
    renderer.compute(follow);
    const data = new Float32Array(await renderer.getArrayBufferAsync(line));
    return Array.from({ length: ROWS }, (_, row) => {
      let [edge, high] = [-Infinity, 0];
      const over = (k) => data[k + 1] - groundAt(data[k], data[k + 2]);
      const points = Array.from({ length: ALONG }, (__, i) => (row * ALONG + i) * 4).filter((k) => data[k + 3]);
      for (const k of points) if (over(k) > 0.15) edge = Math.max(edge, data[k]);
      for (const k of points) if (data[k] > edge - behind) high = Math.max(high, over(k));
      return { edge, high };
    });
  }

  // The mean along the shore of how much higher the drawn water stands one metre further in, because a single place says nothing
  // among the waves and a line across the whole flood is what one sees from above.
  const lineAtWall = (data) => {
    const i = Math.round((WALL_X - x0) / dx);
    let [sum, count] = [0, 0];
    for (let j = 0; j < nz; j++) {
      const z = z0 + (j + 0.5) * dx;
      const [a, b] = [(j * nx + i - 2) * 4, (j * nx + i) * 4];
      if (Math.abs(z) > 110 || isMouth(WALL_X, z, 3) || data[a + 1] < 2 || data[b + 1] < 2) continue;
      sum += data[b] - data[a];
      count++;
    }
    return count > 100 ? sum / count : 0;
  };

  // The area alone is not enough, because one whole wall of 96 m has less of it than the short steep places of a foaming slope.
  const longestOf = (steep) => {
    let long = 0;
    for (const first of steep) {
      steep.delete(first);
      const stack = [first];
      let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
      while (stack.length) {
        const k = stack.pop();
        const [a, b] = [k % nx, Math.floor(k / nx)];
        [a0, a1, b0, b1] = [Math.min(a0, a), Math.max(a1, a), Math.min(b0, b), Math.max(b1, b)];
        for (const q of [-1, 0, 1]) for (const p of [-1, 0, 1]) if (steep.delete(k + q * nx + p)) stack.push(k + q * nx + p);
      }
      long = Math.max(long, Math.max(a1 - a0, b1 - b0) * dx);
    }
    return long;
  };

  // Only over level ground away from houses, because water that runs up a front may be this steep. The fall over the sea wall is
  // counted apart as `bank`, because the step in the ground makes some of it real.
  const wallsOf = (data) => {
    const [half, clear] = [2 / dx, 6 / dx];
    const [i0, i1, j0, j1] = [(-100 - x0) / dx, (160 - x0) / dx, (-200 - z0) / dx, (200 - z0) / dx].map(Math.round);
    const open = (i, j) => {
      let [low, high] = [Infinity, -Infinity];
      for (let b = j - clear; b <= j + clear; b++) {
        for (let a = i - clear; a <= i + clear; a++) {
          const q = (b * nx + a) * 4;
          if (data[q + 1] < 0.3) return false;
          const ground = data[q + 2] - data[q + 1];
          [low, high] = [Math.min(low, ground), Math.max(high, ground)];
        }
      }
      return high - low < 1.2;
    };
    const wet = (i, j) => [[0, 0], [half, 0], [-half, 0], [0, half], [0, -half]].every(([a, b]) => data[((j + b) * nx + i + a) * 4 + 1] >= 0.3);
    const walls = { area: 0, high: 0, wallAt: null, long: 0, bank: 0 };
    const steep = new Set();
    for (let j = j0; j < j1; j++) {
      for (let i = i0; i < i1; i++) {
        // Not below the ground, because on a roof the drawn level goes on inside the house and nobody sees it there.
        const drawnAt = (a, b) => {
          const q = ((j + b) * nx + i + a) * 4;
          return Math.max(data[q], data[q + 2] - data[q + 1]);
        };
        const step = Math.hypot(drawnAt(half, 0) - drawnAt(-half, 0), drawnAt(0, half) - drawnAt(0, -half));
        if (step < 2.5) continue;
        if (!open(i, j)) {
          if (Math.abs(x0 + (i + 0.5) * dx - WALL_X) <= 10 && wet(i, j)) walls.bank += dx * dx;
          continue;
        }
        walls.area += dx * dx;
        steep.add(j * nx + i);
        if (step > walls.high) Object.assign(walls, { high: step, wallAt: [x0 + (i + 0.5) * dx, z0 + (j + 0.5) * dx] });
      }
    }
    walls.long = longestOf(steep);
    return walls;
  };

  // Measured down to 1 m under the parapet and no further, because deeper the drawn level lies inside the house.
  const blocksOnRoofs = (data) => {
    const { data: solid } = sim.solidAt.image;
    let area = 0;
    for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) {
      const k = j * nx + i;
      if (!(solid[k] > 0.5) || data[k * 4 + 1] < 0.3) continue;
      const roof = data[k * 4 + 2] - data[k * 4 + 1];
      const seen = (q) => Math.max(data[q * 4], roof - 1);
      const ends = [2, -2, 2 * nx, -2 * nx].some((by) => solid[k + by] > 0.5 && Math.abs(data[(k + by) * 4 + 2] - roof) < 1.5 && seen(k) - seen(k + by) > 1.2);
      if (ends) area += dx * dx;
    }
    return area;
  };

  const check = async () => {
    renderer.compute(read);
    const data = new Float32Array(await renderer.getArrayBufferAsync(attribute));
    const worst = { rise: 0, riseAt: null, stand: 0, standAt: null };
    for (let k = 0; k < data.length; k += 4) {
      const [drawn, depth, level, mean] = data.subarray(k, k + 4);
      if (depth < 0.05 || drawn < -15) continue;
      const at = () => [x0 + ((k / 4) % nx) * dx, z0 + Math.floor(k / 4 / nx) * dx];
      if (drawn - level > worst.rise) {
        const rise = drawn - highestNear(data, k / 4);
        if (rise > worst.rise) Object.assign(worst, { rise, riseAt: at() });
      }
      const onRoof = sim.solidAt.image.data[k / 4] > 0.5;
      if (mean < 999 && !onRoof && drawn - mean > worst.stand) Object.assign(worst, { stand: drawn - mean, standAt: at(), standIn: { drawn, depth, level, mean } });
    }
    return { ...worst, line: lineAtWall(data), walls: wallsOf(data), blocks: blocksOnRoofs(data) };
  };
  return Object.assign(check, { frontIn });
}
