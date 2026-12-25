import { GRAVITY } from '../event/script.js';
import { GRID, WALL_X } from '../ground/height.js';
import { clamp, smooth } from '../ground/noise.js';

export const CELL = 20;
export const TICK = 6;
export const [COLUMNS, ROWS] = [(GRID.nx * GRID.dx) / CELL, (GRID.nz * GRID.dx) / CELL];
export const CELLS = COLUMNS * ROWS;

// Two points along each side of a cell, because one alone jumps with every ripple.
export const SPACING = CELL / 2;
const POINTS = [0.5, 1.5];
const WAVE_HEIGHT = 2;
const DEEPEST = 4;
// Smooth deep water is nearly silent however fast it is: noise comes from water that breaks.
const UNBROKEN = 0.12;
// From 4 m/s on, because the sea draws back at 3 to 5 without breaking, and the wave comes at 15 to 23.
const BREAKING = { from: 4, to: 10 };
// On the open sea bed only thin water is heard. Between the houses all of it is, because it runs against walls and wreckage.
const THIN = { from: 0.3, to: 0.9, loud: 0.4 };
const RUNS = 6;
// Only on land, because the wave far out rolls and hits nothing. A place slams once when the front arrives and again only after it has calmed down, because the flood behind it goes on for a minute.
const SLAM = { from: 800, again: 60, land: WALL_X - CELL / 2 };

export const centre = (cell) => [GRID.x0 + ((cell % COLUMNS) + 0.5) * CELL, GRID.z0 + (Math.floor(cell / COLUMNS) + 0.5) * CELL];

export function roughness({ depth, u, w }) {
  const speed = Math.hypot(u, w);
  const broken = smooth(0.35, 1.1, speed / Math.sqrt(GRAVITY * Math.max(depth, 0.05)));
  // The third power of the speed, because water loses its energy to noise and foam at that pace.
  return Math.min(depth, DEEPEST) * Math.min(speed, 20) ** 3 * smooth(BREAKING.from, BREAKING.to, speed) * (UNBROKEN + (1 - UNBROKEN) * broken);
}

export const running = ({ depth, u, w }, x) => clamp(u * u + w * w, 0, RUNS ** 2) * Math.min(1, depth / 0.15) * (x > WALL_X ? 1 : THIN.loud * (1 - smooth(THIN.from, THIN.to, depth)));

export function createField(waterAt) {
  const power = new Float32Array(CELLS);
  const run = new Float32Array(CELLS);
  const armed = new Uint8Array(CELLS).fill(1);
  const field = {
    power, run, slams: [], number: 0,
    read() {
      field.slams = [];
      field.number++;
      for (let cell = 0; cell < CELLS; cell++) {
        const x0 = GRID.x0 + (cell % COLUMNS) * CELL;
        const z0 = GRID.z0 + Math.floor(cell / COLUMNS) * CELL;
        let [loud, thin] = [0, 0];
        for (const a of POINTS) for (const b of POINTS) {
          const x = x0 + a * SPACING;
          const water = waterAt(x, z0 + b * SPACING);
          if (!water) continue;
          loud += roughness(water);
          thin += running(water, x);
        }
        const count = POINTS.length ** 2;
        power[cell] = loud / count;
        run[cell] = thin / count;
        if (armed[cell] && power[cell] > SLAM.from && x0 >= SLAM.land) {
          armed[cell] = 0;
          field.slams.push({ how: 'slam', power: power[cell], at: [x0 + CELL / 2, WAVE_HEIGHT, z0 + CELL / 2] });
        } else if (power[cell] < SLAM.again) armed[cell] = 1;
      }
    },
    restart() {
      power.fill(0);
      run.fill(0);
      armed.fill(1);
      field.slams = [];
      field.number++;
    },
  };
  return field;
}
