// Makes the three pictures of fine rubble in public/textures, which the skin of the heaps lays on from three sides.
// Run it again after a change here: node scripts/bake-debris.mjs
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hash2, randomFrom } from '../src/ground/noise.js';

const SIZE = 1024;
const WIDE = 3.2;
const METRE = SIZE / WIDE;
// The next two have to agree with the reading in src/materials/rubble.js.
const MOST_SLOPE = 1.5;
const MOST_TONE = 1.6;
const [MASONRY, PLASTER, TIMBER, MORTAR] = [0, 1, 2, 3];

const wrap = (v) => ((v % SIZE) + SIZE) % SIZE;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Noise that tiles, because the picture is laid side by side with itself.
function tiling(cells, seed) {
  const step = SIZE / cells;
  return (x, y) => {
    const [u, v] = [x / step, y / step];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - i, v - j];
    const [a, b] = [s * s * (3 - 2 * s), t * t * (3 - 2 * t)];
    const at = (p, q) => hash2(((p % cells) + cells) % cells, ((q % cells) + cells) % cells, seed);
    return 2 * (at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b) - 1;
  };
}

const height = new Float32Array(SIZE * SIZE);
const kind = new Uint8Array(SIZE * SIZE).fill(MORTAR);
const tone = new Float32Array(SIZE * SIZE);
const lot = new Float32Array(SIZE * SIZE);
const random = randomFrom(9127);
const between = (a, b) => a + (b - a) * random();

const [coarse, fine, grain] = [tiling(16, 3), tiling(64, 4), tiling(256, 5)];
for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
  const k = y * SIZE + x;
  height[k] = 0.012 * coarse(x, y) + 0.006 * fine(x, y) + 0.0025 * grain(x, y);
  tone[k] = 0.82 + 0.22 * grain(x + 7, y + 3) + 0.12 * fine(x + 31, y);
  lot[k] = hash2(x >> 4, y >> 4, 9);
}

