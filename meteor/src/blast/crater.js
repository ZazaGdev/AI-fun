import { DataTexture, FloatType, NearestFilter, RedFormat } from 'three/webgpu';
import { float, floor, int, ivec2, mix, select, sin, smoothstep, textureLoad, vec2 } from 'three/tsl';
import { HIT, cityHeight, groundHeight, walkHeight } from '../ground/height.js';
import { clamp, mix as blend, noise2, smooth } from '../ground/noise.js';

export const CRATER = { rim: 28, uneven: 0.12, depth: 11, high: 3, reach: 46, grown: 1.6 };
// Just inside the patch, so that the cut ground and the patch overlap by a hand and no gap shows between them.
export const CUT_REACH = CRATER.reach - 0.02;
export const MAP = { cells: 256, wide: 100, x0: HIT.x - 50, z0: HIT.z - 50 };
const OVERSHOOT = 0.3;
const PITCH = MAP.wide / (MAP.cells - 1);

// Noise on a circle, because noise along the angle itself would leave a seam where the angle turns round.
const around = (angle, many, seed) => noise2(Math.cos(angle) * many + seed, Math.sin(angle) * many + seed * 1.7, seed);

export const rimAt = (angle) => CRATER.rim * (1 + CRATER.uneven * clamp(around(angle, 1.8, 3) * 1.3 + around(angle, 5, 4) * 0.5, -1, 1));

function shape(x, z) {
  const [dx, dz] = [x - HIT.x, z - HIT.z];
  const r = Math.hypot(dx, dz);
  if (r >= CRATER.reach) return 0;
  const angle = Math.atan2(dz, dx);
  const u = r / rimAt(angle);
  const top = CRATER.high * (1 + 0.28 * around(angle, 2.6, 5) + 0.2 * around(angle, 8, 6));
  const lumps = (size, seed) => noise2(x / size, z / size, seed);
  const grain = lumps(4.3, 21) * 0.55 + lumps(1.7, 22) * 0.28;
  if (u < 1) {
    let h = -CRATER.depth + (CRATER.depth + top) * u ** 2.4;
    const wall = smooth(0.32, 0.55, u) * (1 - smooth(0.86, 0.99, u));
    // Stepped by height and not by radius, because walls that slid down in blocks leave ledges that wander round the crater.
    const step = 3.3;
    const warp = 2.2 * around(angle, 3.2, 8) + 0.9 * lumps(5.5, 9);
    const v = (h + warp) / step;
    const stepped = (Math.floor(v) + smooth(0.42, 0.96, v - Math.floor(v))) * step - warp;
    h = blend(h, stepped, wall * clamp(0.75 + lumps(9, 10), 0, 1));
    h += (lumps(3.4, 11) * 0.8 + lumps(1.5, 12) * 0.3) * (1 - smooth(0.55, 0.92, u));
    h += wall * (around(angle, 17, 13) * 0.55 + around(angle, 41, 14) * 0.2);
    return h + grain;
  }
  const fall = u ** -3;
  const ridges = around(angle + r * 0.006, 13, 15) * 0.55 + around(angle - r * 0.004, 29, 16) * 0.3;
  const h = top * fall * (1 + ridges * smooth(1.02, 1.3, u)) + grain * Math.sqrt(fall) + lumps(2.6, 23) * 0.45 * fall;
  return Math.max(0, h) * (1 - smooth(39, CRATER.reach, r));
}

let made = null;
export function craterMap() {
  if (made) return made;
  const data = new Float32Array(MAP.cells * MAP.cells);
  for (let j = 0; j < MAP.cells; j++) {
    for (let i = 0; i < MAP.cells; i++) data[j * MAP.cells + i] = shape(MAP.x0 + i * PITCH, MAP.z0 + j * PITCH);
  }
  const map = new DataTexture(data, MAP.cells, MAP.cells, RedFormat, FloatType);
  Object.assign(map, { magFilter: NearestFilter, minFilter: NearestFilter, needsUpdate: true });
  made = { data, map };
  return made;
}

export function craterFinal(x, z) {
  const { data } = craterMap();
  const [u, v] = [(x - MAP.x0) / PITCH, (z - MAP.z0) / PITCH];
  if (u < 0 || v < 0 || u > MAP.cells - 1 || v > MAP.cells - 1) return 0;
  const [i, j] = [Math.min(MAP.cells - 2, Math.floor(u)), Math.min(MAP.cells - 2, Math.floor(v))];
  const k = j * MAP.cells + i;
  return blend(blend(data[k], data[k + 1], u - i), blend(data[k + MAP.cells], data[k + MAP.cells + 1], u - i), v - j);
}

export function craterAt(x, z, since) {
  if (since < 0) return 0;
  const h = craterFinal(x, z);
  const k = Math.min(1, since / CRATER.grown);
  const grown = h * (1 - (1 - k) ** 3);
  return h > 0 ? grown * (1 + OVERSHOOT * Math.sin(Math.PI * k)) : grown;
}

export const baseAt = (x, z) => blend(cityHeight(x), groundHeight(x, z), smooth(40, CRATER.reach - 0.2, Math.hypot(x - HIT.x, z - HIT.z)));

export function surfaceAt(x, z, since) {
  if (since < 0 || Math.hypot(x - HIT.x, z - HIT.z) >= CRATER.reach) return walkHeight(x, z);
  return baseAt(x, z) + craterAt(x, z, since);
}

export function craterNode(xz, since) {
  const { map } = craterMap();
  const at = xz.sub(vec2(MAP.x0, MAP.z0)).div(PITCH).toVar();
  const cell = floor(at.clamp(0, MAP.cells - 2)).toVar();
  const part = at.sub(cell).toVar();
  const i = ivec2(int(cell.x), int(cell.y)).toVar();
  const read = (a, b) => textureLoad(map, i.add(ivec2(a, b))).r;
  const h = mix(mix(read(0, 0), read(1, 0), part.x), mix(read(0, 1), read(1, 1), part.x), part.y)
    .mul(smoothstep(-1e-3, 0, at.x.min(at.y)).mul(smoothstep(-1e-3, 0, float(MAP.cells - 1).sub(at.x.max(at.y))))).toVar();
  const k = since.div(CRATER.grown).clamp(0, 1).toVar();
  const grown = h.mul(float(1).sub(float(1).sub(k).pow(3)));
  return select(since.lessThan(0), float(0), select(h.greaterThan(0), grown.mul(sin(k.mul(Math.PI)).mul(OVERSHOOT).add(1)), grown));
}
