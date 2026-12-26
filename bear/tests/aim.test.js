import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FOV } from '../src/body/gait.js';
import { angleBetween, viewDirection } from '../src/day/aim.js';
import { chosenOf, inSight } from '../src/day/day.js';
import { CHOMP } from '../src/day/numbers.js';
import { dayToWorld } from '../src/fish/space.js';
import { poseAt } from '../src/play/pose.js';
import { createClock } from '../src/play/clock.js';
import { rayOf, viewOf } from '../src/play/view.js';

const still = (id, place, velocity = [0, 0, 0]) => ({ id, kind: 'salmon', place, arc: { from: 0, start: place, velocity, gravity: 0 } });

function fishingView(look) {
  const clock = createClock(1, { hazards: false });
  clock.runTo('fishing', 3);
  return viewOf(poseAt(clock.day.state), look);
}

function drawnAt(view, aspect, place) {
  const camera = new PerspectiveCamera(view.fov, aspect, 0.04, 400);
  camera.rotation.order = 'YXZ';
  camera.position.set(view.x, view.y, view.z);
  camera.rotation.set(view.pitch, view.yaw, view.roll);
  camera.updateMatrixWorld();
  const at = new Vector3(...dayToWorld(place)).project(camera);
  return { x: at.x, y: at.y };
}

const click = (view, aspect, things, point) => {
  const { yaw, pitch } = rayOf(view, point, aspect);
  return chosenOf(things, 0, yaw, pitch)?.id ?? null;
};

const PLACES = [[-0.9, -0.3, -1.2], [0.9, -0.3, -1.2], [0.1, 0.4, -1.4], [-0.2, -0.6, -1], [0, -0.2, -1.4]];
const SCREENS = [16 / 9, 21 / 9];

describe('the ray through the pointer', () => {
  it.each(SCREENS)('goes through the thing drawn under the pointer, on a screen %s wide', (aspect) => {
    for (const look of [{ yaw: 0, pitch: 0 }, { yaw: 0.35, pitch: 0.15 }, { yaw: -0.38, pitch: -0.2 }]) {
      const view = fishingView(look);
      for (const [k, place] of PLACES.entries()) {
        const point = drawnAt(view, aspect, place);
        const { yaw, pitch } = rayOf(view, point, aspect);
        expect(angleBetween(viewDirection(yaw, pitch), place), `place ${k}: see rayOf in src/play/view.js`).toBeLessThan(0.7);
        expect(click(view, aspect, [still(7, place)], point), `place ${k} is drawn at the pointer and not chosen`).toBe(7);
      }
    }
  });

  it('picks the one of two fish that was clicked', () => {
    const view = fishingView({ yaw: 0, pitch: 0 });
    const two = [still(1, [-0.25, -0.2, -1.3]), still(2, [0.05, -0.2, -1.3])];
    for (const fish of two) expect(click(view, 16 / 9, two, drawnAt(view, 16 / 9, fish.place))).toBe(fish.id);
  });

  it('takes a fish only from a click on it or close beside it', () => {
    const view = fishingView({ yaw: 0, pitch: 0 });
    const fish = still(1, [0.3, -0.2, -1.3], [0.2, 0.1, 0]);
    const most = CHOMP.on + Math.atan(CHOMP.body / 1.2) * (180 / Math.PI);
    for (let x = -1; x <= 1; x += 0.1) {
      for (let y = -0.9; y <= 0.9; y += 0.15) {
        const { yaw, pitch } = rayOf(view, { x, y }, 16 / 9);
        if (!chosenOf([fish], 0, yaw, pitch)) continue;
        const off = [-1, 0, 1].map((k) => angleBetween(viewDirection(yaw, pitch), fish.place.map((v, i) => v + fish.arc.velocity[i] * k * CHOMP.around)));
        expect(Math.min(...off)).toBeLessThanOrEqual(most);
      }
    }
  });

  it('takes the fish nearest to the ray from however far off with anywhere, and never a boot', () => {
    const fish = still(1, [0.6, -0.2, -1.2]);
    const other = still(2, [-0.9, -0.2, -1.2]);
    const boot = { ...still(3, [0, 0, -1.2]), kind: 'boot' };
    expect(chosenOf([boot, other, fish], 0, 0, 0, true).id).toBe(1);
    expect(chosenOf([boot], 0, 0, 0, true)).toBeNull();
  });

  it('takes nothing that the ledge hides, that is too far off or that is already on its way into the mouth', () => {
    expect(inSight([0, -1.5, -2])).toBe(false);
    expect(inSight([0, -1.2, -2])).toBe(true);
    expect(inSight([0, -0.89, -1]), 'a fish lying on the ledge').toBe(true);
    expect(inSight([0, -0.2, -3.7])).toBe(false);
    for (const fish of [still(1, [0, -1.5, -2]), still(1, [0, -0.2, -3.7]), { ...still(1, [0, -0.2, -1.3]), kept: true }]) {
      expect(chosenOf([fish], 0, 0, 0, true)).toBeNull();
    }
  });
});
