// This file runs once, on the start, before the engine has made its loops fast, and there a short list that is made and
// taken apart at once is really made. So the paths run for every node take none.
import { clamp, hash2, noise2, randomFrom, smooth } from '../ground/noise.js';
import { bendToWalls } from './bend.js';

export const RUINED = ['heap', 'torn'];
export const PITCH = 0.6;
export const WALL_OVER = 0.45;
export const SPILL = 5.5;
const HEAP_SHARE = [0.22, 0.29];
const TORN_SHARE = 0.3;
const FLOOR_UP = 0.12;
const WALL_STEP = 0.4;
// A lower wall is a stump that the heap runs over; only a wall that stands holds the rubble back.
const HOLDS = [0.25, 0.9];
const CELL = 1.25;
// Rubble of houses does not stand steeper than about 38 degrees, uneven by place or every flank is the same plane.
const STEEP = [0.65, 0.9];
const BARS = 1;

export const mostFor = (b, ring) => (ring === 'heap' ? Math.min(5, 0.42 * b.height) : Math.min(3.8, 0.38 * b.height));
export const isRuin = (b) => b.detailed && RUINED.includes(b.fate?.ring);

const softly = (h, most) => (h <= most * 0.65 ? h : most * (0.65 + 0.35 * (1 - Math.exp(-(h / most - 0.65) / 0.35))));

// A grid of values over the house and its spill, because the shape under the fine unevenness is slow to work out.
function gridOf(b, step, value) {
  const [x0, z0] = [b.x0 - SPILL - step, b.z0 - SPILL - step];
  const nx = Math.ceil((b.x1 - b.x0 + 2 * SPILL) / step) + 3;
  const nz = Math.ceil((b.z1 - b.z0 + 2 * SPILL) / step) + 3;
  const data = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) data[j * nx + i] = value(x0 + i * step, z0 + j * step);
  const at = (x, z) => {
    const u = (x - x0) / step, v = (z - z0) / step;
    if (!(u >= 0 && v >= 0 && u < nx - 1 && v < nz - 1)) return 0;
    const i = Math.floor(u), j = Math.floor(v);
    const s = u - i, t = v - j;
    const k = j * nx + i;
    return (data[k] * (1 - s) + data[k + 1] * s) * (1 - t) + (data[k + nx] * (1 - s) + data[k + nx + 1] * s) * t;
  };
  return { at, data, step };
}

// Tilted plates with steps between them, because smooth noise alone reads as a heap of sand and not of broken house.
function platesOf(b, seed) {
  const [i0, j0] = [Math.floor((b.x0 - SPILL) / CELL) - 2, Math.floor((b.z0 - SPILL) / CELL) - 2];
  const wide = Math.ceil((b.x1 - b.x0 + 2 * SPILL) / CELL) + 5;
  const deep = Math.ceil((b.z1 - b.z0 + 2 * SPILL) / CELL) + 5;
  const cells = new Float32Array(wide * deep * 5);
  for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) {
    const [a, c] = [i0 + i, j0 + j];
    cells.set([(a + hash2(a, c, seed)) * CELL, (c + hash2(a, c, seed + 1)) * CELL, (hash2(a, c, seed + 2) - 0.5) * 0.6, (hash2(a, c, seed + 3) - 0.5) * 0.55, (hash2(a, c, seed + 4) - 0.5) * 0.55], (j * wide + i) * 5);
  }
  return (x, z) => {
    const ix = Math.floor(x / CELL) - i0, iz = Math.floor(z / CELL) - j0;
    if (ix < 1 || iz < 1 || ix >= wide - 1 || iz >= deep - 1) return 0;
    let best = Infinity, near = 0;
    for (let j = iz - 1; j <= iz + 1; j++) for (let i = ix - 1; i <= ix + 1; i++) {
      const k = (j * wide + i) * 5;
      const d = (x - cells[k]) ** 2 + (z - cells[k + 1]) ** 2;
      if (d < best) {
        best = d;
        near = k;
      }
    }
    return cells[near + 2] + cells[near + 3] * (x - cells[near]) + cells[near + 4] * (z - cells[near + 1]);
  };
}

function sidesAlong(b, standsTo) {
  return [[0, b.x0], [0, b.x1], [1, b.z0], [1, b.z1]].map(([axis, at]) => {
    const [low, high] = axis ? [b.x0, b.x1] : [b.z0, b.z1];
    const count = Math.max(1, Math.round((high - low) / WALL_STEP));
    const inward = at === (axis ? b.z0 : b.x0) ? 0.1 : -0.1;
    const stands = Array.from({ length: count + 1 }, (_, i) => {
      const along = low + ((high - low) * i) / count;
      return axis ? standsTo(along, at + inward) : standsTo(at + inward, along);
    });
    const read = (along) => stands[Math.round(clamp((along - low) / (high - low), 0, 1) * count)];
    return { axis, at, low, high, stands, read };
  });
}

