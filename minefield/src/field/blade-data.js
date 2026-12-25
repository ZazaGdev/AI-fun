import { createRandom } from '../rules/random.js';
import { PIT, SQUARES, centreOf } from './layout.js';
import { clamp, mix, noise, smooth, wave } from './noise.js';
import { HALF_SOD, rimDistance, topAt } from './sod-shape.js';

// Linear colours, taken from photographs of mown and of wild grass in evening sun.
const OLIVE = [0.094, 0.115, 0.034];
const FRESH = [0.135, 0.17, 0.032];
const DEEP = [0.05, 0.082, 0.028];
const YELLOW = [0.19, 0.185, 0.04];
const STRAW = [0.34, 0.26, 0.115];
const DEAD = [0.19, 0.13, 0.062];

const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const scaled = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

export function grassColour(x, z, random, straw = 1 / 6) {
  const patch = noise(x * 1.7, z * 1.7, 71) * 0.65 + noise(x * 5.3, z * 5.3, 72) * 0.35;
  const dry = noise(x * 0.9 + 3, z * 0.9 - 8, 73);
  if (random() < straw * (0.35 + dry * 1.3)) return scaled(blend(STRAW, DEAD, random()), 0.7 + random() * 0.5);
  let colour = blend(DEEP, OLIVE, smooth(0.2, 0.55, patch));
  colour = blend(colour, FRESH, smooth(0.5, 0.75, patch) * random());
  colour = blend(colour, YELLOW, smooth(0.55, 0.85, dry) * random());
  return scaled(colour, 0.75 + random() * 0.5);
}

export function fieldBlades() {
  const out = [];
  for (let square = 0; square < SQUARES; square++) {
    const random = createRandom(900 + square);
    const [cx, cz] = centreOf(square);
    const tufts = 19;
    const vigour = 0.88 + random() * 0.24;
    const tone = 0.9 + random() * 0.2;
    for (let i = 0; i < tufts; i++) {
      for (let j = 0; j < tufts; j++) {
        const tx = ((i + 0.1 + random() * 0.8) / tufts - 0.5) * 2 * HALF_SOD;
        const tz = ((j + 0.1 + random() * 0.8) / tufts - 0.5) * 2 * HALF_SOD;
        const turn = random() * Math.PI * 2;
        const lean = 0.15 + random() * 0.55;
        const size = (0.024 + random() * 0.018) * vigour * (0.82 + 0.36 * noise((cx + tx) * 7, (cz + tz) * 7, 74));
        const count = 5 + Math.floor(random() * 8);
        for (let k = 0; k < count; k++) {
          const x = tx + (random() - 0.5) * 0.018;
          const z = tz + (random() - 0.5) * 0.018;
          const rim = rimDistance(x, z);
          if (rim < 0.004) continue;
          const edge = clamp(rim / 0.03, 0, 1);
          let lx = Math.cos(turn) * lean + (random() - 0.5) * 0.6;
          let lz = Math.sin(turn) * lean + (random() - 0.5) * 0.6;
          if (edge < 1) {
            const far = Math.hypot(x, z) || 1;
            lx = mix(-(x / far) * 0.6, lx, edge);
            lz = mix(-(z / far) * 0.6, lz, edge);
          }
          const length = size * (0.7 + random() * 0.6) * (0.6 + 0.4 * edge);
          const colour = scaled(grassColour(cx + x, cz + z, random), tone);
          out.push(
            x, topAt(square, x, z) - 0.002, z, length,
            lx, lz, random() * random() * 1.3, 0.003 + random() * 0.0028,
            colour[0], colour[1], colour[2], square,
            random() * Math.PI * 2, random(), 0.35 + random() * 0.3, -1,
          );
        }
      }
    }
  }
  return new Float32Array(out);
}

export function thatch() {
  const out = [];
  for (let square = 0; square < SQUARES; square++) {
    const random = createRandom(1500 + square);
    for (let k = 0; k < 850; k++) {
      const x = (random() - 0.5) * 2 * (HALF_SOD - 0.008);
      const z = (random() - 0.5) * 2 * (HALF_SOD - 0.008);
      if (rimDistance(x, z) < 0.006) continue;
      const turn = random() * Math.PI * 2;
      const length = 0.008 + random() * 0.022;
      const pale = 0.45 + random() * 0.75;
      const green = random() < 0.55;
      out.push(
        x, topAt(square, x, z) + random() * 0.004, z, length,
        Math.cos(turn) * 1.5, Math.sin(turn) * 1.5, 1.1 + random() * 0.9, green ? 0.0024 + random() * 0.0028 : 0.0009 + random() * 0.0014,
        (green ? 0.1 : 0.27) * pale, (green ? 0.145 : 0.2) * pale, (green ? 0.03 : 0.085) * pale, square,
        random() * Math.PI * 2, random(), 0.9, -1,
      );
    }
  }
  return new Float32Array(out);
}

export function sodRoots() {
  const out = [];
  for (let square = 0; square < SQUARES; square++) {
    const random = createRandom(2100 + square);
    for (let k = 0; k < 90; k++) {
      const under = k < 30;
      const side = Math.floor(random() * 4);
      const along = (random() - 0.5) * 2 * (HALF_SOD - 0.035);
      const out1 = HALF_SOD - 0.012;
      const x = under ? (random() - 0.5) * 0.46 : [out1, -out1, along, along][side];
      const z = under ? (random() - 0.5) * 0.46 : [along, along, out1, -out1][side];
      const y = under ? -0.044 : 0.03 - random() * 0.075;
      const nx = under ? (random() - 0.5) * 1.5 : [1, -1, 0, 0][side] * 0.7 + (random() - 0.5);
      const nz = under ? (random() - 0.5) * 1.5 : [0, 0, 1, -1][side] * 0.7 + (random() - 0.5);
      const pale = 0.5 + random() * 0.8;
      out.push(
        x, y, z, 0.01 + random() * random() * 0.045,
        nx, nz, 1.3 + random() * 0.9, 0.0005 + random() * 0.0008,
        0.17 * pale, 0.115 * pale, 0.062 * pale, square,
        random() * Math.PI * 2, random(), 1, -1,
      );
    }
  }
  return new Float32Array(out);
}

