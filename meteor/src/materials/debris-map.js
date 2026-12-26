import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three/webgpu';
import { noise2, randomFrom } from '../ground/noise.js';

export const DEBRIS_WIDE = 3.2;
const SIZE = 768;
const PITCH = DEBRIS_WIDE / SIZE;
const CLASSES = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];
const KINDS = [
  { share: 0.16, class: 0, long: [0.19, 0.24], wide: [0.095, 0.115], corners: 4, rise: 0.035 },
  { share: 0.3, class: 0, long: [0.035, 0.14], wide: [0.03, 0.1], corners: 5, rise: 0.03 },
  { share: 0.16, class: 1, long: [0.07, 0.3], wide: [0.05, 0.2], corners: 6, rise: 0.015 },
  { share: 0.05, class: 2, long: [0.3, 0.85], wide: [0.03, 0.075], corners: 4, rise: 0.03 },
  { share: 0.33, class: 3, long: [0.03, 0.2], wide: [0.025, 0.14], corners: 6, rise: 0.025 },
];

function bake() {
  const random = randomFrom(9127);
  const height = new Float32Array(SIZE * SIZE);
  const kind = new Uint8Array(SIZE * SIZE).fill(3);
  const tone = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const [u, v] = [i / SIZE, j / SIZE];
    height[j * SIZE + i] = 0.012 * noise2(u * 24, v * 24, 3) + 0.006 * noise2(u * 96, v * 96, 4);
    tone[j * SIZE + i] = 1 + 0.18 * noise2(u * 64, v * 64, 5);
  }
  const between = ([a, b]) => a + (b - a) * random();
  const count = 2600;
  for (let n = 0; n < count; n++) {
    let roll = random() * KINDS.reduce((sum, k) => sum + k.share, 0);
    const one = KINDS.find((k) => (roll -= k.share) <= 0) ?? KINDS.at(-1);
    const [long, wide] = [between(one.long) / PITCH, between(one.wide) / PITCH];
    const angle = random() * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const [cx, cy] = [random() * SIZE, random() * SIZE];
    const ring = Array.from({ length: one.corners }, (_, k) => {
      const t = ((k + 0.5 + (random() - 0.5) * 0.7) / one.corners) * Math.PI * 2;
      const far = one.corners === 4 ? Math.SQRT1_2 * (0.92 + random() * 0.16) : 0.36 + random() * 0.24;
      const [x, y] = [Math.cos(t) * far * long, Math.sin(t) * far * wide];
      return [cx + x * c - y * s, cy + x * s + y * c];
    });
    // Later ones lie on top, so the whole pile rises as it is laid.
    const level = (n / count) * 0.05 + random() * one.rise;
    const [gx, gy] = [(random() - 0.5) * 0.55 * PITCH, (random() - 0.5) * 0.55 * PITCH];
    const shade = 0.7 + random() * 0.55;
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
      for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
        let inside = true;
        for (let k = 0; k < ring.length && inside; k++) {
          const [p, q] = [ring[k], ring[(k + 1) % ring.length]];
          if ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) < 0) inside = false;
        }
        if (!inside) continue;
        const h = level + gx * (x - cx) + gy * (y - cy);
        const k = (((y % SIZE) + SIZE) % SIZE) * SIZE + (((x % SIZE) + SIZE) % SIZE);
        if (h < height[k]) continue;
        height[k] = h;
        kind[k] = one.class;
        tone[k] = shade;
      }
    }
  }
  return { height, kind, tone };
}

function pictures({ height, kind, tone }) {
  const colors = new Uint8Array(SIZE * SIZE * 4);
  const shapes = new Uint8Array(SIZE * SIZE * 4);
  const at = (i, j) => height[((j + SIZE) % SIZE) * SIZE + ((i + SIZE) % SIZE)];
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  let [least, most] = [Infinity, -Infinity];
  for (const h of height) [least, most] = [Math.min(least, h), Math.max(most, h)];
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const k = j * SIZE + i;
    const [s, p, t] = CLASSES[kind[k]];
    colors.set([s * 255, p * 255, t * 255, byte((height[k] - least) / (most - least))], k * 4);
    const sx = (at(i + 1, j) - at(i - 1, j)) / (2 * PITCH);
    const sz = (at(i, j + 1) - at(i, j - 1)) / (2 * PITCH);
    // Sharp edges are far steeper than any slope, and would turn their normals flat.
    const cap = (v) => Math.max(-1.2, Math.min(1.2, v));
    const around = (at(i + 6, j) + at(i - 6, j) + at(i, j + 6) + at(i, j - 6)) / 4;
    // A gap between pieces lies lower than what is round it and gets no sky.
    const open = 1 - Math.min(1, Math.max(0, around - height[k]) / 0.02) * 0.75;
    shapes.set([byte(0.5 - cap(sx) / 2.4), byte(0.5 - cap(sz) / 2.4), byte(tone[k] / 1.4), byte(open)], k * 4);
  }
  return { colors, shapes };
}

function textureOf(data) {
  const made = new DataTexture(data, SIZE, SIZE, RGBAFormat, UnsignedByteType);
  Object.assign(made, { wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return made;
}

// Baked and not worked out on the card, because hard edged cells made in a shader shimmer from further off.
export function createDebrisMap() {
  const { colors, shapes } = pictures(bake());
  return { colors: textureOf(colors), shapes: textureOf(shapes) };
}
