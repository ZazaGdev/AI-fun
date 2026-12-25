import { WIND, windAt } from '../field/wind.js';

export const COLS = 10;
export const ROWS = 7;
export const POINTS = COLS * ROWS;
export const LENGTH = 0.3;
export const HEIGHT = 0.21;
export const STEP = 1 / 120;
const ROUNDS = 5;
const TIP = 0.008;
// Less than the real 9.8, because cotton this small at this wind would hang in every lull.
const GRAVITY = 7;
// How hard the air pushes on a flat piece per (m/s) squared, and how much it drags it along edge on.
const PRESS = 5.5;
const DRAG = 4;
const DAMPING = 0.015;
// Added to the field's gusts, so that a flag never hangs down so far that nobody reads it as one.
const STEADY = 2;
const GUSTS = 5;

export const restOf = (i, j) => {
  const u = i / (COLS - 1);
  return [u * LENGTH, (j / (ROWS - 1) - 0.5) * (HEIGHT * (1 - u) + TIP * u)];
};

const id = (i, j) => j * COLS + i;
// Because Math.hypot costs several times as much, and this runs some thousand times a step for each flag.
const length = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

const links = [];
for (let j = 0; j < ROWS; j++) {
  for (let i = 0; i < COLS; i++) {
    const link = (di, dj, stiffness) => {
      if (i + di < 0 || i + di >= COLS || j + dj >= ROWS) return;
      const [x, y] = restOf(i, j);
      const [x2, y2] = restOf(i + di, j + dj);
      links.push([id(i, j) * 3, id(i + di, j + dj) * 3, Math.hypot(x2 - x, y2 - y), stiffness]);
    };
    link(1, 0, 1);
    link(0, 1, 1);
    link(1, 1, 0.6);
    link(-1, 1, 0.6);
    link(2, 0, 0.18);
    link(0, 2, 0.18);
  }
}

// Flat and typed, because lists of lists are unpacked into new objects in every step.
const [LINK_FROM, LINK_TO] = [0, 1].map((end) => Int32Array.from(links, (link) => link[end]));
const [LINK_REST, LINK_STIFF] = [2, 3].map((value) => Float64Array.from(links, (link) => link[value]));

const corners = [];
for (let j = 0; j < ROWS - 1; j++) {
  for (let i = 0; i < COLS - 1; i++) {
    corners.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  }
}
const CORNERS = Int32Array.from(corners, (point) => point * 3);

export const EYES = [id(0, 0), id(0, ROWS - 1)];

// No point may get further from an eyelet than it lies in the flat cloth, or so few rounds let a gust stretch it like rubber.
const TETHERS = EYES.map((eye) => {
  const [x, y] = restOf(eye % COLS, Math.floor(eye / COLS));
  return Float64Array.from({ length: POINTS }, (_, k) => {
    const [x2, y2] = restOf(k % COLS, Math.floor(k / COLS));
    return Math.hypot(x2 - x, y2 - y) * 1.02;
  });
});

function tether(cloth) {
  const { at } = cloth;
  for (let e = 0; e < 2; e++) {
    const reach = TETHERS[e];
    const eye = EYES[e] * 3;
    for (let k = 0; k < POINTS; k++) {
      const dx = at[k * 3] - at[eye];
      const dy = at[k * 3 + 1] - at[eye + 1];
      const dz = at[k * 3 + 2] - at[eye + 2];
      const far = length(dx, dy, dz);
      if (far <= reach[k]) continue;
      const to = reach[k] / far;
      at[k * 3] = at[eye] + dx * to;
      at[k * 3 + 1] = at[eye + 1] + dy * to;
      at[k * 3 + 2] = at[eye + 2] + dz * to;
    }
  }
}

export function createCloth() {
  return { at: new Float64Array(POINTS * 3), before: new Float64Array(POINTS * 3), push: new Float64Array(POINTS * 3), time: 0 };
}

export function lay(cloth, low, high, time) {
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const [x, y] = restOf(i, j);
      const k = id(i, j) * 3;
      cloth.at[k] = (low[0] + high[0]) / 2 + x * WIND[0];
      cloth.at[k + 1] = (low[1] + high[1]) / 2 + y - (i / (COLS - 1)) ** 2 * 0.03;
      cloth.at[k + 2] = (low[2] + high[2]) / 2 + x * WIND[1];
    }
  }
  cloth.before.set(cloth.at);
  cloth.time = time;
}

