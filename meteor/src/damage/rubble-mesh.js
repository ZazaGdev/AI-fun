import { BufferAttribute, BufferGeometry, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, Sphere, Vector3 } from 'three/webgpu';
import { styleOf } from '../city/buildings.js';
import { surfaceAt } from '../blast/crater.js';
import { GRAVITY } from '../blast/jets.js';
import { noise2 } from '../ground/noise.js';
import { cardLumps, createHeapMaterial, createPieceMaterial } from '../materials/rubble.js';
import { CUT } from './bend.js';
import { coreColor, lumpsOf } from './debris.js';
import { LUMP_STRIDE, lumpAt, pourLumps, skinTimes } from './pouring.js';
import { PITCH, createRubble } from './rubble.js';
import { ROW, UNIT_BOX, UNIT_SLAB, shapeTable } from './shapes.js';

// Wider than a house block needs: with blocks of 80 m the rubble would take more than 40 draws.
const BLOCK = 96;
const SHIFT = 48;
const SHOWN = 0.035;
const BURIED = 0.07;
// From further off a brick is under two pixels and only speckles the mounds.
const SMALL_SEEN = 110;
// The bake lays blocks of the insides in place of the lumps over this (scripts/fall/town.mjs), so both numbers agree.
const BLOCK_FROM = 0.4;
// materials/rubble.js reads a block's row by this order: home and shape row, home turn, size and look, colour and pose
// slot, paint and front.
const BLOCK_STRIDE = 20;

// Greyed as materials/solid.js greys a wall, or the heap would not match the walls it fell from.
function paintOf(b) {
  const { wall } = styleOf(b);
  const grey = wall[0] * 0.3 + wall[1] * 0.59 + wall[2] * 0.11;
  return wall.map((v, i) => (grey + (v - grey) * 0.74) * [0.9, 0.87, 0.82][i]);
}

export const afterGround = (x, z) => surfaceAt(x, z, 60);

// This file runs once, on the start, before the engine has made its loops fast. So no short lists are made and taken
// apart for every corner or piece, and the arrays of the skin have their size from the start.
const columnOf = (x) => Math.floor((x + SHIFT) / BLOCK);
const blockOf = (x, z) => columnOf(x) * 4096 + columnOf(z);

function widened(bounds, x, y, z) {
  const low = bounds.low, high = bounds.high;
  if (x < low[0]) low[0] = x;
  if (y < low[1]) low[1] = y;
  if (z < low[2]) low[2] = z;
  if (x > high[0]) high[0] = x;
  if (y > high[1]) high[1] = y;
  if (z > high[2]) high[2] = z;
}
const unbounded = () => ({ low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] });

function sphereOf({ low, high }, room) {
  const middle = new Vector3(...low).add(new Vector3(...high)).multiplyScalar(0.5);
  return new Sphere(middle, middle.distanceTo(new Vector3(...high)) + room);
}

const AROUND_X = [1, -1, 0, 0, 1, -1, 1, -1];
const AROUND_Z = [0, 0, 1, -1, 1, -1, -1, 1];

