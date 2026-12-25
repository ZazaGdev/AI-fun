import { BED, coverAt, fromBed, groundHeight, riverAt, trailAt, underWater } from './ground-height.js';
import { KINDS } from './layout.js';
import { hash2, noise2, randomFrom, smooth } from './noise.js';
import { LENGTH, offWay, placeBeside, sAt } from './path.js';

export const STRIDE = 16;
const NEAR_HALF = 1.9;
export const HALF_WIDTH = 4;
export const PIECE = 2.4;

const GREENS = [
  [0.105, 0.135, 0.018], [0.05, 0.095, 0.014], [0.022, 0.05, 0.014], [0.082, 0.11, 0.022], [0.082, 0.058, 0.018],
];
const LITTER = [[0.085, 0.038, 0.014], [0.045, 0.025, 0.013], [0.13, 0.08, 0.034]];

function shuffled(out, random) {
  const data = new Float32Array(out);
  const count = data.length / STRIDE;
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const made = new Float32Array(data.length);
  order.forEach((from, to) => made.set(data.subarray(from * STRIDE, (from + 1) * STRIDE), to * STRIDE));
  return made;
}

function grower(out, random) {
  const push = (root, length, dir, width, color, lie) => {
    const seed = random();
    const bed = 1 - smooth(0.7, 1.8, Math.hypot(root[0], root[2] + 0.4));
    // Short and nearly bare by the bed, because from a hand away needles read as straw and long moss as grass.
    if (lie && seed < bed * 0.93) return;
    const short = 1 - bed * 0.45;
    out.push(root[0], root[1], root[2], length * short, dir[0], dir[1], dir[2], width * short, color[0], color[1], color[2], lie, seed, 0, 0, 0);
  };
  const greenAt = (x, z) => {
    const hue = noise2(x * 4, z * 4, 58) * 1.7 + noise2(x * 13, z * 13, 59) + (random() - 0.5) * 0.7;
    // The last green is a dead brown, which would read as earth in the cushion of the bed.
    const most = GREENS.length - (fromBed(x, z) < CUSHION_REACH ? 2 : 1);
    return GREENS[Math.min(most, Math.max(0, Math.floor((hue + 1.1) * 2.3)))];
  };
  return {
    tuft(x, y, z, size, strands, width, up = [0, 1, 0]) {
      const green = greenAt(x, z);
      const shade = 0.75 + random() * 0.6;
      const color = [green[0] * shade, green[1] * shade, green[2] * shade];
      for (let k = 0; k < strands; k++) {
        const turn = random() * Math.PI * 2;
        const lean = 0.2 + random() * 0.9;
        const dx = up[0] + Math.cos(turn) * lean;
        const dz = up[2] + Math.sin(turn) * lean;
        const long = Math.hypot(dx, up[1], dz);
        push([x + (random() - 0.5) * 0.012, y, z + (random() - 0.5) * 0.012], size * (0.7 + random() * 0.6), [dx / long, up[1] / long, dz / long], width * (0.7 + random() * 0.7), color, 0);
      }
    },
    needle(x, y, z) {
      const turn = random() * Math.PI * 2;
      const tone = 0.6 + random() * 0.8;
      const needle = LITTER[Math.floor(random() * LITTER.length)];
      push([x, y, z], 0.014 + random() * 0.028, [Math.cos(turn), (random() - 0.4) * 0.25, Math.sin(turn)], 0.0006 + random() * 0.0007, [needle[0] * tone, needle[1] * tone, needle[2] * tone], 1);
    },
  };
}

