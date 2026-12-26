import { BufferAttribute, BufferGeometry, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { styleOf } from '../city/buildings.js';
import { surfaceAt } from '../blast/crater.js';
import { noise2 } from '../ground/noise.js';
import { createDebrisMap } from '../materials/debris-map.js';
import { createHeapMaterial, createPieceMaterial } from '../materials/rubble.js';
import { coreColor, lumpsOf } from './debris.js';
import { PITCH, createRubble } from './rubble.js';
import { ROW, UNIT_BOX, UNIT_SLAB, shapeTable } from './shapes.js';

// Wider than a house block needs: with blocks of 80 m the rubble would take more than 40 draws.
const BLOCK = 96;
const SHIFT = 48;
const SHOWN = 0.035;
const BURIED = 0.07;
// From further off a brick is under two pixels and only speckles the mounds.
const SMALL_SEEN = 110;
const STRIDE = 20;

// Greyed as materials/solid.js greys a wall, or the heap would not match the walls it fell from.
function paintOf(b) {
  const { wall } = styleOf(b);
  const grey = wall[0] * 0.3 + wall[1] * 0.59 + wall[2] * 0.11;
  return wall.map((v, i) => (grey + (v - grey) * 0.74) * [0.9, 0.87, 0.82][i]);
}

export const afterGround = (x, z) => surfaceAt(x, z, 60);

const keyOf = (x, z) => `${Math.floor((x + SHIFT) / BLOCK)} ${Math.floor((z + SHIFT) / BLOCK)}`;

const widened = (bounds, x, y, z) => {
  const { low, high } = bounds;
  [low[0], low[1], low[2]] = [Math.min(low[0], x), Math.min(low[1], y), Math.min(low[2], z)];
  [high[0], high[1], high[2]] = [Math.max(high[0], x), Math.max(high[1], y), Math.max(high[2], z)];
};
const unbounded = () => ({ low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] });

function sphereOf({ low, high }, room) {
  const middle = new Vector3(...low).add(new Vector3(...high)).multiplyScalar(0.5);
  return new Sphere(middle, middle.distanceTo(new Vector3(...high)) + room);
}

function skins(rubble, paints) {
  const blocks = new Map();
  const { x0, z0, nx, nz, high, owner, houses } = rubble;
  const block = (x, z) => {
    const key = keyOf(x, z);
    if (!blocks.has(key)) blocks.set(key, { number: blocks.size + 1, position: [], normal: [], core: [], paint: [], rise: [], index: [], ...unbounded() });
    return blocks.get(key);
  };
  const nearest = (i, j) => {
    for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const k = (j + c) * nx + i + a;
      if (owner[k] >= 0) return owner[k];
    }
    return 0;
  };
  // Which block a corner was last made for and its number there; on a seam it may be made twice, to the same values.
  const [madeFor, numbers] = [new Uint8Array(nx * nz), new Int32Array(nx * nz)];
  const corner = (into, i, j) => {
    const k = j * nx + i;
    if (madeFor[k] === into.number) return numbers[k];
    const [x, z] = [x0 + i * PITCH, z0 + j * PITCH];
    const top = (a, c) => rubble.node(Math.max(0, Math.min(nx - 1, a)), Math.max(0, Math.min(nz - 1, c)));
    const [sx, sz] = [(top(i + 1, j) - top(i - 1, j)) / (2 * PITCH), (top(i, j + 1) - top(i, j - 1)) / (2 * PITCH)];
    const size = Math.sqrt(sx * sx + 1 + sz * sz);
    // Under the ground where nothing lies, so that the heap runs out into the street without an edge.
    const y = rubble.node(i, j) - (high[k] < SHOWN ? BURIED : 0);
    const index = owner[k] >= 0 ? owner[k] : nearest(i, j);
    const b = houses[index];
    const tone = 1 + 0.2 * noise2(x / 1.9, z / 1.9, 71);
    const core = coreColor(b);
    const paint = paints[index];
    const id = into.position.length / 3;
    into.position.push(x, y, z);
    into.normal.push(-sx / size, 1 / size, -sz / size);
    into.core.push(core[0] * tone, core[1] * tone, core[2] * tone);
    into.paint.push(paint[0], paint[1], paint[2]);
    into.rise.push(b.fate.arrival + 0.12 * (1 + noise2(x / 3, z / 3, 72)), high[k] + 0.8);
    widened(into, x, y, z);
    madeFor[k] = into.number;
    numbers[k] = id;
    return id;
  };
  for (let j = 0; j + 1 < nz; j++) {
    for (let i = 0; i + 1 < nx; i++) {
      const k = j * nx + i;
      if (Math.max(high[k], high[k + 1], high[k + nx], high[k + nx + 1]) < SHOWN) continue;
      const into = block(x0 + i * PITCH, z0 + j * PITCH);
      const [a, c, d, e] = [corner(into, i, j), corner(into, i + 1, j), corner(into, i, j + 1), corner(into, i + 1, j + 1)];
      into.index.push(a, d, c, c, d, e);
    }
  }
  return [...blocks.values()];
}

const NONE = [0, 0, 0];