function pin(cloth, low, high) {
  for (let e = 0; e < 2; e++) {
    const k = EYES[e] * 3;
    const to = e ? high : low;
    cloth.at[k] = to[0];
    cloth.at[k + 1] = to[1];
    cloth.at[k + 2] = to[2];
  }
}

function air(cloth, time, phase, calm) {
  const { at, before, push } = cloth;
  const wind = windAt(at[0], at[2], time);
  const windX = (WIND[0] * STEADY + wind.x * GUSTS) * (1 - calm);
  const windZ = (WIND[1] * STEADY + wind.z * GUSTS) * (1 - calm);
  push.fill(0);
  for (let t = 0; t < CORNERS.length; t += 3) {
    const a = CORNERS[t];
    const b = CORNERS[t + 1];
    const c = CORNERS[t + 2];
    const ux = at[b] - at[a];
    const uy = at[b + 1] - at[a + 1];
    const uz = at[b + 2] - at[a + 2];
    const vx = at[c] - at[a];
    const vy = at[c + 1] - at[a + 1];
    const vz = at[c + 2] - at[a + 2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const long = length(nx, ny, nz);
    if (long < 1e-9) continue;
    nx /= long;
    ny /= long;
    nz /= long;
    // Waves that run from the rod to the tip, because an even wind on a mesh this coarse stands still.
    const along = ((a / 3) % COLS) / (COLS - 1);
    const flutter = Math.sin(time * 19 - along * 7 + phase) * (0.35 + wind.gust) * 1.5 * along * (1 - calm);
    const relX = windX - (WIND[1] * flutter) - (at[a] - before[a]) / STEP;
    const relY = flutter * 0.25 - (at[a + 1] - before[a + 1]) / STEP;
    const relZ = windZ + WIND[0] * flutter - (at[a + 2] - before[a + 2]) / STEP;
    const into = relX * nx + relY * ny + relZ * nz;
    const force = PRESS * into * Math.abs(into);
    // A point lies in up to six triangles.
    const pushX = (force * nx + DRAG * relX) / 6;
    const pushY = (force * ny + DRAG * relY) / 6;
    const pushZ = (force * nz + DRAG * relZ) / 6;
    push[a] += pushX;
    push[a + 1] += pushY;
    push[a + 2] += pushZ;
    push[b] += pushX;
    push[b + 1] += pushY;
    push[b + 2] += pushZ;
    push[c] += pushX;
    push[c + 1] += pushY;
    push[c + 2] += pushZ;
  }
}

// Because a cloth lying on the grass is spared most of the wind, which runs above it.
export function step(cloth, low, high, ground, phase = 0, calm = 0) {
  const { at, before, push } = cloth;
  cloth.time += STEP;
  air(cloth, cloth.time, phase, calm);
  for (let k = 0; k < at.length; k += 3) {
    for (let c = 0; c < 3; c++) {
      const now = at[k + c];
      at[k + c] = now + (now - before[k + c]) * (1 - DAMPING) + (push[k + c] - (c === 1 ? GRAVITY : 0)) * STEP * STEP;
      before[k + c] = now;
    }
  }
  pin(cloth, low, high);
  for (let round = 0; round < ROUNDS; round++) {
    for (let l = 0; l < LINK_FROM.length; l++) {
      const a = LINK_FROM[l];
      const b = LINK_TO[l];
      const rest = LINK_REST[l];
      const dx = at[b] - at[a];
      const dy = at[b + 1] - at[a + 1];
      const dz = at[b + 2] - at[a + 2];
      const far = length(dx, dy, dz);
      if (far < 1e-9) continue;
      const by = ((far - rest) / far) * 0.5 * LINK_STIFF[l];
      at[a] += dx * by;
      at[a + 1] += dy * by;
      at[a + 2] += dz * by;
      at[b] -= dx * by;
      at[b + 1] -= dy * by;
      at[b + 2] -= dz * by;
    }
    pin(cloth, low, high);
    tether(cloth);
  }
  for (let k = 0; k < at.length; k += 3) {
    if (at[k + 1] < ground) {
      at[k + 1] = ground;
      before[k] = at[k];
      before[k + 2] = at[k + 2];
    }
  }
}