// A convex piece laid on what is there: its top a tilted plane, broken off round the rim and creased once.
function lay({ long, wide, corners, thick, class: stuff, sharp, courses = false }) {
  const [cx, cy] = [random() * SIZE, random() * SIZE];
  const angle = random() * Math.PI * 2;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const ring = Array.from({ length: corners }, (_, i) => {
    const t = ((i + 0.5 + (random() - 0.5) * (sharp || courses ? 0.8 : 0.16)) / corners) * Math.PI * 2;
    const far = sharp || courses ? between(0.36, 0.62) : Math.SQRT1_2 * between(0.94, 1.06);
    const [a, b] = [Math.cos(t) * far * long * METRE, Math.sin(t) * far * wide * METRE];
    return [a * c - b * s, a * s + b * c];
  });
  const edges = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const span = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [-(q[1] - p[1]) / span, (q[0] - p[0]) / span, p];
  });
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const under = [[0, 0], ...ring.map(([a, b]) => [a * 0.6, b * 0.6])].map(([a, b]) => height[wrap(Math.round(cy + b)) * SIZE + wrap(Math.round(cx + a))]);
  // Between the middle and the highest of what is under it, as a stiff piece rests on the few points it touches.
  const rest = under.reduce((sum, h) => sum + h, 0) / under.length * 0.45 + Math.max(...under) * 0.55 + thick;
  // Metres of rise to a metre along, each piece its own way.
  const [gx, gy] = [(random() - 0.5) * 0.75, (random() - 0.5) * 0.75];
  const creased = random() * Math.PI * 2;
  const [kx, ky, fold, at] = [Math.cos(creased), Math.sin(creased), sharp ? between(0.2, 0.9) : 0, between(-0.2, 0.25) * Math.min(long, wide) * METRE];
  const bevel = between(0.5, 1.6) * (sharp ? 1 : 0.55);
  const rim = Math.min(thick, 0.016) * METRE;
  const own = random();
  const bright = between(0.82, 1.18);
  // A broken stone falls away to each side at another angle. Flat on top up to the rim it reads as a flake of slate.
  const steep = edges.map(() => (sharp ? between(0.5, 2.4) : 0));
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      let inside = Infinity, side = Infinity;
      for (let e = 0; e < edges.length; e++) {
        const [nx, ny, p] = edges[e];
        const d = nx * (x - p[0]) + ny * (y - p[1]);
        if (d < inside) inside = d;
        if (inside < 0) break;
        if (d * steep[e] < side) side = d * steep[e];
      }
      if (inside < 0) continue;
      const [px, py] = [wrap(Math.round(cx + x)), wrap(Math.round(cy + y))];
      const k = py * SIZE + px;
      const edge = clamp(1 - inside / rim, 0, 1);
      const flat = rest + (gx * x + gy * y) / METRE - (Math.max(0, kx * x + ky * y - at) / METRE) * fold - (edge * bevel * rim) / METRE;
      // In the sizes of real brickwork, or a lump does not agree with the single bricks beside it.
      const [u, v] = [(x * c + y * s) / METRE, (y * c - x * s) / METRE];
      const course = Math.floor(v / 0.075);
      const joint = courses && (v - course * 0.075 < 0.014 || (((u + (course & 1) * 0.125) % 0.25) + 0.25) % 0.25 < 0.014);
      const h = (sharp ? Math.min(flat, rest - thick * 0.8 + side / METRE) : flat) - (joint ? 0.005 : 0)
        + 0.0009 * grain(px, py) + 0.003 * fine(px + 11, py + 5) * (sharp ? 1 : 0.3);
      if (h <= height[k]) continue;
      height[k] = h;
      kind[k] = joint ? MORTAR : stuff;
      // One number to a brick, or a lump of wall is all one colour.
      lot[k] = courses ? hash2(course + 40, Math.floor((u + (course & 1) * 0.125) / 0.25) + 40, 11) : own;
      tone[k] = bright * (1 + 0.14 * grain(px + 101, py + 57) + 0.1 * fine(px + 3, py + 77) + (edge > 0.55 || joint ? 0.1 : 0));
    }
  }
}

const chunk = (low, high, stuff) => {
  const long = between(low, high);
  lay({ long, wide: long * between(0.55, 0.95), corners: 4 + Math.floor(random() * 4), thick: long * between(0.22, 0.48), class: stuff(), sharp: true });
};
const mixed = () => {
  const roll = random();
  return roll < 0.34 ? MASONRY : roll < 0.5 ? PLASTER : MORTAR;
};
const brick = (long) => lay({ long, wide: 0.112, corners: 4, thick: 0.048, class: MASONRY, sharp: false });
// A lump of wall that held together. Without a few of these the heap reads as split slate and not as brickwork.
const wall = () => {
  const long = between(0.27, 0.46);
  lay({ long, wide: long * between(0.55, 0.85), corners: 6, thick: between(0.07, 0.1), class: MASONRY, sharp: false, courses: true });
};

// Each size comes in between the others and not after them, so that no one size lies on top of all.
const work = [];
const add = (count, make) => { for (let i = 0; i < count; i++) work.push([random(), make]); };
add(4300, () => chunk(0.022, 0.05, mixed));
add(1500, () => chunk(0.05, 0.12, mixed));
add(420, () => chunk(0.13, 0.25, mixed));
add(85, () => chunk(0.26, 0.44,() => (random() < 0.5 ? PLASTER : mixed())));
add(300, () => brick(0.235));
add(300, () => brick(between(0.09, 0.14)));
add(30, wall);
add(16, () => lay({ long: between(0.3, 0.75), wide: between(0.022, 0.045), corners: 4, thick: 0.016, class: TIMBER, sharp: false }));
add(110, () => lay({ long: between(0.07, 0.22), wide: between(0.012, 0.028), corners: 4, thick: 0.007, class: TIMBER, sharp: false }));
for (const [, make] of work.sort((a, b) => a[0] - b[0])) make();
// Grit and crumbs fell last and lie in every hollow and on every piece.
for (let i = 0; i < 9000; i++) {
  const long = between(0.008, 0.022);
  lay({ long, wide: long * between(0.6, 1), corners: 4, thick: long * 0.3, class: random() < 0.2 ? MASONRY : MORTAR, sharp: true });
}

