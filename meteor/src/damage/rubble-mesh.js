import { BufferAttribute, BufferGeometry, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { styleOf } from '../city/buildings.js';
import { surfaceAt } from '../blast/crater.js';
import { noise2 } from '../ground/noise.js';
import { createDebrisMap } from '../materials/debris-map.js';
import { createHeapMaterial, createLumpMaterial } from '../materials/rubble.js';
import { SHAPES, coreColor, cornersOf, lumpsOf } from './debris.js';
import { PITCH, createRubble } from './rubble.js';

const BLOCK = 80;
const SHOWN = 0.035;
const BURIED = 0.07;

// Greyed as materials/solid.js greys a wall, or the heap would not match the walls it fell from.
function paintOf(b) {
  const { wall } = styleOf(b);
  const grey = wall[0] * 0.3 + wall[1] * 0.59 + wall[2] * 0.11;
  return wall.map((v, i) => (grey + (v - grey) * 0.74) * [0.9, 0.87, 0.82][i]);
}

export const afterGround = (x, z) => surfaceAt(x, z, 60);

function block(blocks, x, z) {
  const key = `${Math.floor(x / BLOCK)} ${Math.floor(z / BLOCK)}`;
  if (!blocks.has(key)) blocks.set(key, { key, position: [], normal: [], core: [], paint: [], rise: [], local: [], index: [], low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] });
  return blocks.get(key);
}

function put(into, p, n, core, paint, arrival, sink, local) {
  const at = into.position.length / 3;
  into.position.push(p[0], p[1], p[2]);
  into.normal.push(n[0], n[1], n[2]);
  into.core.push(core[0], core[1], core[2]);
  into.paint.push(paint[0], paint[1], paint[2]);
  into.rise.push(arrival, sink);
  if (local) into.local.push(local[0], local[1], local[2]);
  for (let k = 0; k < 3; k++) {
    if (p[k] < into.low[k]) into.low[k] = p[k];
    if (p[k] > into.high[k]) into.high[k] = p[k];
  }
  return at;
}

function skins(rubble, surface, paints) {
  const blocks = new Map();
  const { x0, z0, nx, nz, high, owner, houses } = rubble;
  const cells = Math.round(BLOCK / PITCH);
  const shown = new Map();
  const corner = (into, i, j) => {
    const k = j * nx + i;
    let ids = shown.get(into);
    if (!ids) shown.set(into, (ids = new Map()));
    if (ids.has(k)) return ids.get(k);
    const [x, z] = [x0 + i * PITCH, z0 + j * PITCH];
    const top = (a, c) => surface.node(Math.max(0, Math.min(nx - 1, a)), Math.max(0, Math.min(nz - 1, c)));
    const [sx, sz] = [(top(i + 1, j) - top(i - 1, j)) / (2 * PITCH), (top(i, j + 1) - top(i, j - 1)) / (2 * PITCH)];
    const size = Math.hypot(sx, 1, sz);
    // Under the ground where nothing lies, so that the heap runs out into the street without an edge.
    const y = surface.node(i, j) - (high[k] < SHOWN ? BURIED : 0);
    const index = owner[k] >= 0 ? owner[k] : nearest(i, j);
    const b = houses[index];
    const tone = 1 + 0.2 * noise2(x / 1.9, z / 1.9, 71);
    const id = put(into, [x, y, z], [-sx / size, 1 / size, -sz / size], coreColor(b).map((v) => v * tone), paints[index], b.fate.arrival + 0.12 * (1 + noise2(x / 3, z / 3, 72)), high[k] + 0.8, null);
    ids.set(k, id);
    return id;
  };
  function nearest(i, j) {
    for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const k = (j + c) * nx + i + a;
      if (owner[k] >= 0) return owner[k];
    }
    return 0;
  }
  for (let j = 0; j + 1 < nz; j++) {
    for (let i = 0; i + 1 < nx; i++) {
      const k = j * nx + i;
      if (Math.max(high[k], high[k + 1], high[k + nx], high[k + nx + 1]) < SHOWN) continue;
      const into = block(blocks, Math.floor(i / cells) * BLOCK, Math.floor(j / cells) * BLOCK);
      const [a, c, d, e] = [corner(into, i, j), corner(into, i + 1, j), corner(into, i, j + 1), corner(into, i + 1, j + 1)];
      into.index.push(a, d, c, c, d, e);
    }
  }
  return [...blocks.values()];
}

const FLAT_PAINT = [0, 0, 0];

