import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Color, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu';
import { float, uniform, vec2, vec3 } from 'three/tsl';
import { GONE_REACH, createStrike } from '../src/blast/strike.js';
import { createCity, writeBuildings } from '../src/city/city.js';
import { parkedCars } from '../src/cars/cars.js';
import { createLayout, inside } from '../src/city/layout.js';
import { CHURCH_ID, NAVE, TOWER } from '../src/city/church.js';
import { GONE, createPieces } from '../src/city/pieces.js';
import { HIT_AT } from '../src/event/script.js';
import { PROPS } from '../src/city/props.js';
import { BEDS, KIOSK, STALLS, TERRACES } from '../src/city/square.js';
import { FOUNTAIN, propPlaces } from '../src/city/street.js';
import { createWriter } from '../src/city/writer.js';
import { HEAD, KEY_WORDS, MAGIC, PART_WORDS, RATE, VERSION, packKey, packPart, sumOf } from '../src/damage/fall-file.js';
import { afterGround } from '../src/damage/rubble-mesh.js';
import { isRuin } from '../src/damage/rubble.js';
import { HIT, walkHeight } from '../src/ground/height.js';
import { createDustMap } from '../src/materials/dusted.js';
import { createLampField } from '../src/materials/lamplight.js';
import { LAYERS } from '../src/materials/library.js';

// The page builds its pictures of signs and leaves on a canvas, and there is none here.
const context = new Proxy({}, { get: (held, key) => (key in held ? held[key] : () => ({ addColorStop() {} })) });
beforeAll(() => { globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) }; });
afterAll(() => { delete globalThis.document; });

const SIGNS = { names: ['shop'], posters: Array(8).fill(0), corners: () => Array(4).fill([0, 0, 0, 0]) };

// Made up and not a bake, which takes far longer than a test may: every part is flung 25 m when the front reaches it.
function madeFall() {
  const pieces = createPieces();
  const buildings = createLayout();
  for (const one of writeBuildings(pieces, buildings, SIGNS).work) one();
  const houses = buildings.filter(isRuin).map((b) => b.id);
  const wanted = new Set(houses);
  const parts = pieces.list.filter((p) => p.falls !== undefined && p.box && wanted.has(p.building));
  const words = new Uint32Array(HEAD + houses.length + parts.length * (PART_WORDS + 2 * KEY_WORDS));
  words.set([MAGIC, VERSION, sumOf(pieces.list, houses, { ground: afterGround, cars: parkedCars(buildings) }), houses.length, parts.length, 0, parts.length * 2]);
  words.set(houses, HEAD);
  const rows = HEAD + houses.length;
  const keys = rows + parts.length * PART_WORDS;
  parts.forEach((p, n) => {
    packPart(words, rows + n * PART_WORDS, p.id, null, n * 2, 2);
    const go = Math.round(p.falls * RATE);
    packKey(words, keys + n * 2 * KEY_WORDS, go, 0, [0, 0, 0], [0, 0, 0, 1]);
    packKey(words, keys + (n * 2 + 1) * KEY_WORDS, go + 2 * RATE, 0, [20, 0, -15], [0, 0, 0, 1]);
  });
  return words.buffer;
}

async function townWith(fall) {
  const scene = new Scene();
  const sun = new Vector3(-0.9, 0.1, 0.3).normalize();
  const sky = { sun, sunNode: uniform(sun), sunLight: 11, haze: uniform(new Color(1, 1, 1)), skyAt: (v) => v };
  const library = { means: LAYERS.map(() => [0.5, 0.5, 0.5]), layer: () => ({ color: vec3(0.5), slope: vec2(0), ao: float(1), rough: float(0.8) }) };
  const buildings = createLayout();
  const strike = createStrike();
  const fields = { dust: createDustMap(), strike, lamps: createLampField({ data: new Float32Array(4), width: 1, height: 1 }, strike, buildings) };
  const city = await createCity({ scene, buildings, library, fields, sky, say: async () => {}, fall });
  return { city, buildings, meshes: scene.children.filter((one) => one.isMesh) };
}

function theMiddleGoes(city) {
  const { pieces } = city;
  const camera = new PerspectiveCamera(58, 1.7, 0.1, 9000);
  const state = () => new Float32Array(pieces.dump()).slice();
  city.update(camera, 0);
  const first = state();
  city.update(camera, HIT_AT + 0.05);
  const near = pieces.list.filter(({ building, at: [x, , z] }) => (building === -1 && Math.hypot(x - HIT.x, z - HIT.z) < GONE_REACH) || building === CHURCH_ID);
  expect(near.length).toBeGreaterThan(300);
  const left = near.filter((p) => pieces.where(p.id).state !== GONE);
  expect(left.map((p) => `${p.kind} at ${p.at.map((v) => v.toFixed(0))}`), 'give it to struckPieces in blast/strike.js').toEqual([]);
  const houses = pieces.list.filter((p) => p.building >= 0);
  const gone = () => houses.filter((p) => pieces.where(p.id).state === GONE).map((p) => p.id);
  expect(gone()).toEqual(houses.filter((p) => p.falls <= 0.05 && !p.kept).map((p) => p.id));
  city.update(camera, 40);
  expect(gone()).toEqual(houses.filter((p) => p.falls !== undefined && !p.kept).map((p) => p.id));
  // Or a house would vanish as before, with nothing of it left to fall.
  expect(houses.filter((p) => p.kept).length).toBeGreaterThan(30000);
  city.restart();
  city.update(camera, 0);
  expect(state()).toEqual(first);
  city.update(camera, 40);
  city.update(camera, 3);
  expect(state()).toEqual(first);
}

