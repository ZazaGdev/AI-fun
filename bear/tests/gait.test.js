import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildPaw, mirrored } from '../src/body/paw-mesh.js';
import { ELBOW } from '../src/body/paw-shape.js';
import { CYCLE, FOV, PITCH_DOWN, SIDES, SPEED, STANCE, forearm, headAt, pawAt } from '../src/body/gait.js';
import { FORE, newBones, poseBones } from '../src/body/skeleton.js';
import { groundHeight } from '../src/place/ground-height.js';
import { LENGTH } from '../src/place/path.js';

const right = buildPaw(0.008);
const meshes = [mirrored(right), right];
const camera = new PerspectiveCamera(FOV, 16 / 9, 0.04, 400);
camera.rotation.order = 'YXZ';

function aim(time) {
  const head = headAt(time);
  camera.position.set(head.x, head.y, head.z);
  camera.rotation.set(head.pitch, head.yaw, head.roll);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
}

function posed(paw, time) {
  const state = pawAt(paw, time);
  const wrist = new Vector3(...state.wrist);
  const elbow = new Vector3(...forearm(paw, state, time));
  const bones = poseBones(newBones(), SIDES[paw], { ...state, wrist, elbow });
  const m = meshes[paw];
  const at = new Vector3();
  const points = [];
  for (let k = 0; k < m.positions.length / 3; k += 3) {
    const point = new Vector3();
    for (let b = 0; b < 4; b++) point.addScaledVector(at.fromArray(m.positions, k * 3).applyMatrix4(bones[m.bones[k * 4 + b]]), m.weights[k * 4 + b]);
    const end = Math.hypot(m.positions[k * 3 + 1] - ELBOW[1], m.positions[k * 3 + 2] - ELBOW[2]) < 0.075;
    points.push({ point, hand: m.bones[k * 4] !== FORE, end });
  }
  return { state, points };
}

function seen(point) {
  if (point.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near) return null;
  const p = point.clone().project(camera);
  return { x: (p.x + 1) * 960, y: (1 - p.y) * 540, inside: Math.abs(p.x) < 1 && Math.abs(p.y) < 1 };
}

describe('gait', () => {
  it('keeps a planted paw where it landed', () => {
    for (let paw = 0; paw < 2; paw++) {
      const from = (3 - paw * 0.5) * CYCLE;
      const first = pawAt(paw, from + 0.1).wrist;
      for (let since = 0.1; since < STANCE - 0.14; since += 0.01) {
        const now = pawAt(paw, from + since);
        expect(now.planted).toBe(true);
        expect(Math.hypot(...now.wrist.map((v, i) => v - first[i]))).toBeLessThan(0.001);
      }
    }
  });

  it('never puts a paw under the ground', () => {
    for (let time = 1; time < 1 + LENGTH / SPEED + 2; time += 0.037) {
      for (let paw = 0; paw < 2; paw++) {
        const { points } = posed(paw, time);
        const low = Math.min(...points.filter((p) => p.hand).map((p) => p.point.y - groundHeight(p.point.x, p.point.z)));
        expect(low, `paw ${paw} at ${time.toFixed(2)} s: raise it in gait.js`).toBeGreaterThan(-0.045);
      }
    }
  });

  it('shows a paw for nine tenths of the walk and never the far end of an arm', () => {
    let pictures = 0;
    let withPaw = 0;
    for (let time = 1; time < 1 + 2 * CYCLE; time += 0.02) {
      aim(time);
      let any = false;
      for (let paw = 0; paw < 2; paw++) {
        const { points } = posed(paw, time);
        const hand = points.filter((p) => p.hand);
        if (hand.filter((p) => seen(p.point)?.inside).length > hand.length / 4) any = true;
        const ends = points.filter((p) => p.end && seen(p.point)?.inside).length;
        expect(ends, `the end of arm ${paw} shows at ${time.toFixed(2)} s: see forearm() in gait.js`).toBeLessThan(3);
      }
      pictures++;
      if (any) withPaw++;
    }
    expect(withPaw / pictures).toBeGreaterThanOrEqual(0.9);
  });

  it('shows a planted paw large', () => {
    expect(PITCH_DOWN).toBeGreaterThan(0);
    for (let paw = 0; paw < 2; paw++) {
      const time = (3 - paw * 0.5) * CYCLE + 0.12;
      aim(time);
      const xs = posed(paw, time).points.filter((p) => p.hand).map((p) => seen(p.point).x);
      const wide = Math.max(...xs) - Math.min(...xs);
      expect(wide).toBeGreaterThan(250);
      expect(wide).toBeLessThan(460);
    }
  });
});