function lumps(rubble, surface, paints) {
  const [big, small] = [new Map(), new Map()];
  let count = 0;
  rubble.houses.forEach((b, index) => {
    for (const lump of lumpsOf(rubble, index, surface, paints[index])) {
      count++;
      const into = block(lump.big ? big : small, lump.at[0], lump.at[2]);
      const points = cornersOf(lump);
      const top = Math.max(...points.map((p) => p[1]));
      const sink = top - surface.ground(lump.at[0], lump.at[2]) + 0.4;
      const arrival = b.fate.arrival + 0.3 * (0.5 + 0.5 * noise2(lump.at[0], lump.at[2], 73));
      const shape = SHAPES[lump.shape][lump.variant];
      const middle = points.reduce((sum, p) => sum.map((v, k) => v + p[k] / points.length), [0, 0, 0]);
      shape.faces.forEach((face, which) => {
        const ring = face.map((i) => points[i]);
        let [nx, ny, nz] = [0, 0, 0];
        for (let i = 0; i < ring.length; i++) {
          const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
          nx += (p[1] - q[1]) * (p[2] + q[2]);
          ny += (p[2] - q[2]) * (p[0] + q[0]);
          nz += (p[0] - q[0]) * (p[1] + q[1]);
        }
        const out = (ring[0][0] - middle[0]) * nx + (ring[0][1] - middle[1]) * ny + (ring[0][2] - middle[2]) * nz;
        const long = Math.hypot(nx, ny, nz) || 1;
        const sign = out < 0 ? -1 : 1;
        const normal = [(sign * nx) / long, (sign * ny) / long, (sign * nz) / long];
        // The first face of a slab and two of a board are what was the outside of a wall.
        const painted = lump.paint && (lump.shape === 'slab' ? which === 0 : which === 2 || which === 3);
        const own = face.map((i) => shape.points[i].map((v, k) => v * lump.size[k]));
        // By the piece's own directions, because by the world's the picture is drawn into stripes on a tilted face.
        const spread = [0, 1, 2].map((k) => Math.max(...own.map((p) => p[k])) - Math.min(...own.map((p) => p[k])));
        const flat = spread.indexOf(Math.min(...spread));
        const [u, v] = [[2, 1], [0, 2], [0, 1]][flat];
        const ids = face.map((i, n) => put(into, points[i], normal, lump.color, lump.paint ?? FLAT_PAINT, arrival, sink, [own[n][u], own[n][v], lump.look + (painted ? 4 : 0)]));
        for (let i = 1; i < ids.length - 1; i++) {
          if (sign > 0) into.index.push(ids[0], ids[i], ids[i + 1]);
          else into.index.push(ids[0], ids[i + 1], ids[i]);
        }
      });
    }
  });
  return { big: [...big.values()], small: [...small.values()], count };
}

function geometryOf(data) {
  const made = new BufferGeometry();
  for (const [name, width] of [['position', 3], ['normal', 3], ['core', 3], ['paint', 3], ['rise', 2], ['local', 3]]) {
    if (data[name].length) made.setAttribute(name, new BufferAttribute(new Float32Array(data[name]), width));
  }
  made.setIndex(new BufferAttribute(new Uint32Array(data.index), 1));
  const middle = new Vector3(...data.low).add(new Vector3(...data.high)).multiplyScalar(0.5);
  made.boundingSphere = new Sphere(middle, middle.distanceTo(new Vector3(...data.high)));
  return made;
}

export function rubbleData(buildings) {
  const rubble = createRubble(buildings);
  const surface = rubble.on(afterGround);
  const paints = rubble.houses.map(paintOf);
  const skin = skins(rubble, surface, paints);
  const { big, small, count } = lumps(rubble, surface, paints);
  const corners = [...skin, ...big, ...small].reduce((sum, data) => sum + data.position.length / 3, 0);
  return { rubble, surface, skin, big, small, count, corners };
}

export function createRubbleMeshes(buildings, fields, library) {
  const { rubble, surface, skin, big, small, count, corners } = rubbleData(buildings);
  const heap = createHeapMaterial(fields, createDebrisMap());
  const lumpy = createLumpMaterial(fields, library);
  const meshes = [];
  const add = (data, material, shadow) => {
    if (!data.index.length) return;
    const mesh = new Mesh(geometryOf(data), material);
    Object.assign(mesh, { castShadow: shadow, receiveShadow: true, visible: false });
    meshes.push(mesh);
  };
  for (const data of skin) add(data, heap, true);
  for (const data of big) add(data, lumpy, true);
  for (const data of small) add(data, lumpy, false);
  return {
    meshes, corners, count,
    // Not drawn at all before the hit, so that it costs nothing there.
    update(since) { for (const mesh of meshes) mesh.visible = since >= 0; },
    liftAt: (x, z, since) => (rubble.liftAt(x, z, since) > 0.05 ? surface.ground(x, z) + rubble.liftAt(x, z, since) : -Infinity),
  };
}