function held(sides, x, z, h) {
  let out = h;
  for (let n = 0; n < sides.length; n++) {
    const side = sides[n];
    const axis = side.axis, at = side.at, low = side.low, high = side.high;
    const off = (axis ? z : x) - at;
    if (off > 2.4 || off < -2.4) continue;
    const along = axis ? x : z;
    const past = along < low ? low - along : along > high ? along - high : 0;
    const d = Math.sqrt(off * off + past * past);
    if (d > 2.4) continue;
    const s = side.read(along);
    const limit = s + WALL_OVER + Math.max(0, d - 0.35) * 1.2 + (1 - smooth(HOLDS[0], HOLDS[1], s)) * 5;
    if (out > limit) out = limit;
  }
  return out;
}

// Free of three.js, because the falling parts have to land on this height.
export function rubbleOf(b, { ring, away, standsTo }) {
  if (!RUINED.includes(ring)) return () => 0;
  const random = randomFrom(b.id * 389 + 17);
  const seed = b.id * 17 + 300;
  const [w, d] = [b.x1 - b.x0, b.z1 - b.z0];
  const [mx, mz] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
  const along = Math.abs(away[0]) * w + Math.abs(away[1]) * d;
  const heap = ring === 'heap';
  const most = mostFor(b, ring);
  const sides = sidesAlong(b, standsTo);
  const plates = platesOf(b, seed + 11);
  // Some of them hollows, where a floor held for a moment and took what was over it down into the middle.
  const humps = Array.from({ length: 1 + Math.floor((w * d) / 150) }, () => ({
    x: b.x0 + 1 + random() * (w - 2), z: b.z0 + 1 + random() * (d - 2), wide: 2.2 + random() * 2.4, high: random() < 0.35 ? -0.45 : 0.15 + random() * 0.3,
  }));
  const [west, east, north, south] = sides;
  const nearestWall = (x, z) => {
    const dw = Math.abs(x - b.x0), de = Math.abs(x - b.x1), dn = Math.abs(z - b.z0), ds = Math.abs(z - b.z1);
    const least = Math.min(dw, de, dn, ds);
    return least === dw ? west.read(z) : least === de ? east.read(z) : least === dn ? north.read(x) : south.read(x);
  };

  function coarse(x, z) {
    const qx = x + 1.05 * noise2(x / 3.3, z / 3.3, seed) + 0.45 * noise2(x / 1.15, z / 1.15, seed + 1);
    const qz = z + 1.05 * noise2(x / 3.3, z / 3.3, seed + 2) + 0.45 * noise2(x / 1.15, z / 1.15, seed + 3);
    const dx = Math.max(b.x0 - qx, qx - b.x1);
    const dz = Math.max(b.z0 - qz, qz - b.z1);
    const depth = dx < 0 && dz < 0 ? -Math.max(dx, dz) : -Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
    const leeward = clamp(((x - mx) / (w / 2)) * away[0] + ((z - mz) / (d / 2)) * away[1], 0, 1);
    const reach = 1.6 + 1.8 * (0.5 + 0.5 * noise2(x / 4.3, z / 4.3, seed + 4)) + (heap ? 0.6 * leeward : 0);
    if (depth <= -reach) return 0;
    const foot = smooth(-reach, 1.3, depth);
    let core = 1 + 0.36 * noise2(x / 4.6, z / 4.6, seed + 5) + 0.12 * noise2(x / 1.8, z / 1.8, seed + 6);
    for (const hump of humps) {
      const far = ((x - hump.x) ** 2 + (z - hump.z) ** 2) / (hump.wide * hump.wide);
      if (far < 4) core += hump.high * Math.exp(-far * 1.4);
    }
    core += 0.3 * Math.exp(-(((depth - 1.5) / 1.4) ** 2));
    if (heap) return foot * Math.max(0.15, core);
    const far = clamp(((x - mx) * away[0] + (z - mz) * away[1]) / along + 0.5, 0, 1);
    const near = 1 - smooth(0.05, 0.9, far + 0.2 * noise2(x / 3, z / 3, seed + 7));
    const leaning = Math.exp(-Math.abs(depth) / 1.5) * clamp(nearestWall(x, z) / 3, 0, 1) * 0.7;
    return foot * near * Math.max(0.1, core + leaning);
  }

  // Nothing is thrown out through a wall that stands. On its line counts as out, or a skin from high inside to nothing
  // outside would come through the wall's face.
  const barred = (x, z) => (x > b.x0 + 0.05 && x < b.x1 - 0.05 && z > b.z0 + 0.05 && z < b.z1 - 0.05
    ? 1 : 1 - smooth(heap ? 1.3 : 0.8, heap ? 2.6 : 2.2, nearestWall(x, z)));
  const thin = (x, z) => {
    if (heap) return 0;
    const inside = smooth(-0.6, 0.4, Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z));
    return inside === 0 ? 0 : (0.1 + 0.08 * noise2(x / 0.9, z / 0.9, seed + 8)) * inside;
  };

  const shape = gridOf(b, 1.1, coarse);
  const rough = (x, z, base, scale) => held(sides, x, z, softly(base * scale + thin(x, z), most)) * barred(x, z);

  const stoodShare = sides.reduce((sum, side) => sum + side.stands.reduce((a, c) => a + c, 0) / side.stands.length, 0) / 4 / b.height;
  const share = heap ? HEAP_SHARE[0] + (HEAP_SHARE[1] - HEAP_SHARE[0]) * random() : TORN_SHARE * clamp(1 - stoodShare, 0, 1);
  const target = share * b.height * w * d;
  const samples = [];
  for (let x = b.x0 - SPILL + 0.7; x < b.x1 + SPILL; x += 1.4) {
    for (let z = b.z0 - SPILL + 0.7; z < b.z1 + SPILL; z += 1.4) {
      const base = shape.at(x, z);
      if (base > 0) samples.push([x, z, base]);
    }
  }
  let scale = 1;
  for (let turn = 0; turn < 2; turn++) {
    const got = samples.reduce((sum, [x, z, base]) => sum + rough(x, z, base, scale), 0) * 1.4 * 1.4;
    // Held in bounds, because a target the walls and the highest height cannot take would run the scale away.
    scale = clamp((scale * target) / Math.max(1, got), 0.05, 2 * most);
  }

  const of = (x, z) => {
    let h = softly(shape.at(x, z) * scale + thin(x, z), most);
    if (h <= 0.01) return 0;
    h += (plates(x, z) + 0.09 * noise2(x / 0.8, z / 0.8, seed + 9) + 0.07 * noise2(x / 0.37, z / 0.37, seed + 10)) * Math.min(1, h * 1.1);
    h = held(sides, x, z, h) * barred(x, z);
    return h > most ? most : h > 0 ? h : 0;
  };
  of.aim = target;
  return of;
}

