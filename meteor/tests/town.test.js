import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Color, Scene, Vector3 } from 'three/webgpu';
import { float, uniform, vec2, vec3 } from 'three/tsl';
import { createCity } from '../src/city/city.js';
import { createLayout } from '../src/city/layout.js';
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