function skins(rubble, paints) {
  const { x0, z0, nx, nz, high, owner, houses, moveX, moveZ, cut } = rubble;
  const blocks = new Map();
  for (let j = 0; j + 1 < nz; j++) {
    for (let i = 0; i + 1 < nx; i++) {
      const k = j * nx + i;
      if (high[k] < SHOWN && high[k + 1] < SHOWN && high[k + nx] < SHOWN && high[k + nx + 1] < SHOWN) continue;
      const key = blockOf(x0 + i * PITCH, z0 + j * PITCH);
      let cells = blocks.get(key);
      if (!cells) blocks.set(key, (cells = []));
      cells.push(k);
    }
  }
  const nearest = (k) => {
    for (let n = 0; n < 8; n++) {
      const to = k + AROUND_Z[n] * nx + AROUND_X[n];
      if (owner[to] >= 0) return owner[to];
    }
    return 0;
  };
  const cores = houses.map(coreColor);
  // Which block a corner was last numbered for, and its number there.
  const madeFor = new Uint8Array(nx * nz), numbers = new Int32Array(nx * nz), list = new Int32Array(nx * nz);
  let block = 0;
  return [...blocks.values()].map((cells) => {
    block++;
    const index = new Uint32Array(cells.length * 6);
    let count = 0;
    const numberOf = (k) => {
      if (madeFor[k] !== block) {
        madeFor[k] = block;
        numbers[k] = count;
        list[count++] = k;
      }
      return numbers[k];
    };
    for (let n = 0; n < cells.length; n++) {
      const k = cells[n];
      const a = numberOf(k), c = numberOf(k + 1), d = numberOf(k + nx), e = numberOf(k + nx + 1);
      const at = n * 6;
      index[at] = a; index[at + 1] = d; index[at + 2] = c; index[at + 3] = c; index[at + 4] = d; index[at + 5] = e;
    }
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3);
    const core = new Float32Array(count * 3), paint = new Float32Array(count * 3), grow = new Float32Array(count * 3);
    const made = { position, normal, core, paint, grow, nodes: list.slice(0, count), index, ...unbounded() };
    for (let id = 0; id < count; id++) {
      const k = list[id];
      const i = k % nx, j = (k - i) / nx;
      const x = x0 + i * PITCH + moveX[k], z = z0 + j * PITCH + moveZ[k];
      // Not across the step inside a wall, or the skin beside it would be lit as a cliff.
      const west = i > 0 && !(cut[k] & CUT.west) ? i - 1 : i, east = i < nx - 1 && !(cut[k] & CUT.east) ? i + 1 : i;
      const north = j > 0 && !(cut[k] & CUT.north) ? j - 1 : j, south = j < nz - 1 && !(cut[k] & CUT.south) ? j + 1 : j;
      const wide = (east - west) * PITCH + moveX[k + east - i] - moveX[k + west - i];
      const deep = (south - north) * PITCH + moveZ[k + (south - j) * nx] - moveZ[k + (north - j) * nx];
      const sx = wide > 0.05 ? (rubble.node(east, j) - rubble.node(west, j)) / wide : 0;
      const sz = deep > 0.05 ? (rubble.node(i, south) - rubble.node(i, north)) / deep : 0;
      const size = Math.sqrt(sx * sx + 1 + sz * sz);
      // Under the ground where nothing lies, so that the heap runs out into the street without an edge.
      const y = rubble.node(i, j) - (high[k] < SHOWN ? BURIED : 0);
      const house = owner[k] >= 0 ? owner[k] : nearest(k);
      const tone = 1 + 0.2 * noise2(x / 1.9, z / 1.9, 71);
      const inside = cores[house], outside = paints[house];
      const three = id * 3;
      position[three] = x; position[three + 1] = y; position[three + 2] = z;
      normal[three] = -sx / size; normal[three + 1] = 1 / size; normal[three + 2] = -sz / size;
      core[three] = inside[0] * tone; core[three + 1] = inside[1] * tone; core[three + 2] = inside[2] * tone;
      paint[three] = outside[0]; paint[three + 1] = outside[1]; paint[three + 2] = outside[2];
      // As deep under the ground as the edge of the heap, or the skin that has not begun to grow would flicker through it.
      grow[three + 2] = rubble.node(i, j) - high[k] - BURIED;
      widened(made, x, y, z);
    }
    return made;
  });
}

const NONE = [0, 0, 0];
const FROM = new Array(7);

// One row of numbers a piece, the big ones of a block first, so that the small ones can be left out by drawing fewer.
function pieces(rubble, paints, buildings) {
  const blocks = new Map();
  let count = 0;
  for (let index = 0; index < rubble.houses.length; index++) {
    const b = rubble.houses[index];
    const lumps = lumpsOf(rubble, index, rubble, paints[index], buildings);
    count += lumps.length;
    for (let n = 0; n < lumps.length; n++) {
      const lump = lumps[n];
      const x = lump.at[0], z = lump.at[2];
      const slab = lump.shape === 'slab';
      const key = blockOf(x, z) * 2 + (slab ? 1 : 0);
      let into = blocks.get(key);
      if (!into) blocks.set(key, (into = { slab, big: [], small: [] }));
      (lump.big ? into.big : into.small).push(lump);
    }
  }
  const made = [...blocks.values()].map(({ slab, big, small }) => {
    const all = big.concat(small);
    const data = new Float32Array(all.length * LUMP_STRIDE);
    const houses = new Int32Array(all.length);
    const bounds = unbounded();
    let room = 0;
    all.forEach((lump, i) => {
      const { at, row, turn, size, look, color, house } = lump;
      const paint = lump.paint ?? NONE;
      const k = i * LUMP_STRIDE;
      data[k] = at[0]; data[k + 1] = at[1]; data[k + 2] = at[2]; data[k + 3] = row * ROW;
      data[k + 4] = turn[0]; data[k + 5] = turn[1]; data[k + 6] = turn[2]; data[k + 7] = turn[3];
      data[k + 8] = size[0]; data[k + 9] = size[1]; data[k + 10] = size[2]; data[k + 11] = look;
      data[k + 12] = color[0]; data[k + 13] = color[1]; data[k + 14] = color[2];
      data[k + 16] = paint[0]; data[k + 17] = paint[1]; data[k + 18] = paint[2];
      houses[i] = house;
      widened(bounds, at[0], at[1], at[2]);
      room = Math.max(room, size[0], size[1], size[2]);
    });
    return { slab, data, houses, count: all.length, big: big.length, sphere: sphereOf(bounds, room), room };
  });
  return { blocks: made, count };
}

