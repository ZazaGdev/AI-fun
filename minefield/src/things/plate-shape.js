import { BufferAttribute, BufferGeometry, Vector3 } from 'three/webgpu';
import { createRandom } from '../rules/random.js';
import { wave } from '../field/noise.js';
import { PLATE_MIDDLE, PLATE_OUT, PLATE_UP, SIGN } from './sign-pose.js';
import { SCREWS } from './wear.js';

export const [FRONT, BACK, EDGE, SCREW] = [0, 1, 2, 3];

const HALF = SIGN.wide / 2;
const DOME = 0.005;
const ROLL = 0.0045;
const THICK = 0.0022;
const RIGHT = new Vector3(1, 0, 0);

const place = (x, y, z) => new Vector3().copy(PLATE_MIDDLE).addScaledVector(RIGHT, x).addScaledVector(PLATE_UP, y).addScaledVector(PLATE_OUT, z);

export function edgeInside(x, y) {
  const inner = HALF - SIGN.corner;
  const dx = Math.abs(x) - inner;
  const dy = Math.abs(y) - inner;
  return SIGN.corner - Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - Math.min(Math.max(dx, dy), 0);
}

function rounded(x, y) {
  const inner = HALF - SIGN.corner;
  let dx = Math.max(Math.abs(x) - inner, 0);
  let dy = Math.max(Math.abs(y) - inner, 0);
  if (dx > 0 && dy > 0) {
    const share = Math.max(dx, dy) / Math.hypot(dx, dy);
    dx *= share;
    dy *= share;
  }
  return [Math.sign(x) * (Math.min(Math.abs(x), inner) + dx), Math.sign(y) * (Math.min(Math.abs(y), inner) + dy)];
}

function domed(x, y) {
  const dome = DOME * (1 - (x / HALF) ** 2) * (1 - (y / HALF) ** 2);
  const rim = Math.max(0, 1 - Math.max(0, edgeInside(x, y)) / ROLL);
  return dome - 0.0035 * rim * rim;
}

// Close together near the rim, where the steel rolls over.
function steps() {
  const half = [0, 0.018, 0.036, 0.054, 0.072, 0.09, 0.106, 0.12, 0.13, 0.137, 0.142, 0.145, 0.1475, 0.149, HALF];
  return [...half.slice(1).reverse().map((v) => -v), ...half];
}

function builder() {
  const position = [];
  // Across the plate, up it, and which part: one attribute, because a pipeline takes no more than 8 vertex buffers.
  const own = [];
  const index = [];
  return {
    point(p, u, v, kind) {
      position.push(p.x, p.y, p.z);
      own.push(u, v, kind);
      return position.length / 3 - 1;
    },
    tri: (a, b, c) => index.push(a, b, c),
    quad(a, b, c, d) {
      index.push(a, b, c, a, c, d);
    },
    make(extra = true) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
      if (extra) geometry.setAttribute('aPlate', new BufferAttribute(new Float32Array(own), 3));
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      return geometry;
    },
  };
}

export function plateGeometry() {
  const build = builder();
  const at = steps();
  const n = at.length;
  const sheet = (kind, depth) => {
    const ids = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const [x, y] = rounded(at[i], at[j]);
        ids.push(build.point(place(x, y, domed(x, y) - depth), x, y, kind));
      }
    }
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const [a, b, c, d] = [ids[j * n + i], ids[j * n + i + 1], ids[(j + 1) * n + i + 1], ids[(j + 1) * n + i]];
        if (kind === FRONT) build.quad(a, b, c, d);
        else build.quad(a, d, c, b);
      }
    }
    return ids;
  };
  sheet(FRONT, 0);
  sheet(BACK, THICK);
  // Its own points, so that the edge has its own normals and the faces stay smooth up to it.
  const around = [];
  for (let i = 0; i < n - 1; i++) around.push([i, 0]);
  for (let j = 0; j < n - 1; j++) around.push([n - 1, j]);
  for (let i = n - 1; i > 0; i--) around.push([i, n - 1]);
  for (let j = n - 1; j > 0; j--) around.push([0, j]);
  const rim = around.map(([i, j]) => {
    const [x, y] = rounded(at[i], at[j]);
    return [build.point(place(x, y, domed(x, y)), x, y, EDGE), build.point(place(x, y, domed(x, y) - THICK), x, y, EDGE)];
  });
  rim.forEach(([front, back], k) => {
    const [nextFront, nextBack] = rim[(k + 1) % rim.length];
    build.quad(front, back, nextBack, nextFront);
  });
  for (const [sx, sy] of SCREWS) {
    const base = domed(sx, sy);
    const RING = 14;
    const rows = [[0.0068, 0], [0.0064, 0.0011], [0.0045, 0.0022], [0.0022, 0.0028]];
    const ids = rows.map(([radius, high]) => Array.from({ length: RING }, (_, k) => {
      const angle = (k / RING) * Math.PI * 2;
      const x = sx + Math.cos(angle) * radius;
      const y = sy + Math.sin(angle) * radius;
      return build.point(place(x, y, base + high), x, y, SCREW);
    }));
    const top = build.point(place(sx, sy, base + 0.003), sx, sy, SCREW);
    for (let k = 0; k < RING; k++) {
      const next = (k + 1) % RING;
      for (let r = 0; r < rows.length - 1; r++) build.quad(ids[r][k], ids[r][next], ids[r + 1][next], ids[r + 1][k]);
      build.tri(ids[rows.length - 1][k], ids[rows.length - 1][next], top);
    }
  }
  return build.make();
}

