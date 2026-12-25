import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three/webgpu';
import { createFlight } from '../src/camera/flight.js';
import { boxOf, createWalls } from '../src/camera/walls.js';
import { createLayout } from '../src/city/layout.js';
import { groundHeight } from '../src/ground/height.js';
import { randomFrom } from '../src/ground/noise.js';

const keys = {};
const before = globalThis.addEventListener;
beforeAll(() => { globalThis.addEventListener = (type, heard) => { keys[type] = heard; }; });
afterAll(() => { globalThis.addEventListener = before; });

const boxes = createLayout().map(boxOf);
const insideOne = ([x, y, z]) => boxes.findIndex((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y > b.y0 && y < b.y1);

function flying() {
  const camera = new PerspectiveCamera(58, 16 / 9, 0.1, 9000);
  const flight = createFlight(camera, { addEventListener() {} }, { groundAt: groundHeight, walls: createWalls(boxes) });
  keys.keydown({ code: 'KeyW' });
  keys.keydown({ code: 'ShiftLeft' });
  return { camera, flight };
}

describe('the flying camera', () => {
  it('never ends inside a house and never under the ground, pushed at houses from many sides', () => {
    const { camera, flight } = flying();
    const random = randomFrom(3);
    const faults = [];
    let flights = 0;
    for (let n = 0; n < boxes.length; n += 3) {
      const box = boxes[n];
      const middle = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
      for (let side = 0; side < 6; side++) {
        const angle = (side / 6) * Math.PI * 2 + random();
        const [x, z] = [middle[0] + Math.cos(angle) * 22, middle[1] + Math.sin(angle) * 22];
        const from = [x, groundHeight(x, z) + 1.7 + (side % 3) * 6, z];
        if (insideOne(from) >= 0) continue;
        flight.view({ from, to: [middle[0], groundHeight(...middle) + random() * 4 - 1, middle[1]] });
        flights++;
        for (let k = 0; k < 60; k++) {
          flight.update(1 / 30);
          const at = camera.position.toArray();
          const hit = insideOne(at);
          if (hit >= 0 || at[1] < groundHeight(at[0], at[2]) + 0.3) {
            faults.push(`${hit >= 0 ? `inside box ${hit}` : 'under the ground'} at ${at.map((v) => v.toFixed(1))}, pushed at box ${n}`);
            break;
          }
        }
      }
    }
    expect(flights).toBeGreaterThan(150);
    expect(faults.slice(0, 6)).toEqual([]);
  });

  it('stays over the ground when pushed straight down', () => {
    const { camera, flight } = flying();
    for (const [x, z] of [[150, 4], [66, 20], [30, -40], [380, 25], [-40, 0]]) {
      flight.view({ from: [x, groundHeight(x, z) + 30, z], to: [x + 0.01, -50, z] });
      for (let k = 0; k < 90; k++) flight.update(1 / 30);
      const [px, py, pz] = camera.position.toArray();
      expect(py).toBeGreaterThanOrEqual(Math.max(groundHeight(px, pz), 0) + 0.3);
      expect(py).toBeLessThan(groundHeight(px, pz) + 25);
    }
  });
});
