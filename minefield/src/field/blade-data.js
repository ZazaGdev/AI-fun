import { createRandom } from '../rules/random.js';
import { PIT, SQUARES, centreOf } from './layout.js';
import { clamp, mix, noise, smooth, wave } from './noise.js';
import { HALF_SOD, rimDistance, topAt, warp } from './sod-shape.js';
import { grassColour, scaled, turfAt, turfOfSquare } from './turf.js';

const OVERHANG = 0.012;

export function fieldBlades() {
  const out = [];
  for (let square = 0; square < SQUARES; square++) {
    const random = createRandom(900 + square);
    const tufts = 22;
    for (let i = 0; i < tufts; i++) {
      for (let j = 0; j < tufts; j++) {
        const tx = clamp(((i - 0.2 + random() * 1.4) / tufts - 0.5) * 2 * HALF_SOD, -HALF_SOD + 0.003, HALF_SOD - 0.003);
        const tz = clamp(((j - 0.2 + random() * 1.4) / tufts - 0.5) * 2 * HALF_SOD, -HALF_SOD + 0.003, HALF_SOD - 0.003);
        const turf = turfOfSquare(square, tx, tz);
        if (turf.bare > 0.5 && random() < 0.93) continue;
        if (turf.thin < 0.31 && random() < 0.85) continue;
        const long = random() < 0.125;
        const size = long ? 0.048 + random() * 0.022 : (0.018 + random() * 0.02) * (0.82 + 0.42 * turf.tall);
        const turn = random() * Math.PI * 2;
        const lean = 0.15 + random() * 0.6 + (long ? 0.15 : 0);
        const count = long ? 4 + Math.floor(random() * 6) : 5 + Math.floor(random() * 8);
        for (let k = 0; k < count; k++) {
          const x = tx + (random() - 0.5) * 0.02;
          const z = tz + (random() - 0.5) * 0.02;
          const rim = rimDistance(square, x, z);
          if (rim < -0.001) continue;
          const length = size * (0.65 + random() * 0.6) * (1 - turf.bare * 0.55) * (0.72 + 0.28 * clamp(rim / 0.035, 0, 1));
          let lx = Math.cos(turn) * lean + (random() - 0.5) * 0.7;
          let lz = Math.sin(turn) * lean + (random() - 0.5) * 0.7;
          const outX = Math.abs(x) > Math.abs(z) ? Math.sign(x) : 0;
          const outZ = outX ? 0 : Math.sign(z);
          const reach = length * Math.hypot(lx, lz) * 1.2;
          if (rim < 0.06 && lx * outX + lz * outZ > 0 && reach > rim + OVERHANG) {
            const keep = (rim + OVERHANG) / reach;
            lx *= keep;
            lz *= keep;
          }
          const colour = scaled(grassColour(turf, random, 1 / 7), turf.sod);
          const [wx, wz] = warp(square, x, z);
          out.push(
            wx, topAt(square, x, z) - 0.002, wz, length,
            lx, lz, random() * random() * (long ? 1.7 : 1.3), 0.0022 + random() * 0.0024,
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
    for (let k = 0; k < 1500; k++) {
      const x = (random() - 0.5) * 2 * HALF_SOD;
      const z = (random() - 0.5) * 2 * HALF_SOD;
      if (rimDistance(square, x, z) < 0.008) continue;
      const turf = turfOfSquare(square, x, z);
      if (turf.thin > 0.55 && random() < 0.35) continue;
      if (turf.bare > 0.5 && random() < 0.85) continue;
      const turn = random() * Math.PI * 2;
      const length = 0.008 + random() * 0.022;
      const pale = (0.35 + random() * 0.6) * turf.light * turf.sod;
      const green = random() < 0.72 - turf.dry * 0.5;
      const [wx, wz] = warp(square, x, z);
      out.push(
        wx, topAt(square, x, z) + random() * 0.004, wz, length,
        Math.cos(turn) * 1.5, Math.sin(turn) * 1.5, 1.1 + random() * 0.9, green ? 0.0024 + random() * 0.0028 : 0.0009 + random() * 0.0014,
        (green ? 0.07 : 0.22) * pale, (green ? 0.105 : 0.16) * pale, (green ? 0.022 : 0.066) * pale, square,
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
    for (let k = 0; k < 150; k++) {
      const under = k < 90;
      const side = Math.floor(random() * 4);
      const along = (random() - 0.5) * 2 * (HALF_SOD - 0.035);
      const out1 = HALF_SOD - 0.012;
      const x = under ? (random() - 0.5) * 0.48 : [out1, -out1, along, along][side];
      const z = under ? (random() - 0.5) * 0.48 : [along, along, out1, -out1][side];
      const y = under ? -0.05 - random() * 0.012 : 0.03 - random() * 0.075;
      const turn = random() * Math.PI * 2;
      const nx = under ? Math.cos(turn) * 4.5 : [1, -1, 0, 0][side] * 0.7 + (random() - 0.5);
      const nz = under ? Math.sin(turn) * 4.5 : [0, 0, 1, -1][side] * 0.7 + (random() - 0.5);
      const pale = 0.5 + random() * 0.8;
      const [wx, wz] = warp(square, x, z);
      out.push(
        // Short and leaning far, because that lays a thread along the underside; negative, so that what rise is left hangs.
        wx, y, wz, (under ? -(0.004 + random() * 0.009) : 0.01 + random() * random() * 0.045),
        nx, nz, under ? 0.7 + random() * 0.7 : 1.3 + random() * 0.9, (under ? 0.0008 : 0.0005) + random() * 0.0008,
        0.19 * pale, 0.135 * pale, 0.074 * pale, square,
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
      (straw ? 0.14 : 0.062) * pale, (straw ? 0.115 : 0.049) * pale, (straw ? 0.068 : 0.034) * pale, -2 - square,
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

export function litter(slotUnder) {
  const random = createRandom(4700);
  const reach = PIT + 3.5;
  const out = [];
  const tries = Math.round(4 * reach * reach * 750);
  for (let k = 0; k < tries; k++) {
    const x = (random() - 0.5) * 2 * reach;
    const z = (random() - 0.5) * 2 * reach;
    if (Math.abs(x) < PIT + 0.015 && Math.abs(z) < PIT + 0.015) continue;
    const turf = turfAt(x, z);
    const turn = random() * Math.PI * 2;
    const pale = (0.4 + random() * 0.75) * turf.light;
    const green = random() < 0.35 - turf.dry * 0.25;
    out.push(
      x, random() * 0.012, z, 0.014 + random() * random() * 0.06,
      Math.cos(turn) * 1.5, Math.sin(turn) * 1.5, 1.2 + random() * 0.8, green ? 0.003 + random() * 0.003 : 0.0012 + random() * 0.002,
      (green ? 0.085 : 0.27) * pale, (green ? 0.12 : 0.185) * pale, (green ? 0.026 : 0.072) * pale, -1,
      random() * Math.PI * 2, random(), 0.85, slotUnder(x, z),
    );
  }
  return new Float32Array(out);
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
          // A thin patch gets short grass and not none, and the rim round the field is trodden.
          const short = noise(tx * 2.9, tz * 2.9, 77) < 0.27;
          if (outside(tx, tz) < 0.2 && random() < 0.3) continue;
          const turn = random() * Math.PI * 2;
          const lean = 0.1 + random() * 0.5;
          const size1 = meadowHeight(tx, tz) * (0.65 + random() * 0.55) * (short ? 0.42 : 1);
          const turf = turfAt(tx, tz);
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
            const colour = grassColour(turf, random, 0.14);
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