function bar(build, from, to, wide, deep, out) {
  const along = new Vector3().subVectors(to, from).normalize();
  const side = new Vector3().crossVectors(along, out).normalize().multiplyScalar(wide / 2);
  const face = new Vector3().crossVectors(side, along).normalize().multiplyScalar(deep / 2);
  const corner = (end, s, f) => new Vector3().copy(end).addScaledVector(side, s).addScaledVector(face, f);
  const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  ring.forEach(([s, f], k) => {
    const [s2, f2] = ring[(k + 1) % 4];
    const ids = [corner(from, s, f), corner(from, s2, f2), corner(to, s2, f2), corner(to, s, f)].map((p) => build.point(p, 0, 0, 0));
    build.quad(ids[0], ids[3], ids[2], ids[1]);
  });
  for (const [end, flip] of [[from, true], [to, false]]) {
    const ids = ring.map(([s, f]) => build.point(corner(end, s, f), 0, 0, 0));
    if (flip) build.quad(ids[0], ids[1], ids[2], ids[3]);
    else build.quad(ids[0], ids[3], ids[2], ids[1]);
  }
}

export const STAKE_AT = 0.004;

export function stakeGeometry() {
  const build = builder();
  const out = new Vector3(0, 0, 1);
  // It ends where the leaning plate's back comes down to it.
  const path = [[0, -0.06, STAKE_AT], [0.004, 0.055, STAKE_AT - 0.003], [0.001, 0.135, STAKE_AT], [0, SIGN.up + 0.008, STAKE_AT]].map((p) => new Vector3(...p));
  for (let k = 0; k < path.length - 1; k++) {
    bar(build, path[k], path[k + 1], 0.025, 0.0032, out);
    const shift = new Vector3(-0.011, 0, -0.011);
    bar(build, path[k].clone().add(shift), path[k + 1].clone().add(shift), 0.0032, 0.022, out);
  }
  const strip = SCREWS[0][1] + 0.008;
  bar(build, place(0, -strip, -0.0055), place(0, strip, -0.0055), 0.022, 0.0035, PLATE_OUT);
  return build.make(false);
}

export function footGeometry() {
  const position = [];
  const jump = [];
  const index = [];
  const push = (x, y, z, j) => {
    position.push(x, y, z);
    jump.push(...j);
    return position.length / 3 - 1;
  };
  const RINGS = 6;
  const AROUND = 22;
  const still = [0, 0, 0, 0];
  const ids = [];
  for (let r = 0; r <= RINGS; r++) {
    for (let k = 0; k < AROUND; k++) {
      const angle = (k / AROUND) * Math.PI * 2;
      const radius = 0.046 * (r / RINGS) * (1 + wave(Math.cos(angle) * 2.3 + 5, Math.sin(angle) * 2.3, 71) * 0.4);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const fade = 1 - (r / RINGS) ** 2;
      const lumpy = 1 + wave(x * 130, z * 130, 72) * 0.7 + wave(x * 330, z * 330, 73) * 0.45;
      // Its rim runs under the soil, or it shows as a sheet lying on it.
      ids.push(push(x, 0.015 * fade * lumpy - 0.014 * (r / RINGS) ** 2, z + STAKE_AT, still));
    }
  }
  for (let r = 0; r < RINGS; r++) {
    for (let k = 0; k < AROUND; k++) {
      const next = (k + 1) % AROUND;
      const [a, b, c, d] = [ids[r * AROUND + k], ids[r * AROUND + next], ids[(r + 1) * AROUND + next], ids[(r + 1) * AROUND + k]];
      index.push(a, b, c, a, c, d);
    }
  }
  const random = createRandom(7300);
  const bumpy = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const triangles = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]];
  for (let k = 0; k < 26; k++) {
    const angle = random() * Math.PI * 2;
    const radius = 0.016 + random() ** 1.5 * 0.062;
    const size = 0.0025 + random() ** 3 * 0.007;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius + STAKE_AT;
    const y = Math.max(0.002, 0.013 * (1 - radius / 0.058)) + size * 0.25;
    const thrown = k < 16 ? [-Math.cos(angle) * (0.01 + random() * 0.03), 0.015 + random() * 0.055, -Math.sin(angle) * (0.01 + random() * 0.03), 0.6 + random() * 0.4] : still;
    const corners = bumpy.map(([a, b, c]) => {
      const own = size * (0.65 + random() * 0.7);
      return push(x + a * own, y + b * own * 0.7, z + c * own, thrown);
    });
    for (const [a, b, c] of triangles) index.push(corners[a], corners[b], corners[c]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('aJump', new BufferAttribute(new Float32Array(jump), 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
