import { BufferAttribute, BufferGeometry, Mesh } from 'three/webgpu';
import { CITY_END, CROSS_STREETS, SHORE_ROAD, MOUTH, STREET_HALF, STREET_STEP, WALL_X, groundHeight, groundKind } from './height.js';

const EDGE = 0.012;

// Kerbs and the sea wall get two lines of points almost on top of each other, because a point every metre would turn them into ramps.
function lines(from, to, step, sharp) {
  const all = [];
  for (let v = from; v <= to + 1e-6; v += step) if (!sharp.some((s) => Math.abs(s - v) < 0.2)) all.push(v);
  for (const s of sharp) if (s >= from && s <= to) all.push(s - EDGE, s + EDGE);
  return all.sort((a, b) => a - b);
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
      position.set([xs[i], groundHeight(xs[i], zs[j]), zs[j]], k);
      kind.set(groundKind(xs[i], zs[j]), k);
      const e = 0.6;
      const flat = xs[i] >= WALL_X && xs[i] <= CITY_END;
      const sx = flat ? 0.01 : (groundHeight(Math.min(xs[i] + e, xs[i] < WALL_X ? WALL_X - 0.02 : Infinity), zs[j]) - groundHeight(xs[i] - e, zs[j])) / (2 * e);
      const sz = flat ? 0 : (groundHeight(xs[i], zs[j] + e) - groundHeight(xs[i], zs[j] - e)) / (2 * e);
      const size = Math.hypot(sx, 1, sz);
      normal.set([-sx / size, 1 / size, -sz / size], k);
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
  const streets = Array.from({ length: 11 }, (_, k) => (k - 5) * STREET_STEP).flatMap((z) => [z - MOUTH.half, z - STREET_HALF, z + STREET_HALF, z + MOUTH.half]);
  const sharpX = [WALL_X, SHORE_ROAD.from, SHORE_ROAD.to, ...CROSS_STREETS.flatMap(({ from, to }) => [from, to]), CITY_END];
  const outward = fading(300, 5200, 4, 1.07);
  const wide = [...outward.slice(1).reverse().map((v) => -v), ...lines(-300, 300, 1.5, streets), ...outward.slice(1)];
  const coarse = [...outward.slice(1).reverse().map((v) => -v), ...lines(-300, 300, 6, streets), ...outward.slice(1)];
  const seaward = fading(-300, -4200, 3, 1.07).reverse();
  const landward = fading(CITY_END + 1, 3800, 4, 1.06);
  return [
    patch([...seaward, ...lines(-298.5, WALL_X + 0.1, 1.5, [WALL_X])], wide, material),
    patch([...lines(WALL_X + 0.1, CITY_END + 1, 6, sharpX.slice(1)), ...landward], coarse, material),
  ];
}