const WAYS = [[1, 0], [0, 1], [1, 1], [-1, 1]];

const wallsOf = (buildings) => buildings.flatMap((b) => {
  const stands = isRuin(b) ? b.fate.standsTo : () => b.height;
  return [[0, b.x0, 1], [0, b.x1, -1], [1, b.z0, 1], [1, b.z1, -1]].map(([axis, at, inward]) => ({
    axis, at, inward, low: axis ? b.x0 : b.z0, high: axis ? b.x1 : b.z1,
    stands: (along) => (axis ? stands(along, at + 0.1 * inward) : stands(at + 0.1 * inward, along)),
  }));
});

// The slope is not held across a wall that stands, or the rubble would drain out of a room that still stands.
function standingEdges(buildings, { x0, z0, nx, nz }) {
  const held = new Uint8Array(nx * nz);
  for (const b of buildings) {
    const stands = isRuin(b) ? b.fate.standsTo : () => b.height;
    for (const [axis, at] of [[0, b.x0], [0, b.x1], [1, b.z0], [1, b.z1]]) {
      const [low, high] = axis ? [b.x0, b.x1] : [b.z0, b.z1];
      const inward = at === (axis ? b.z0 : b.x0) ? 0.1 : -0.1;
      const line = Math.floor((at - (axis ? z0 : x0)) / PITCH);
      const from = Math.floor((low - (axis ? x0 : z0)) / PITCH) - 1;
      const to = Math.ceil((high - (axis ? x0 : z0)) / PITCH) + 1;
      for (let u = from; u <= to; u++) for (let v = line - 1; v <= line + 1; v++) {
        const i = axis ? u : v, j = axis ? v : u;
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        for (let way = 0; way < 4; way++) {
          const a = WAYS[way][0], c = WAYS[way][1];
          const p = axis ? z0 + j * PITCH : x0 + i * PITCH;
          const q = axis ? z0 + (j + c) * PITCH : x0 + (i + a) * PITCH;
          if ((p - at) * (q - at) > 0 || p === q) continue;
          const along = axis ? x0 + (i + a / 2) * PITCH : z0 + (j + c / 2) * PITCH;
          if (along < low - PITCH / 2 || along > high + PITCH / 2) continue;
          const stand = axis ? stands(clamp(along, low, high), at + inward) : stands(at + inward, clamp(along, low, high));
          if (stand > BARS) held[j * nx + i] |= 1 << way;
        }
      }
    }
  }
  return held;
}