/** Gives the skin and the lumps of `data` their times and paths, after `paths` of the parts of `list` are known. */
export function settleRubble(data, buildings, list, paths) {
  const { rubble, skin, blocks } = data;
  const times = skinTimes(rubble, list, paths);
  rubble.grow(times);
  for (const { grow, nodes } of skin) {
    for (let id = 0; id < nodes.length; id++) {
      grow[id * 3] = times.start[nodes[id]];
      grow[id * 3 + 1] = times.span[nodes[id]];
    }
  }
  pourLumps(blocks, rubble, list, paths, buildings, times);
  for (const block of blocks) {
    const { data: rows, count, room } = block;
    const bounds = unbounded();
    for (let n = 0; n < count; n++) {
      const k = n * LUMP_STRIDE;
      const x = rows[k], y = rows[k + 1], z = rows[k + 2];
      widened(bounds, x, y, z);
      lumpAt(rows, n, rows[k + 23], FROM);
      // The top of the throw too, which lies over the way from where it starts.
      const up = Math.max(0, rows[k + 21]);
      widened(bounds, FROM[0], FROM[1] + (up * up) / (2 * GRAVITY), FROM[2]);
    }
    block.thrown = sphereOf(bounds, room);
  }
}

function skinOf(data) {
  const made = new BufferGeometry();
  // The arrays themselves and no copies, because the times are written into them after the meshes are made.
  for (const [name, width] of [['position', 3], ['normal', 3], ['core', 3], ['paint', 3], ['grow', 3]]) made.setAttribute(name, new BufferAttribute(data[name], width));
  made.setIndex(new BufferAttribute(data.index, 1));
  made.boundingSphere = sphereOf(data, 0);
  return made;
}

function herdOf({ slab, data, count, sphere }, stride = LUMP_STRIDE) {
  const unit = slab ? UNIT_SLAB : UNIT_BOX;
  const made = new InstancedBufferGeometry();
  made.setAttribute('position', new BufferAttribute(unit.position, 3));
  // Never read, because the material turns the normals of the table; without it three warns that it is missing.
  made.setAttribute('normal', new BufferAttribute(new Float32Array(unit.position.length), 3));
  const rows = new InstancedInterleavedBuffer(data, stride);
  for (let i = 0; i < stride / 4; i++) made.setAttribute(`row${i}`, new InterleavedBufferAttribute(rows, 4, i * 4));
  made.setIndex(new BufferAttribute(unit.index, 1));
  made.instanceCount = count;
  made.boundingSphere = sphere;
  return made;
}

function smallOf({ slab, data, houses, count, room, sphere, thrown }) {
  const kept = [];
  for (let n = 0; n < count; n++) {
    const k = n * LUMP_STRIDE;
    if (Math.max(data[k + 8], data[k + 9], data[k + 10]) <= BLOCK_FROM) kept.push(n);
  }
  const rows = new Float32Array(kept.length * LUMP_STRIDE);
  kept.forEach((n, i) => rows.set(data.subarray(n * LUMP_STRIDE, (n + 1) * LUMP_STRIDE), i * LUMP_STRIDE));
  return { slab, data: rows, houses: Int32Array.from(kept, (n) => houses[n]), count: kept.length, big: 0, sphere, thrown, room };
}