function blurred(radius) {
  const pass = (from, along) => {
    const out = new Float32Array(SIZE * SIZE);
    for (let line = 0; line < SIZE; line++) {
      const at = (i) => from[along ? line * SIZE + wrap(i) : wrap(i) * SIZE + line];
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < SIZE; i++) {
        out[along ? line * SIZE + i : i * SIZE + line] = sum / (2 * radius + 1);
        sum += at(i + radius + 1) - at(i - radius);
      }
    }
    return out;
  };
  return pass(pass(height, true), false);
}

const [near, mid, far] = [blurred(4), blurred(13), blurred(40)];
let [least, most] = [Infinity, -Infinity];
for (const h of height) [least, most] = [Math.min(least, h), Math.max(most, h)];

const byte = (v) => clamp(Math.round(v * 255), 0, 255);
const [kinds, slopes, heights] = [0, 1, 2].map(() => new Uint8Array(SIZE * SIZE * 3));
// Smoothed first: the grain of one pixel would cost most of the file and only glitter.
const smoothed = blurred(1);
const at = (x, y) => smoothed[wrap(y) * SIZE + wrap(x)];
for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
  const k = y * SIZE + x;
  for (let c = 0; c < 3; c++) kinds[k * 3 + c] = kind[k] === c ? 255 : 0;
  // Sharp steps are far steeper than any slope, and would turn their normals flat.
  const slope = (d) => clamp(d * METRE * 0.5, -MOST_SLOPE, MOST_SLOPE);
  slopes[k * 3] = byte(0.5 + slope(at(x + 1, y) - at(x - 1, y)) / (2 * MOST_SLOPE));
  slopes[k * 3 + 1] = byte(0.5 + slope(at(x, y + 1) - at(x, y - 1)) / (2 * MOST_SLOPE));
  slopes[k * 3 + 2] = byte(tone[k] / MOST_TONE);
  const hollow = (mean, deep) => clamp((mean[k] - height[k]) / deep, 0, 1);
  const open = 1 - clamp(hollow(near, 0.009) * 0.42 + hollow(mid, 0.02) * 0.36 + hollow(far, 0.045) * 0.3, 0, 0.93);
  heights[k * 3] = byte((height[k] - least) / (most - least));
  heights[k * 3 + 1] = byte(open);
  heights[k * 3 + 2] = byte(lot[k]);
}

const folder = fileURLToPath(new URL('../public/textures/', import.meta.url));
let total = 0;
for (const [name, data, quality] of [['debris_kind', kinds, 32], ['debris_slope', slopes, 44], ['debris_height', heights, 40]]) {
  const file = `${folder}${name}.avif`;
  try {
    // Kept as red, green and blue: turned into brightness and colour, the three numbers would leak into each other.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${SIZE}x${SIZE}`, '-i', '-', '-frames:v', '1',
      '-c:v', 'libaom-av1', '-still-picture', '1', '-pix_fmt', 'gbrp', '-crf', String(quality), '-b:v', '0', '-cpu-used', '3', file], { input: data });
  } catch (error) {
    throw new Error(`ffmpeg could not write ${file}: install an ffmpeg with libaom-av1 and put it on the PATH (${error.message}).`);
  }
  const bytes = statSync(file).size;
  total += bytes;
  console.log(`${name}.avif ${Math.round(bytes / 1024)} KB`);
}
console.log(`together ${Math.round(total / 1024)} KB, at most 700`);
if (total > 700 * 1024) throw new Error('The pictures are too large: raise the crf numbers in scripts/bake-debris.mjs.');
