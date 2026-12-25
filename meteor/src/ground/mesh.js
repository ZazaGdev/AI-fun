import { BufferAttribute, BufferGeometry, Mesh } from 'three/webgpu';
import { CROSS, HARBOUR, LANES, MAIN, ROAD_END, SHORE_ROAD, SQUARE, STREET_HALF, TERRACE, TOWN, WALL_X, groundHeight, groundKind } from './height.js';

const EDGE = 0.012;

// Kerbs and walls get two lines of points almost on top of each other, because a point every metre would turn them into ramps.
function lines(from, to, step, sharp) {
  const all = [];
  for (let v = from; v <= to + 1e-6; v += step) if (!sharp.some((s) => Math.abs(s - v) < 0.2)) all.push(v);
  for (const s of sharp) if (s >= from && s <= to) all.push(s - EDGE, s + EDGE);
  return all.sort((a, b) => a - b).filter((v, i, list) => !i || v - list[i - 1] > 1e-3);
}

function fading(start, end, first, grow) {
  const all = [];
  let step = first;
  for (let v = start; Math.abs(v) < Math.abs(end); v += Math.sign(end - start) * step) {
    all.push(v);
    step *= grow;
  }
  return [...all, end];
}

function patch(xs, zs, material) {
  const [nx, nz] = [xs.length, zs.length];
  const position = new Float32Array(nx * nz * 3);
  const normal = new Float32Array(nx * nz * 3);
  const kind = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = (j * nx + i) * 3;
      const [x, z] = [xs[i], zs[j]];
      position.set([x, groundHeight(x, z), z], k);
      kind.set(groundKind(x, z), k);
      const e = 0.6;
      const flat = x >= WALL_X && x <= TOWN.x1 && Math.abs(z) < 300;
      const sx = flat ? (x > SHORE_ROAD.to ? 0.052 : 0) : (groundHeight(Math.min(x + e, x < WALL_X ? WALL_X - 0.02 : Infinity), z) - groundHeight(x - e, z)) / (2 * e);
      const sz = flat ? 0 : (groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e);
      const tilt = Math.abs(sx) > 3 || Math.abs(sz) > 3 ? [0, 1, 0] : [-sx, 1, -sz];
      const size = Math.hypot(...tilt);
      normal.set(tilt.map((v) => v / size), k);
    }
  }
  const index = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      index.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], k);
      k += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('kind', new BufferAttribute(kind, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

export function createGround(material) {
  const alongZ = [...LANES.flatMap((c) => [c - STREET_HALF, c + STREET_HALF]), MAIN.z - MAIN.half, MAIN.z + MAIN.half, HARBOUR.z0, HARBOUR.z1, TERRACE.z0, TERRACE.z1, TOWN.z0, TOWN.z1, -215, 215];
  const alongX = [WALL_X, SHORE_ROAD.from, SHORE_ROAD.to, ...CROSS.flatMap((c) => [c - STREET_HALF, c + STREET_HALF]), SQUARE.x0 - 2.5, SQUARE.x1 + 0.5, TOWN.x1, ROAD_END, TERRACE.x0, TERRACE.x1];
  const outward = fading(300, 5200, 4, 1.07);
  const wide = [...outward.slice(1).reverse().map((v) => -v), ...lines(-300, 300, 2, alongZ), ...outward.slice(1)];
  const seaward = fading(-90, -4200, 3, 1.07).reverse();
  const landward = fading(431, 3800, 4, 1.06);
  return [
    patch([...seaward, ...lines(-88, WALL_X + 0.1, 2, [WALL_X])], wide, material),
    patch([...lines(WALL_X + 0.1, 430, 2.5, alongX.slice(1)), ...landward], wide, material),
  ];
}