// Only ever lowers, because raised to meet a neighbour the rubble would pass its highest height.
function holdSlope({ x0, z0, nx, nz, high }, groundAt, held) {
  const [top, floor] = [new Float32Array(nx * nz).fill(NaN), new Float32Array(nx * nz)];
  const know = (k) => {
    if (top[k] !== top[k]) top[k] = (floor[k] = groundAt(k)) + high[k];
  };
  let count = 0;
  for (let k = 0; k < high.length; k++) if (high[k] > 0) count++;
  const list = new Int32Array(count);
  const steep = new Float32Array(count);
  let n = 0;
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i;
    if (!(high[k] > 0)) continue;
    for (let c = -nx; c <= nx; c += nx) for (let a = -1; a <= 1; a++) know(k + c + a);
    list[n] = k;
    steep[n++] = (STEEP[0] + (STEEP[1] - STEEP[0]) * (0.5 + 0.5 * noise2((x0 + i * PITCH) / 2.7, (z0 + j * PITCH) / 2.7, 91))) * PITCH;
  }
  // Plain arrays by the way, because taking a list apart for each of millions of neighbours is what took the time.
  const [behind, ahead] = [Int32Array.of(-1, -nx, -nx - 1, -nx + 1), Int32Array.of(1, nx, nx + 1, nx - 1)];
  const [keptBehind, keptAhead] = [behind, Int32Array.of(0, 0, 0, 0)];
  const far = Float64Array.of(1, 1, Math.SQRT2, Math.SQRT2);
  const sweep = (off, kept, from, to, by) => {
    for (let at = from; at !== to; at += by) {
      const k = list[at];
      let h = top[k];
      for (let way = 0; way < 4; way++) {
        const limit = top[k + off[way]] + steep[at] * far[way];
        if (h > limit && !(held[k + kept[way]] & (1 << way))) h = limit;
      }
      top[k] = h > floor[k] ? h : floor[k];
    }
  };
  for (let turn = 0; turn < 2; turn++) {
    sweep(behind, keptBehind, 0, n, 1);
    sweep(ahead, keptAhead, n - 1, -1, -1);
  }
  for (let at = 0; at < n; at++) high[list[at]] = top[list[at]] - floor[list[at]];
}