export function soilRootData(soilHeight) {
  const random = createRandom(3300);
  const out = [];
  for (let k = 0; k < 2600; k++) {
    const square = Math.floor(random() * SQUARES);
    const [cx, cz] = centreOf(square);
    const x = cx + (random() - 0.5) * 0.54;
    const z = cz + (random() - 0.5) * 0.54;
    const turn = random() * Math.PI * 2;
    const straw = random() < 0.2;
    const pale = 0.45 + random() * 0.8;
    out.push(
      x, soilHeight(x, z) + 0.001, z, 0.008 + random() * (straw ? 0.05 : 0.026),
      Math.cos(turn) * 1.6, Math.sin(turn) * 1.6, 1.55 + random() * 0.5, straw ? 0.0018 : 0.0006 + random() * 0.0006,
      (straw ? 0.3 : 0.16) * pale, (straw ? 0.22 : 0.1) * pale, (straw ? 0.1 : 0.052) * pale, -2 - square,
      random() * Math.PI * 2, random(), 1, -1,
    );
  }
  return new Float32Array(out);
}

const RINGS = [
  { from: 0, to: 1.3, density: 3200, pieces: 5, width: 1.15, casts: true },
  { from: 1.3, to: 3, density: 2100, pieces: 4, width: 1.4, casts: true },
  { from: 3, to: 14, density: 800, pieces: 3, width: 2.4, casts: false },
];
const TILE = 2.6;

const outside = (x, z) => Math.hypot(Math.max(Math.abs(x) - PIT, 0), Math.max(Math.abs(z) - PIT, 0));
const inPit = (x, z) => Math.abs(x) < PIT + 0.012 && Math.abs(z) < PIT + 0.012;

export function heightLimit(x, z) {
  const away = outside(x, z);
  const front = z > PIT ? smooth(0.25, 1.5, z - PIT) : 1;
  return mix(0.42, 1, smooth(0.02, 0.6, away)) * mix(0.55, 1, front);
}

export function meadowHeight(x, z) {
  const patch = noise(x * 1.1, z * 1.1, 75);
  const tall = smooth(0.6, 0.85, noise(x * 2.3 + 9, z * 2.3, 76));
  return (0.07 + patch * 0.09 + tall * 0.08) * heightLimit(x, z);
}

export function meadowTiles(slotUnder) {
  const tiles = [];
  RINGS.forEach((ring, level) => {
    const reach = PIT + ring.to;
    const cells = Math.ceil((2 * reach) / TILE);
    const size = (2 * reach) / cells;
    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < cells; j++) {
        const random = createRandom(5000 + level * 1000 + i * 37 + j);
        const x0 = -reach + i * size;
        const z0 = -reach + j * size;
        const out = [];
        const tries = Math.round((size * size * ring.density) / 8);
        for (let k = 0; k < tries; k++) {
          const tx = x0 + random() * size;
          const tz = z0 + random() * size;
          const away = Math.max(Math.abs(tx), Math.abs(tz)) - PIT;
          if (away < ring.from || away >= ring.to) continue;
          if (level === 2 && random() > (1 - smooth(3, 13.5, away)) * 0.92 + 0.02) continue;
          const bare = noise(tx * 2.9, tz * 2.9, 77);
          if (bare < 0.2 && random() < 0.7) continue;
          const turn = random() * Math.PI * 2;
          const lean = 0.1 + random() * 0.5;
          const size1 = meadowHeight(tx, tz) * (0.65 + random() * 0.55);
          for (let b = 0; b < 8; b++) {
            const x = tx + (random() - 0.5) * 0.055;
            const z = tz + (random() - 0.5) * 0.055;
            if (inPit(x, z)) continue;
            let lx = Math.cos(turn) * lean + (random() - 0.5) * 0.9;
            let lz = Math.sin(turn) * lean + (random() - 0.5) * 0.9;
            // Turned away at the pit's edge, so that no tall blade hangs over the outer squares.
            if (outside(x, z) < 0.14) {
              if (Math.abs(x) > PIT) lx = Math.abs(lx) * Math.sign(x);
              if (Math.abs(z) > PIT) lz = Math.abs(lz) * Math.sign(z);
            }
            const length = size1 * (0.6 + random() * 0.75) * (level === 2 ? 1.15 : 1);
            const colour = grassColour(x, z, random, 0.14);
            const width = (0.0028 + random() * random() * 0.0052) * ring.width;
            out.push(
              x, -0.004 + wave(x * 3, z * 3, 78) * 0.004, z, length,
              lx, lz, random() * 0.75, width,
              colour[0], colour[1], colour[2], -1,
              random() * Math.PI * 2, random(), random() * 0.35, slotUnder(x, z),
            );
          }
        }
        if (out.length) tiles.push({ data: new Float32Array(out), pieces: ring.pieces, casts: ring.casts, centre: [x0 + size / 2, 0.1, z0 + size / 2], radius: size * 0.75 + 0.3 });
      }
    }
  });
  return tiles;
}