// Grouped as the lumps are, so that a group out of sight is culled, and with the big ones first, so that from far off
// the others can be left out.
function insides(baked, slotOf) {
  const groups = new Map();
  baked.blocks.forEach((block, n) => {
    const key = blockOf(block.home[0], block.home[2]) * 2 + (block.slab ? 1 : 0);
    let into = groups.get(key);
    if (!into) groups.set(key, (into = { slab: block.slab, big: [], small: [] }));
    (Math.max(...block.size) > 0.5 ? into.big : into.small).push({ block, n });
  });
  return [...groups.values()].map(({ slab, big, small }) => {
    const all = big.concat(small);
    const data = new Float32Array(all.length * BLOCK_STRIDE);
    const bounds = unbounded();
    for (const { block: { home } } of all) widened(bounds, ...home);
    const sphere = sphereOf(bounds, 0);
    let radius = sphere.radius, room = 0;
    all.forEach(({ block, n }, i) => {
      const { id, home, turn, size, look, color, paint, row, front } = block;
      data.set([...home, row * ROW, ...turn, ...size, look, ...color, slotOf(n), ...paint, front], i * BLOCK_STRIDE);
      room = Math.max(room, ...size);
      radius = Math.max(radius, baked.farthestFrom(id, sphere.center.toArray()));
    });
    return { slab, data, count: all.length, big: big.length, sphere, thrown: new Sphere(sphere.center, radius + room) };
  });
}

export function rubbleData(buildings) {
  const rubble = createRubble(buildings, afterGround);
  const paints = rubble.houses.map(paintOf);
  const skin = skins(rubble, paints);
  const { blocks, count } = pieces(rubble, paints, buildings);
  const corners = skin.reduce((sum, data) => sum + data.position.length / 3, (UNIT_BOX.position.length + UNIT_SLAB.position.length) / 3);
  return { rubble, skin, blocks, count, corners };
}

export function createRubbleMeshes(buildings, fields, library, debris) {
  const data = rubbleData(buildings);
  const { rubble, skin, blocks, count, corners } = data;
  const heap = createHeapMaterial(fields, debris);
  const table = shapeTable();
  const lumpy = createPieceMaterial(fields, library, table);
  const meshes = [];
  const herds = [];
  let falling = false;
  const add = (geometry, material) => {
    const mesh = new Mesh(geometry, material);
    Object.assign(mesh, { castShadow: true, receiveShadow: true, visible: false });
    meshes.push(mesh);
    return mesh;
  };
  for (const data of skin) if (data.index.length) add(skinOf(data), heap);
  const herdFrom = (block, material, stride) => {
    const mesh = add(herdOf(block, stride), material);
    mesh.geometry.boundingSphere = block.thrown;
    const herd = { mesh, block, shown: block.count };
    herds.push(herd);
    // The small ones throw no shadow: it would be drawn three times and be thinner than a shadow pixel.
    mesh.onBeforeShadow = () => { mesh.geometry.instanceCount = block.big; };
    mesh.onAfterShadow = () => { mesh.geometry.instanceCount = herd.shown; };
    return mesh;
  };
  const small = [];
  return {
    meshes, corners, count, rubble,
    /**
     * Only while loading: the times and paths never change afterwards. `fall` gives the baked fall and its blocks' places
     * on the card, or nothing, and then no rubble is drawn, because nothing comes down. Returns the meshes it made.
     */
    settle(list, paths, fall) {
      settleRubble(data, buildings, list, paths);
      if (!fall) return [];
      falling = true;
      const made = [];
      for (const block of blocks) {
        const kept = smallOf(block);
        if (!kept.count) continue;
        small.push(kept);
        made.push(herdFrom(kept, lumpy));
      }
      const inside = createPieceMaterial(fields, library, table, fall.nodes);
      for (const block of insides(fall.baked, fall.nodes.blockSlot)) made.push(herdFrom(block, inside, BLOCK_STRIDE));
      return made;
    },
    // Only for the page check that holds the card's copy of the paths to lumpAt.
    async cardLumps(renderer, since, every) {
      const rows = [], plain = [];
      for (const { data: given, count: many } of small) {
        for (let n = 0; n < many; n += every) {
          rows.push(...given.subarray(n * LUMP_STRIDE, (n + 1) * LUMP_STRIDE));
          plain.push(lumpAt(given, n, since) ?? null);
        }
      }
      return { card: await cardLumps(renderer, Float32Array.from(rows), since), plain };
    },
    // Not drawn at all before the hit, so that it costs nothing there.
    update(since, camera) {
      for (const mesh of meshes) mesh.visible = falling && since >= 0;
      for (const herd of herds) {
        const { center, radius } = herd.block.sphere;
        herd.shown = center.distanceTo(camera.position) - radius < SMALL_SEEN ? herd.block.count : herd.block.big;
        herd.mesh.geometry.instanceCount = herd.shown;
      }
    },
    liftAt: (x, z, since) => (falling && rubble.liftAt(x, z, since) > 0.05 ? rubble.ground(x, z) + rubble.liftAt(x, z, since) : -Infinity),
  };
}
