import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Color, Scene, Vector3 } from 'three/webgpu';
import { float, uniform, vec2, vec3 } from 'three/tsl';
import { createCity } from '../src/city/city.js';
import { createLayout, inside } from '../src/city/layout.js';
import { NAVE, TOWER } from '../src/city/church.js';
import { PROPS } from '../src/city/props.js';
import { BEDS, KIOSK, STALLS, TERRACES } from '../src/city/square.js';
import { FOUNTAIN, propPlaces } from '../src/city/street.js';
import { createWriter } from '../src/city/writer.js';
import { walkHeight } from '../src/ground/height.js';
import { createDustMap } from '../src/materials/dusted.js';
import { createLampField } from '../src/materials/lamplight.js';
import { LAYERS } from '../src/materials/library.js';

// The page builds its pictures of signs and leaves on a canvas, and there is none here.
const context = new Proxy({}, { get: (held, key) => (key in held ? held[key] : () => ({ addColorStop() {} })) });
beforeAll(() => { globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) }; });
afterAll(() => { delete globalThis.document; });

describe('the whole town', () => {
  it('is built without a fault, and every corner is a number', async () => {
    const scene = new Scene();
    const sun = new Vector3(-0.9, 0.1, 0.3).normalize();
    const sky = { sun, sunNode: uniform(sun), sunLight: 11, haze: uniform(new Color(1, 1, 1)), skyAt: (v) => v };
    const library = { means: LAYERS.map(() => [0.5, 0.5, 0.5]), layer: () => ({ color: vec3(0.5), slope: vec2(0), ao: float(1), rough: float(0.8) }) };
    const fields = { dust: createDustMap(), lamps: createLampField({ data: new Float32Array(4), width: 1, height: 1 }) };
    await createCity({ scene, buildings: createLayout(), library, fields, sky, say: async () => {} });
    const meshes = scene.children.filter((one) => one.isMesh);
    expect(meshes.length).toBeGreaterThan(100);
    const broken = meshes.filter((mesh) => !mesh.geometry.getAttribute('position').array.every(Number.isFinite));
    expect(broken.length).toBe(0);
  }, 60000);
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