// All ruins of the town on one lattice, so that rubble of neighbouring houses is one heap and not two skins in each other.
export function createRubble(buildings, terrain) {
  const houses = buildings.filter(isRuin);
  if (!houses.length) throw new Error('No house is a ruin: call createRubble after writeBuildings or fateOf has set b.fate.');
  if (typeof terrain !== 'function') throw new Error('createRubble needs the height of the ground after the strike: pass (x, z) => surfaceAt(x, z, 60) of blast/crater.js.');
  const x0 = Math.floor((Math.min(...houses.map((b) => b.x0)) - SPILL - 1) / PITCH) * PITCH;
  const z0 = Math.floor((Math.min(...houses.map((b) => b.z0)) - SPILL - 1) / PITCH) * PITCH;
  const nx = Math.ceil((Math.max(...houses.map((b) => b.x1)) + SPILL + 1 - x0) / PITCH) + 1;
  const nz = Math.ceil((Math.max(...houses.map((b) => b.z1)) + SPILL + 1 - z0) / PITCH) + 1;
  const high = new Float32Array(nx * nz);
  const owner = new Int16Array(nx * nz).fill(-1);
  const floor = new Float32Array(nx * nz).fill(-1e4);
  const nodes = (b, out, visit) => {
    const [i0, i1] = [Math.max(0, Math.ceil((b.x0 - out - x0) / PITCH)), Math.min(nx - 1, Math.floor((b.x1 + out - x0) / PITCH))];
    const [j0, j1] = [Math.max(0, Math.ceil((b.z0 - out - z0) / PITCH)), Math.min(nz - 1, Math.floor((b.z1 + out - z0) / PITCH))];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(j * nx + i, x0 + i * PITCH, z0 + j * PITCH);
  };
  houses.forEach((b, index) => {
    const of = rubbleOf(b, b.fate);
    nodes(b, SPILL, (k, x, z) => {
      const h = of(x, z);
      if (h > high[k]) {
        high[k] = h;
        owner[k] = index;
      }
    });
    // Rooms have a floor of their own over the terrain, and rubble under it would not be seen.
    if (b.hall) nodes(b, 0, (k) => { floor[k] = b.ground + FLOOR_UP; });
  });

  const lattice = { x0, z0, nx, nz, high };
  const known = new Float32Array(nx * nz).fill(NaN);
  const groundAt = (k) => {
    const got = known[k];
    if (got === got) return got;
    const i = k % nx;
    return (known[k] = Math.max(terrain(x0 + i * PITCH, z0 + ((k - i) / nx) * PITCH), floor[k]));
  };
  holdSlope(lattice, groundAt, standingEdges(buildings, lattice));
  // After the slope, which is held on the regular lattice. A moved node would carry the ground of its old place with it.
  const { moveX, moveZ, cut, taken, bent, locate } = bendToWalls({ ...lattice, pitch: PITCH }, wallsOf(buildings), BARS);
  for (let k = 0; k < taken.length; k++) {
    if (!taken[k]) continue;
    const i = k % nx;
    known[k] = Math.max(terrain(x0 + i * PITCH + moveX[k], z0 + ((k - i) / nx) * PITCH + moveZ[k]), floor[k]);
  }
  const tops = new Float32Array(nx * nz).fill(NaN);
  const topAt = (k) => {
    const got = tops[k];
    return got === got ? got : (tops[k] = groundAt(k) + high[k]);
  };

  // Read the way the skin is drawn, two triangles to a cell, so that whatever lies on it lies on what is seen.
  function across(x, z, read) {
    const u = (x - x0) / PITCH;
    const v = (z - z0) / PITCH;
    if (!(u >= 0 && v >= 0 && u < nx - 1 && v < nz - 1)) return null;
    const i = u | 0;
    const j = v | 0;
    const s = u - i;
    const t = v - j;
    const k = j * nx + i;
    if (bent[k]) {
      const f = locate(x, z, i, j);
      const a = read(f.a);
      return a + (read(f.b) - a) * f.s + (read(f.c) - a) * f.t;
    }
    if (s + t <= 1) {
      const a = read(k);
      return a + (read(k + 1) - a) * s + (read(k + nx) - a) * t;
    }
    const d = read(k + nx + 1);
    return d + (read(k + nx) - d) * (1 - s) + (read(k + 1) - d) * (1 - t);
  }

  // Not through across(), because every corner of every piece asks for this.
  const top = (x, z) => {
    const u = (x - x0) / PITCH, v = (z - z0) / PITCH;
    if (!(u >= 0 && v >= 0 && u < nx - 1 && v < nz - 1)) return terrain(x, z);
    const i = u | 0, j = v | 0;
    const s = u - i, t = v - j;
    const k = j * nx + i;
    if (bent[k]) {
      const f = locate(x, z, i, j);
      const a = topAt(f.a);
      return a + (topAt(f.b) - a) * f.s + (topAt(f.c) - a) * f.t;
    }
    if (s + t <= 1) {
      const a = topAt(k);
      return a + (topAt(k + 1) - a) * s + (topAt(k + nx) - a) * t;
    }
    const d = topAt(k + nx + 1);
    return d + (topAt(k + nx) - d) * (1 - s) + (topAt(k + 1) - d) * (1 - t);
  };

  const readHigh = (k) => high[k];
  const beside = (x, z) => bent[((z - z0) / PITCH | 0) * nx + ((x - x0) / PITCH | 0)] === 1;
  const heightAt = (x, z) => across(x, z, readHigh) ?? 0;
  const ownerAt = (x, z) => {
    const [i, j] = [Math.round((x - x0) / PITCH), Math.round((z - z0) / PITCH)];
    return i >= 0 && j >= 0 && i < nx && j < nz ? owner[j * nx + i] : -1;
  };
  let times = null;
  const lifted = (x, z, since) => {
    if (!times) throw new Error('The rubble has no times to grow by: call rubble.grow(skinTimes(rubble, pieces.list, paths)) of damage/pouring.js first.');
    return across(x, z, (k) => high[k] * smooth(times.start[k], times.start[k] + times.span[k], since)) ?? 0;
  };
  return {
    houses, x0, z0, nx, nz, high, owner, heightAt, ownerAt, moveX, moveZ, cut, beside,
    node: (i, j) => topAt(j * nx + i),
    ground: (x, z) => across(x, z, groundAt) ?? terrain(x, z),
    top,
    grow(made) { times = made; },
    // Not the full height, or the eye would be held up by rubble that has not come down yet.
    liftAt: (x, z, since) => (since < 0 ? 0 : lifted(x, z, since)),
  };
}
