import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { shakeAt, shotAt } from '../src/camera/film.js';
import { VIEWS } from '../src/camera/views.js';
import { boxOf } from '../src/camera/walls.js';
import { createLayout } from '../src/city/layout.js';
import { TARGETS, headDrift, stemAt } from '../src/cloud/grid.js';
import { HIT_POINT } from '../src/event/script.js';
import { walkHeight } from '../src/ground/height.js';

const boxes = createLayout().map(boxOf);
const all = Object.entries(VIEWS);

describe('the camera of an untouched view after the hit', () => {
  it('starts where the view stands and holds for 1.2 s', () => {
    for (const [name, spot] of all) {
      for (const since of [0.001, 0.6, 1.2]) expect(shotAt(spot, since).from, `${name} at ${since} s`).toEqual(spot.from);
    }
  });

  it('moves without a jump or a jerk', () => {
    for (const [name, spot] of all) {
      let before = null;
      let speed = null;
      for (let since = 0.05; since < 240; since += 0.1) {
        const { from, to, fov } = shotAt(spot, since);
        const pose = [...from, ...to, fov];
        if (before) {
          const now = pose.map((v, k) => (v - before[k]) / 0.1);
          expect(Math.max(...now.map(Math.abs)), `${name} at ${since.toFixed(1)} s goes too fast`).toBeLessThan(25);
          if (speed) expect(Math.max(...now.map((v, k) => Math.abs(v - speed[k]))), `${name} at ${since.toFixed(1)} s changes speed at once: give the keys in camera/film.js more time`).toBeLessThan(2);
          speed = now;
        }
        before = pose;
      }
    }
  });

  it('never goes through a house, a tree or the hill', () => {
    const faults = [];
    for (const [name, spot] of all) {
      for (let since = 0.1; since < 240; since += 0.25) {
        const [x, y, z] = shotAt(spot, since).from;
        // Near its start it stands where the view does, a little over the terrace's own floor.
        const moved = Math.hypot(x - spot.from[0], y - spot.from[1], z - spot.from[2]) > 8;
        const low = moved && y < Math.max(walkHeight(x, z), 0) + 9;
        const hit = boxes.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1 && y < b.y1 + 2);
        if (low || (moved && hit)) faults.push(`${name} at ${since.toFixed(1)} s: ${[x, y, z].map((v) => v.toFixed(0))}`);
      }
    }
    expect(faults.slice(0, 5)).toEqual([]);
  });

  it('holds the whole cloud, foot to head, at 10, 30 and 60 s', () => {
    for (const id of ['terrace', 'above']) {
      for (const [since, top] of TARGETS.filter(([s]) => s >= 10)) {
        const { from, to, fov } = shotAt(VIEWS[id], since);
        const camera = new PerspectiveCamera(fov, 16 / 9, 1, 9000);
        camera.position.set(...from);
        camera.lookAt(...to);
        camera.updateMatrixWorld();
        const [dx, , dz] = headDrift(since);
        for (const [part, point] of [['foot', HIT_POINT], ['head', [HIT_POINT[0] + dx, HIT_POINT[1] + top, HIT_POINT[2] + dz]]]) {
          const seen = new Vector3(...point).project(camera);
          expect(Math.abs(seen.y), `${id}: ${part} of the cloud at ${since} s is out of the picture`).toBeLessThan(0.97);
          expect(Math.abs(seen.x), `${id}: ${part} of the cloud at ${since} s is out of the picture`).toBeLessThan(0.97);
        }
      }
    }
  });

  it('holds the high head at 60 and 80 s and the town under the late veils on view 1', () => {
    const projected = (since, point) => {
      const { from, to, fov } = shotAt(VIEWS.terrace, since);
      const camera = new PerspectiveCamera(fov, 16 / 9, 1, 9000);
      camera.position.set(...from);
      camera.lookAt(...to);
      camera.updateMatrixWorld();
      return new Vector3(...point).project(camera);
    };
    for (const [since, top] of [[60, 540], [80, 555]]) {
      const [dx, , dz] = headDrift(since);
      const seen = projected(since, [HIT_POINT[0] + dx, top, HIT_POINT[2] + dz]);
      expect(seen.y, `the head is cut at ${since} s: tilt up or widen the terrace keys in camera/film.js`).toBeLessThan(0.85);
    }
    for (const since of [100, 130, 150, 170]) {
      const seen = projected(since, HIT_POINT);
      expect(Math.max(Math.abs(seen.x), Math.abs(seen.y)), `the town is out of the picture at ${since} s`).toBeLessThan(0.8);
    }
  });

  it('shakes once as the blast arrives, briefly, and the same every time', () => {
    const { from } = VIEWS.terrace;
    expect(shakeAt(from, 0.5)).toEqual([0, 0]);
    expect(Math.abs(shakeAt(from, 0.8)[0])).toBeGreaterThan(0);
    expect(shakeAt(from, 1.4)).toEqual([0, 0]);
    expect(shakeAt(from, 0.8)).toEqual(shakeAt(from, 0.8));
  });
});

describe('the lean and the stem', () => {
  it('carry the head far enough to be seen from 25 s, with a stem 60 to 90 m wide', () => {
    expect(Math.hypot(...headDrift(3))).toBe(0);
    expect(Math.hypot(...headDrift(25))).toBeGreaterThan(40);
    expect(headDrift(60)[0]).toBeGreaterThan(100);
    for (const since of [10, 30, 60]) {
      expect(stemAt(since) * 2).toBeGreaterThanOrEqual(60);
      expect(stemAt(since) * 2).toBeLessThanOrEqual(90);
    }
  });
});