// `feet` are points on the flare of the trunks, so that moss covers their joint with the ground.
export function growMoss(things, feet, seed = 7) {
  const random = randomFrom(seed);
  const pieces = [];
  for (let from = 0; from < LENGTH + 1; from += PIECE) {
    const out = [];
    const { tuft, needle } = grower(out, random);
    const somewhere = (lo, hi) => {
      const side = (random() < 0.5 ? -1 : 1) * (lo + random() * (hi - lo));
      return placeBeside(from + random() * PIECE, side);
    };
    const moss = (count, lo, hi, strands, big) => {
      for (let i = 0; i < count; i++) {
        const { x, z } = somewhere(lo, hi);
        const c = coverAt(x, z);
        const lone = hash2(Math.floor(x / 0.03), Math.floor(z / 0.03), 57) < 0.035 && noise2(x * 2, z * 2, 58) > 0.1 && c.trail < 0.5;
        if (riverAt(x, z) > 0.2 || underWater(x, z) || (!lone && random() > c.moss ** 1.3 * (1 - c.stones))) continue;
        const size = [0.012, 0.019, 0.031][Math.floor(random() ** 1.6 * 3)] * (lone ? 1.8 : 0.45 + c.moss * 0.85) * big;
        tuft(x, groundHeight(x, z) - 0.008, z, size, strands, 0.0026 * big * big);
        if (random() < 0.12) needle(x, groundHeight(x, z) + size * 0.8, z);
      }
    };
    moss(32000, 0, NEAR_HALF, 5, 1);
    moss(13000, NEAR_HALF, HALF_WIDTH, 4, 1.6);
    for (let i = 0; i < 24000; i++) {
      const { x, z } = somewhere(0, 2.4);
      if (riverAt(x, z) > 0.2 || underWater(x, z)) continue;
      // Even litter reads as a printed pattern, so it must drift, and no paw sweeps the edges of the trail.
      const edge = 1 - smooth(0.05, 0.3, Math.abs(offWay(x, z) - 0.48));
      const drift = smooth(-0.1, 0.5, noise2(x * 2.4, z * 2.4, 64) + noise2(x * 7, z * 7, 65) * 0.4);
      if (random() > 0.08 + drift * 0.55 + edge * 0.5 - trailAt(x, z) * 0.15) continue;
      needle(x, groundHeight(x, z) + 0.002 + random() * 0.006 + coverAt(x, z).moss * 0.006, z);
    }
    for (const thing of things) {
      const s = sAt(-thing.z);
      const kind = KINDS[thing.kind];
      if (s < from || s >= from + PIECE || offWay(thing.x, thing.z) > 5 || !['rock', 'boulder', 'stump'].includes(thing.kind)) continue;
      const radius = kind.reach * thing.size * 0.42;
      for (let i = 0; i < radius * 1400; i++) {
        const turn = random() * Math.PI * 2;
        const far = radius * (0.7 + random() ** 2 * 0.7);
        const x = thing.x + Math.cos(turn) * far;
        const z = thing.z + Math.sin(turn) * far;
        if (trailAt(x, z) > 0.6) continue;
        if (noise2(x * 9, z * 9, 66) > -0.1) tuft(x, groundHeight(x, z) - 0.006, z, 0.012 + random() * 0.022, 5, 0.0018);
        needle(x, groundHeight(x, z) + 0.008 + random() * 0.012, z);
      }
    }
    for (const foot of feet) {
      const s = sAt(-foot.z);
      if (s < from || s >= from + PIECE) continue;
      if (noise2(foot.x * 11 + foot.y * 17, foot.z * 11, 67) > -0.15) tuft(foot.x, foot.y - 0.004, foot.z, 0.01 + random() * 0.018, 5, 0.0017, foot.up);
      else needle(foot.x, foot.y + 0.004, foot.z);
    }
    pieces.push({ from, data: shuffled(out, random) });
  }
  pieces.push(bedPiece(seed + 1));
  return pieces;
}

const BED_REACH = 2.5;
const CUSHION_REACH = 1.35;

// A piece of its own, because the way has none behind the bed.
function bedPiece(seed) {
  const random = randomFrom(seed);
  const out = [];
  const { tuft, needle } = grower(out, random);
  for (let i = 0; i < 70000; i++) {
    const turn = random() * Math.PI * 2;
    const far = BED_REACH * random() ** 0.7;
    const x = Math.cos(turn) * far;
    const z = -0.3 + Math.sin(turn) * far;
    const clump = noise2(x * 5, z * 5, 68) + noise2(x * 13, z * 13, 69) * 0.5;
    if (random() > 0.55 + clump - smooth(1.5, BED_REACH, far) * 0.8) continue;
    const size = (0.008 + random() ** 2 * 0.016) * (1 + Math.max(0, clump) * 0.6);
    tuft(x, groundHeight(x, z) - 0.004, z, size, 6, 0.0016);
    if (random() < 0.05) needle(x, groundHeight(x, z) + size * 0.6, z);
  }
  // Closed, because any ground seen between the tufts from this close reads as a stain.
  for (let i = 0; i < 42000; i++) {
    const turn = random() * Math.PI * 2;
    const far = CUSHION_REACH * random() ** 0.5;
    const x = BED.x + Math.cos(turn) * far;
    const z = BED.z + Math.sin(turn) * far;
    if (random() < smooth(0.8, CUSHION_REACH, far)) continue;
    tuft(x, groundHeight(x, z) - 0.005, z, 0.01 + random() * 0.008 + Math.max(0, noise2(x * 11, z * 11, 70)) * 0.012, 6, 0.0019);
  }
  return { from: -PIECE, data: shuffled(out, random) };
}

export function tuftsOn(points, from, seed = 77) {
  const random = randomFrom(seed);
  const out = [];
  const { tuft } = grower(out, random);
  for (const { at, up } of points) tuft(at[0], at[1] - 0.006, at[2], 0.014 + random() * 0.03, 5, 0.0032, up);
  return { from, data: shuffled(out, random) };
}
