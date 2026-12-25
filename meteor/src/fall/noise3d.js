import { Data3DTexture, LinearFilter, RGFormat, RepeatWrapping, UnsignedByteType } from 'three/webgpu';

export const NOISE_SIZE = 48;

const random = (x, y, z, salt) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(salt, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function grid(cells, salt, per) {
  const values = new Float32Array(cells ** 3 * per);
  for (let z = 0, at = 0; z < cells; z++) {
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) for (let k = 0; k < per; k++) values[at++] = random(x, y, z, salt + k * 17);
    }
  }
  return values;
}

function billows(cells, salt) {
  const points = grid(cells, salt, 3);
  return (u, v, w) => {
    const [x, y, z] = [u * cells, v * cells, w * cells];
    const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    let nearest = 9;
    for (let c = -1; c <= 1; c++) {
      const cz = (iz + c + cells) % cells;
      for (let b = -1; b <= 1; b++) {
        const cy = (iy + b + cells) % cells;
        for (let a = -1; a <= 1; a++) {
          const k = ((cz * cells + cy) * cells + ((ix + a + cells) % cells)) * 3;
          const dx = ix + a + points[k] - x;
          const dy = iy + b + points[k + 1] - y;
          const dz = iz + c + points[k + 2] - z;
          const away = dx * dx + dy * dy + dz * dz;
          if (away < nearest) nearest = away;
        }
      }
    }
    return Math.max(0, 1 - Math.sqrt(nearest));
  };
}

function smoothNoise(cells, salt) {
  const values = grid(cells, salt, 1);
  const at = (x, y, z) => values[(((z % cells) * cells + (y % cells)) * cells) + (x % cells)];
  const ease = (t) => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;
  return (u, v, w) => {
    const [x, y, z] = [u * cells, v * cells, w * cells];
    const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [fx, fy, fz] = [ease(x - ix), ease(y - iy), ease(z - iz)];
    const face = (k) => mix(mix(at(ix, iy, k), at(ix + 1, iy, k), fx), mix(at(ix, iy + 1, k), at(ix + 1, iy + 1, k), fx), fy);
    return mix(face(iz), face(iz + 1), fz);
  };
}

export function noiseData(size = NOISE_SIZE) {
  const [big, small] = [billows(4, 1), billows(9, 5)];
  const [soft, fine] = [smoothNoise(5, 9), smoothNoise(12, 13)];
  const data = new Uint8Array(size ** 3 * 2);
  for (let k = 0, at = 0; k < size; k++) {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const [u, v, w] = [i / size, j / size, k / size];
        data[at++] = Math.round(255 * Math.min(1, big(u, v, w) * 0.7 + small(u, v, w) * 0.42));
        data[at++] = Math.round(255 * (soft(u, v, w) * 0.68 + fine(u, v, w) * 0.32));
      }
    }
  }
  return data;
}

export function createNoise() {
  const map = new Data3DTexture(noiseData(), NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
  Object.assign(map, { format: RGFormat, type: UnsignedByteType, magFilter: LinearFilter, minFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping, unpackAlignment: 1, needsUpdate: true });
  return map;
}