// One row of numbers a piece, the big ones of a block first, so that the small ones can be left out by drawing fewer.
function pieces(rubble, paints, buildings) {
  const blocks = new Map();
  let count = 0;
  rubble.houses.forEach((b, index) => {
    for (const lump of lumpsOf(rubble, index, rubble, paints[index], buildings)) {
      count++;
      const [x, y, z] = lump.at;
      const key = `${keyOf(x, z)} ${lump.shape === 'slab' ? 'slab' : 'box'}`;
      let into = blocks.get(key);
      if (!into) blocks.set(key, (into = { slab: lump.shape === 'slab', big: [], small: [] }));
      (lump.big ? into.big : into.small).push(lump);
      lump.sink = lump.top - rubble.ground(x, z) + 0.4;
      lump.arrival = b.fate.arrival + 0.3 * (0.5 + 0.5 * noise2(x, z, 73));
    }
  });
  const made = [...blocks.values()].map(({ slab, big, small }) => {
    const all = [...big, ...small];
    const data = new Float32Array(all.length * STRIDE);
    const bounds = unbounded();
    let room = 0;
    all.forEach((lump, i) => {
      const { at, row, turn, size, look, color, arrival, sink } = lump;
      const paint = lump.paint ?? NONE;
      const k = i * STRIDE;
      data[k] = at[0]; data[k + 1] = at[1]; data[k + 2] = at[2]; data[k + 3] = row * ROW;
      data[k + 4] = turn[0]; data[k + 5] = turn[1]; data[k + 6] = turn[2]; data[k + 7] = turn[3];
      data[k + 8] = size[0]; data[k + 9] = size[1]; data[k + 10] = size[2]; data[k + 11] = look;
      data[k + 12] = color[0]; data[k + 13] = color[1]; data[k + 14] = color[2]; data[k + 15] = arrival;
      data[k + 16] = paint[0]; data[k + 17] = paint[1]; data[k + 18] = paint[2]; data[k + 19] = sink;
      widened(bounds, at[0], at[1], at[2]);
      room = Math.max(room, size[0], size[1], size[2]);
    });
    return { slab, data, count: all.length, big: big.length, sphere: sphereOf(bounds, room) };
  });
  return { blocks: made, count };
}

function skinOf(data) {
  const made = new BufferGeometry();
  for (const [name, width] of [['position', 3], ['normal', 3], ['core', 3], ['paint', 3], ['rise', 2]]) made.setAttribute(name, new BufferAttribute(new Float32Array(data[name]), width));
  made.setIndex(new BufferAttribute(new Uint32Array(data.index), 1));
  made.boundingSphere = sphereOf(data, 0);
  return made;
}

function herdOf({ slab, data, count, sphere }) {
  const unit = slab ? UNIT_SLAB : UNIT_BOX;
  const made = new InstancedBufferGeometry();
  made.setAttribute('position', new BufferAttribute(unit.position, 3));
  // Never read, because the material turns the normals of the table; without it three warns that it is missing.
  made.setAttribute('normal', new BufferAttribute(new Float32Array(unit.position.length), 3));
  const rows = new InstancedInterleavedBuffer(data, STRIDE);
  for (let i = 0; i < STRIDE / 4; i++) made.setAttribute(`row${i}`, new InterleavedBufferAttribute(rows, 4, i * 4));
  made.setIndex(new BufferAttribute(unit.index, 1));
  made.instanceCount = count;
  made.boundingSphere = sphere;
  return made;
}

export function rubbleData(buildings) {
  const rubble = createRubble(buildings, afterGround);
  const paints = rubble.houses.map(paintOf);
  const skin = skins(rubble, paints);
  const { blocks, count } = pieces(rubble, paints, buildings);
  const corners = skin.reduce((sum, data) => sum + data.position.length / 3, (UNIT_BOX.position.length + UNIT_SLAB.position.length) / 3);
  return { rubble, skin, blocks, count, corners };
}

export function createRubbleMeshes(buildings, fields, library, debris = createDebrisMap()) {
  const { rubble, skin, blocks, count, corners } = rubbleData(buildings);
  const heap = createHeapMaterial(fields, debris);
  const lumpy = createPieceMaterial(fields, library, shapeTable());
  const meshes = [];
  const herds = [];
  const add = (geometry, material) => {
    const mesh = new Mesh(geometry, material);
    Object.assign(mesh, { castShadow: true, receiveShadow: true, visible: false });
    meshes.push(mesh);
    return mesh;
  };
  for (const data of skin) if (data.index.length) add(skinOf(data), heap);
  for (const block of blocks) {
    const mesh = add(herdOf(block), lumpy);
    const herd = { mesh, block, shown: block.count };
    herds.push(herd);
    // The small ones throw no shadow: it would be drawn three times and be thinner than a shadow pixel.
    mesh.onBeforeShadow = () => { mesh.geometry.instanceCount = block.big; };
    mesh.onAfterShadow = () => { mesh.geometry.instanceCount = herd.shown; };
  }
  return {
    meshes, corners, count,
    // Not drawn at all before the hit, so that it costs nothing there.
    update(since, camera) {
      for (const mesh of meshes) mesh.visible = since >= 0;
      for (const herd of herds) {
        const { center, radius } = herd.block.sphere;
        herd.shown = center.distanceTo(camera.position) - radius < SMALL_SEEN ? herd.block.count : herd.block.big;
        herd.mesh.geometry.instanceCount = herd.shown;
      }
    },
    liftAt: (x, z, since) => (rubble.liftAt(x, z, since) > 0.05 ? rubble.ground(x, z) + rubble.liftAt(x, z, since) : -Infinity),
  };
}
