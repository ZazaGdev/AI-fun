import { clamp, smooth } from '../field/noise.js';
import { BALL, BELT, EYE, HORN, HORNS, WELD_AT, direction } from './mine-shape.js';

export const MINE_TEXELS = [768, 384];
export const CHIP_REACH = 0.006;
export const LAYERS = 2;

function hash3(x, y, z) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const ease = (t) => t * t * (3 - 2 * t);

// In three directions, because the ball has no edge a flat pattern could be laid to without a seam.
// Written out, because lists and closures made for each of some millions of calls hold up the loading for a second.
function noise3(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = ease(x - ix);
  const fy = ease(y - iy);
  const a = hash3(ix, iy, iz);
  const b = hash3(ix, iy + 1, iz);
  const c = hash3(ix, iy, iz + 1);
  const d = hash3(ix, iy + 1, iz + 1);
  const ab = a + (hash3(ix + 1, iy, iz) - a) * fx;
  const near = ab + (b + (hash3(ix + 1, iy + 1, iz) - b) * fx - ab) * fy;
  const cd = c + (hash3(ix + 1, iy, iz + 1) - c) * fx;
  const far = cd + (d + (hash3(ix + 1, iy + 1, iz + 1) - d) * fx - cd) * fy;
  return (near + (far - near) * ease(z - iz)) * 2 - 1;
}

const horns = HORNS.map(([az, down]) => direction(az, down));
const eye = direction(EYE.az, EYE.down);
const weld = direction(WELD_AT + 90, 90);
const beltAt = [-1, 1].map((end) => (90 - BELT.lat) * (Math.PI / 180) + (end * BELT.half) / BALL);

const apart = (p, axis) => Math.acos(clamp(p[0] * axis.x + p[1] * axis.y + p[2] * axis.z, -1, 1)) * BALL;

function strained(dir, down) {
  let near = 9;
  for (const edge of beltAt) near = Math.min(near, Math.abs(down - edge) * BALL);
  for (const axis of horns) near = Math.min(near, Math.abs(apart(dir, axis) - HORN.collar - 0.002));
  near = Math.min(near, Math.abs(apart(dir, eye) - EYE.boss - 0.001));
  near = Math.min(near, Math.abs(dir[0] * weld.x + dir[2] * weld.z) * BALL - 0.003);
  return smooth(0.017, 0.001, near);
}

export function bakeMineWear() {
  const [wide, high] = MINE_TEXELS;
  const size = wide * high;
  const data = new Uint8Array(size * 4 * LAYERS);
  for (let layer = 0; layer < LAYERS; layer++) {
    const salt = layer * 17.3;
    const chips = new Float32Array(size);
    for (let j = 0; j < high; j++) {
      const down = ((j + 0.5) / high) * Math.PI;
      for (let i = 0; i < wide; i++) {
        const round = ((i + 0.5) / wide) * Math.PI * 2;
        const dir = [-Math.cos(round) * Math.sin(down), Math.cos(down), Math.sin(round) * Math.sin(down)];
        const [x, y, z] = [dir[0] * BALL + salt, dir[1] * BALL, dir[2] * BALL];
        const ragged = noise3(x * 130, y * 130, z * 130);
        const broad = noise3(x * 26, y * 26, z * 26) * 0.62 + noise3(x * 61, y * 61, z * 61) * 0.3 + ragged * 0.22;
        const pits = noise3(x * 330, y * 330, z * 330);
        const patch = (broad + ragged * 0.1 + strained(dir, down) * 0.52 - 0.56) * 0.011;
        chips[j * wide + i] = Math.max(patch, (pits - 0.68) * 0.006);
        const to = (layer * size + j * wide + i) * 4;
        data[to] = Math.round(255 * clamp(0.5 + chips[j * wide + i] / (2 * CHIP_REACH), 0, 1));
        const dried = noise3(x * 24, y * 24, z * 24) * 0.55 + noise3(x * 90, y * 90, z * 90) * 0.3 + pits * 0.15;
        data[to + 2] = Math.round(255 * clamp(0.5 + dried * 0.85, 0, 1));
        data[to + 3] = Math.round(255 * clamp(0.5 + noise3(x * 15, y * 15, z * 15) * 0.6 + noise3(x * 48, y * 48, z * 48) * 0.35, 0, 1));
      }
    }
    for (let i = 0; i < wide; i++) {
      let run = 0;
      for (let j = 0; j < high; j++) {
        run *= 0.968;
        const chip = chips[j * wide + i];
        if (chip > 0.0006) run = Math.max(run, clamp(chip * 320, 0, 1) * (0.25 + 0.75 * smooth(0.1, 0.8, noise3(i * 0.6, j * 0.05, salt))));
        data[(layer * size + j * wide + i) * 4 + 1] = Math.round(255 * (chip > 0 ? 0 : run));
      }
    }
  }
  return data;
}
