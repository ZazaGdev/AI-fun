import { Data3DTexture, LinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three/webgpu';

function hashed(x, y, z, salt) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(salt, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tiling(size, data) {
  const map = new Data3DTexture(data, size, size, size);
  Object.assign(map, { format: RGBAFormat, type: UnsignedByteType, magFilter: LinearFilter, minFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping, needsUpdate: true });
  return map;
}

export function curlNoise(size = 32, cells = 5) {
  const ease = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const potential = (salt) => (i, j, k) => {
    const p = [i, j, k].map((v) => (((v % size) + size) % size) * (cells / size));
    const [x, y, z] = p.map(Math.floor);
    const [fx, fy, fz] = p.map((v) => ease(v - Math.floor(v)));
    const at = (a, b, c) => hashed((x + a) % cells, (y + b) % cells, (z + c) % cells, salt);
    const face = (c) => lerp(lerp(at(0, 0, c), at(1, 0, c), fx), lerp(at(0, 1, c), at(1, 1, c), fx), fy);
    return lerp(face(0), face(1), fz);
  };
  const [a, b, c] = [potential(3), potential(11), potential(29)];
  const data = new Uint8Array(size ** 3 * 4);
  const byte = (v) => Math.round(Math.min(1, Math.max(0, v * 2 + 0.5)) * 255);
  for (let k = 0, at = 0; k < size; k++) {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        data[at++] = byte(c(i, j + 1, k) - c(i, j - 1, k) - b(i, j, k + 1) + b(i, j, k - 1));
        data[at++] = byte(a(i, j, k + 1) - a(i, j, k - 1) - c(i + 1, j, k) + c(i - 1, j, k));
        data[at++] = byte(b(i + 1, j, k) - b(i - 1, j, k) - a(i, j + 1, k) + a(i, j - 1, k));
        data[at++] = 255;
      }
    }
  }
  return tiling(size, data);
}

// Lumps with creases between them and not soft noise, because that leaves the dust's edges like cotton wool.
export function lumpNoise(size = 64) {
  const data = new Uint8Array(size ** 3 * 4);
  [4, 12].forEach((cells, channel) => {
    const points = new Float32Array(cells ** 3 * 3);
    for (let z = 0, at = 0; z < cells; z++) {
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) for (let axis = 0; axis < 3; axis++) points[at++] = [x, y, z][axis] + hashed(x, y, z, 7 + axis + channel * 3);
      }
    }
    const values = new Float32Array(size ** 3);
    const wrap = (v) => (v + cells) % cells;
    for (let k = 0, at = 0; k < size; k++) {
      for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++, at++) {
          const px = (i * cells) / size;
          const py = (j * cells) / size;
          const pz = (k * cells) / size;
          const bx = Math.floor(px);
          const by = Math.floor(py);
          const bz = Math.floor(pz);
          let nearest = 9;
          for (let c = -1; c <= 1; c++) {
            for (let b = -1; b <= 1; b++) {
              for (let a = -1; a <= 1; a++) {
                const x = bx + a;
                const y = by + b;
                const z = bz + c;
                const one = (wrap(x) + cells * (wrap(y) + cells * wrap(z))) * 3;
                const dx = points[one] + x - wrap(x) - px;
                const dy = points[one + 1] + y - wrap(y) - py;
                const dz = points[one + 2] + z - wrap(z) - pz;
                nearest = Math.min(nearest, dx * dx + dy * dy + dz * dz);
              }
            }
          }
          values[at] = 1 - Math.sqrt(nearest);
        }
      }
    }
    const sorted = Float32Array.from(values).sort();
    const low = sorted[Math.floor(sorted.length * 0.02)];
    const high = sorted[Math.floor(sorted.length * 0.98)];
    for (let i = 0; i < values.length; i++) data[i * 4 + channel] = Math.round(Math.min(1, Math.max(0, (values[i] - low) / (high - low))) * 255);
  });
  return tiling(size, data);
}