// A mesh that leaves the picture takes all it draws with it, also a part thrown far from its house.
function nothingCulledAway({ pieces: { list }, fall }, meshes) {
  const outside = [];
  const rest = new Array(7);
  for (const mesh of meshes) {
    const ids = mesh.geometry.getAttribute('piece');
    if (!ids || mesh.geometry.isInstancedBufferGeometry) continue;
    const { center, radius } = mesh.geometry.boundingSphere;
    for (const id of new Set(ids.array)) {
      if (!fall.bodies.has(id)) continue;
      fall.poseAt(id, 1000, rest);
      const over = Math.hypot(rest[0] - center.x, rest[1] - center.y, rest[2] - center.z) - radius;
      if (over > 0) outside.push(`${list[id].kind} of house ${list[id].building} lies ${over.toFixed(1)} m outside its mesh's sphere: grow it in city/city.js`);
    }
  }
  expect(outside.slice(0, 6)).toEqual([]);
}

describe('the whole town', () => {
  it('is built without a fault, and every corner is a number', async () => {
    const { city, meshes } = await townWith(madeFall());
    expect(meshes.length).toBeGreaterThan(100);
    const broken = meshes.filter((mesh) => !mesh.geometry.getAttribute('position').array.every(Number.isFinite));
    expect(broken.length).toBe(0);
    nothingCulledAway(city, meshes);
    theMiddleGoes(city);
  }, 90000);

  it('stays standing, and says so once, when the fall file does not fit it', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    const file = madeFall();
    new Uint32Array(file)[2] += 1;
    const { city, buildings } = await townWith(file);
    expect(said.mock.calls.map(([line]) => line)).toEqual([expect.stringContaining('npm run bake')]);
    said.mockRestore();
    city.update(new PerspectiveCamera(58, 1.7, 0.1, 9000), HIT_AT + 40);
    const ruins = new Set(buildings.filter(isRuin).map((b) => b.id));
    const houses = city.pieces.list.filter((p) => ruins.has(p.building) && p.falls !== undefined && p.box);
    expect(houses.length).toBeGreaterThan(30000);
    expect(houses.filter((p) => city.pieces.where(p.id).state === GONE).length).toBe(0);
  }, 90000);
});

describe('the things that stand about', () => {
  const buildings = createLayout();
  const places = propPlaces(buildings);

  it('each have their foot at the bottom of their shape', () => {
    for (const [kind, { size, write }] of Object.entries(PROPS)) {
      const writer = createWriter({ instanced: true });
      writer.set({ middle: [0, size[1] / 2, 0] });
      write(writer);
      const position = writer.geometry().getAttribute('position');
      let low = Infinity;
      for (let i = 0; i < position.count; i++) low = Math.min(low, position.getY(i) + size[1] / 2);
      // A boat's keel rises from the middle of its box, and it lies on the water or heeled on the sand.
      if (!/boat/i.test(kind)) expect(Math.abs(low), `${kind} floats or sinks: start its shape at y = 0`).toBeLessThan(0.05);
    }
  });

  it('are set on the ground, the pier or something that stands on it', () => {
    const lifted = places.filter((p) => p.base !== undefined && Math.abs(p.base - walkHeight(p.x, p.z)) > 0.05);
    expect(lifted.map((p) => `${p.kind} at ${p.x}, ${p.z}`), 'give base the value of walkHeight there').toEqual([]);
  });

  it('are in no house, church or fountain', () => {
    const solid = [...buildings, NAVE, TOWER];
    const stuck = places.filter((p) => p.kind !== 'fence' && (solid.some((b) => inside(b, p.x, p.z)) || Math.hypot(p.x - FOUNTAIN.x, p.z - FOUNTAIN.z) < 3.7));
    expect(stuck.map((p) => `${p.kind} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`), 'move it in propPlaces in street.js').toEqual([]);
    const stands = [...TERRACES, ...BEDS, ...STALLS.map(({ x, z }) => ({ x0: x - 1.45, x1: x + 1.45, z0: z - 0.9, z1: z + 0.9 })), { x0: KIOSK.x - 1.65, x1: KIOSK.x + 1.65, z0: KIOSK.z - 1.65, z1: KIOSK.z + 1.65 }];
    const meets = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
    expect(stands.filter((one) => solid.some((b) => meets(one, b)))).toEqual([]);
  });
});
