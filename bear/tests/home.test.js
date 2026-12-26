import { Matrix4, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { MOST_STRETCH, armed } from '../src/body/arm.js';
import { FOV, HOME, STANCE, CYCLE, headAt, pawAt } from '../src/body/gait.js';
import { buildPaw, mirrored } from '../src/body/paw-mesh.js';
import { FORE_AXIS, FORE_METRES, SHOULDER, UPPER_METRES, WRIST as SHAPE_WRIST } from '../src/body/paw-shape.js';
import { LENGTHS, STEPS_PER_SECOND } from '../src/day/numbers.js';
import { rockAt } from '../src/place/cave.js';
import { groundHeight } from '../src/place/ground-height.js';
import { MOUTH, offWay, pointAt } from '../src/place/path.js';
import { createClock } from '../src/play/clock.js';
import { poseAt } from '../src/play/pose.js';
import { viewOf } from '../src/play/view.js';
import { madeUpPlayer } from './player.js';
import { bonesOf, isHand, skinned } from './posed.js';

const DEG = Math.PI / 180;
const FUR = 0.035;
const LOOKS = [-60, 0, 60].flatMap((yaw) => [-35, 0, 37].map((pitch) => ({ yaw: yaw * DEG, pitch: pitch * DEG })));

const right = buildPaw(0.008);
const meshes = [mirrored(right), right];

// The whole evening of one played day, from the last step of the fishing to the first of the next morning.
function evening() {
  const clock = createClock(1, { hazards: false, endless: true });
  const player = madeUpPlayer(1, { delay: 0.1, turn: 400, error: 0 });
  const steps = [];
  let last = null;
  for (let i = 0; i < 200 * STEPS_PER_SECOND; i++) {
    const { state } = clock.day;
    const input = player(state);
    if (input.press) clock.press();
    clock.steps(1, input);
    const now = clock.day.state;
    const step = { day: now.day, phase: now.phase, phaseTime: now.phaseTime, caught: now.caught, pose: poseAt(now) };
    if (now.phase === 'fishing' && now.day === 1) last = step;
    else if (last) steps.push(step);
    if (now.day === 2) break;
  }
  return [last, ...steps];
}

const all = evening();
const phasesOf = (steps) => steps.map((s) => s.phase).filter((phase, i, list) => phase !== list[i - 1]);
const of = (phase) => all.filter((s) => s.phase === phase);

describe('the evening', () => {
  it('runs from the last fish through sunset, the way home and sleep to day 2', () => {
    expect(phasesOf(all)).toEqual(['fishing', 'sunset', 'home', 'asleep', 'card', 'waking']);
    expect(all.at(-1).day).toBe(2);
    for (const phase of ['sunset', 'home', 'asleep']) expect(of(phase).length, phase).toBe(Math.round(LENGTHS[phase] * STEPS_PER_SECOND));
  });

  it('has the lids shut on both sides of every cut', () => {
    const cuts = all.slice(1).map((after, i) => [all[i], after]).filter(([a, b]) => a.phase !== b.phase && a.phase !== 'fishing');
    expect(cuts).toHaveLength(4);
    for (const [before, after] of cuts) {
      for (const side of [before, after]) expect(side.pose.lids, `${before.phase} to ${after.phase}: see lidsAt in src/play/pose.js`).toBeGreaterThan(0.999);
    }
  });

  it('never jumps the head while the lids are open', () => {
    for (const [i, after] of all.slice(1).entries()) {
      const before = all[i];
      if (before.pose.lids > 0.999 && after.pose.lids > 0.999) continue;
      const moved = Math.hypot(...['x', 'y', 'z'].map((key) => after.pose.head[key] - before.pose.head[key]));
      expect(moved, `${after.phase} at ${after.phaseTime.toFixed(2)} s`).toBeLessThan(0.03);
    }
  });

  it('gets darker all the way and is morning again after it', () => {
    let seen = 0;
    for (const { phase, pose } of all.filter((s) => s.day === 1)) {
      expect(pose.evening, phase).toBeGreaterThanOrEqual(seen - 1e-9);
      seen = pose.evening;
    }
    expect(seen).toBe(1);
    expect(all.at(-1).pose.evening).toBe(0);
    expect(all.at(-1).pose.night).toBe(0);
  });
});

describe('the way home', () => {
  const home = of('home');

  it('goes back along the path, seeing the cave from outside for more than 4 s', () => {
    for (const [i, after] of home.slice(1).entries()) expect(after.pose.head.s).toBeLessThan(home[i].pose.head.s);
    expect(home.filter((s) => s.pose.head.s > MOUTH).length / STEPS_PER_SECOND).toBeGreaterThan(4);
    expect(home.at(-1).pose.head.s).toBeLessThan(2.2);
    expect(Math.cos(home[0].pose.head.yaw - pointAt(home[0].pose.head.s).yaw)).toBeLessThan(-0.99);
  });

  it('is walked at standing height, as the fishing is', () => {
    for (const { phase, phaseTime, pose: { head } } of all.filter((s, i) => ['fishing', 'sunset', 'home'].includes(s.phase) && i % 6 === 0)) {
      expect(head.y - groundHeight(head.x, head.z), `${phase} at ${phaseTime.toFixed(2)} s`).toBeGreaterThan(0.95);
    }
  });

  it('lets itself down from standing into bed with open eyes', () => {
    const asleep = of('asleep');
    const up = ({ pose: { head } }) => head.y - groundHeight(head.x, head.z);
    expect(up(asleep[0])).toBeGreaterThan(0.75);
    expect(up(asleep.at(-1))).toBeLessThan(0.35);
    for (const [i, after] of asleep.slice(1).entries()) {
      const [a, b] = [asleep[i].pose.head, after.pose.head];
      const speed = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * STEPS_PER_SECOND;
      expect(speed, `asleep at ${after.phaseTime.toFixed(2)} s`).toBeLessThan(1.2);
      if (after.phaseTime > 0.6 && after.phaseTime < 2.4) expect(after.pose.lids).toBeLessThan(0.01);
    }
  });

  it('keeps the head in the middle of the way and out of the rock', () => {
    for (const { phaseTime, pose: { head } } of home.filter((_, i) => i % 6 === 0)) {
      const when = `${phaseTime.toFixed(2)} s`;
      expect(offWay(head.x, head.z), when).toBeLessThan(0.06);
      expect(rockAt([head.x, head.y, head.z]), `${when}: the eyes are too near the rock`).toBeGreaterThan(0.3);
    }
  });

  it('keeps a planted paw where it landed, the left paw on the bear\'s left', () => {
    for (let paw = 0; paw < 2; paw++) {
      for (let k = 2; k < 7; k++) {
        const from = (k - paw * 0.5) * CYCLE;
        const first = pawAt(paw, from + 0.1, HOME).wrist;
        for (let since = 0.1; since < STANCE - 0.14; since += 0.01) {
          const now = pawAt(paw, from + since, HOME);
          expect(now.planted).toBe(true);
          expect(Math.hypot(...now.wrist.map((v, i) => v - first[i]))).toBeLessThan(0.001);
        }
        const head = headAt(from + 0.1, HOME);
        const side = (first[0] - head.x) * Math.cos(head.yaw) - (first[2] - head.z) * Math.sin(head.yaw);
        expect(Math.sign(side), `paw ${paw}`).toBe(paw ? 1 : -1);
      }
    }
  });

  it('has the same arms as in the morning, only turned round', () => {
    const round = new Matrix4().makeRotationY(Math.PI);
    const back = ([x, y, z]) => [-x, y, -z];
    for (const { phaseTime, pose } of home.filter((_, i) => i % 5 === 0)) {
      pose.paws.forEach((state, paw) => {
        const out = { ...state, turn: 0, yaw: state.yaw - Math.PI, wrist: back(state.wrist), elbow: back(state.elbow), shoulder: back(state.shoulder) };
        const morning = bonesOf(paw, out).map((bone) => bone.premultiply(round));
        bonesOf(paw, state).forEach((bone, b) => bone.elements.forEach((v, i) => {
          expect(Math.abs(v - morning[b].elements[i]), `bone ${b} of paw ${paw} at ${phaseTime.toFixed(2)} s is rolled: see faced in skeleton.js`).toBeLessThan(1e-6);
        }));
      });
    }
  });

  it('never puts a paw under the ground', () => {
    for (const { phaseTime, pose } of home.filter((_, i) => i % 5 === 0)) {
      pose.paws.forEach((state, paw) => {
        const bones = bonesOf(paw, state);
        let low = Infinity;
        for (let k = 0; k < meshes[paw].positions.length / 3; k++) {
          if (!isHand(meshes[paw], k)) continue;
          const point = skinned(meshes[paw], bones, k);
          low = Math.min(low, point.y - groundHeight(point.x, point.z));
        }
        expect(low, `paw ${paw} at ${phaseTime.toFixed(2)} s: raise it in gait.js`).toBeGreaterThan(-0.045);
      });
    }
  });
});

describe('the arms on the way home and in bed', () => {
  const camera = new PerspectiveCamera(FOV, 16 / 9, 0.04, 400);
  camera.rotation.order = 'YXZ';
  const caps = meshes.map((mesh) => {
    const along = (p) => p.reduce((sum, v, i) => sum + (v - SHAPE_WRIST[i]) * FORE_AXIS[i], 0);
    const end = along(SHOULDER) - 0.02;
    const furred = mesh.positions.map((v, i) => v + mesh.normals[i] * FUR);
    const found = [...Array(mesh.positions.length / 3).keys()].filter((k) => along([...mesh.positions.subarray(k * 3, k * 3 + 3)]) > end);
    return { found, furred };
  });

  it('never shows the cut end of an arm and never stretches a bone by more than a quarter', () => {
    const shown = new Map();
    for (const { phase, phaseTime, pose } of all.filter((s, i) => ['sunset', 'home', 'asleep'].includes(s.phase) && i % 6 === 0)) {
      for (const look of LOOKS) {
        const view = viewOf(pose, look);
        camera.position.set(view.x, view.y, view.z);
        camera.rotation.set(view.pitch, view.yaw, view.roll);
        // Armed with the view, as the page does it: the shoulders turn with the eyes.
        pose.paws.map((paw, i) => armed(i, view, paw)).forEach((state, paw) => {
          const fore = Math.hypot(...state.wrist.map((v, k) => v - state.elbow[k])) / FORE_METRES;
          const upper = Math.hypot(...state.elbow.map((v, k) => v - state.shoulder[k])) / UPPER_METRES;
          expect(Math.max(fore, upper), `${phase} at ${phaseTime.toFixed(2)} s`).toBeLessThanOrEqual(MOST_STRETCH + 1e-6);
          const kind = `${phase} arm ${paw}`;
          if (shown.has(kind)) return;
          const bones = bonesOf(paw, state);
          const points = caps[paw].found.map((k) => skinned(meshes[paw], bones, k, caps[paw].furred));
          for (const aspect of [16 / 9, 21 / 9]) {
            camera.aspect = aspect;
            camera.updateMatrixWorld();
            camera.updateProjectionMatrix();
            const inside = points.some((p) => {
              if (p.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near) return false;
              const on = p.clone().project(camera);
              return Math.abs(on.x) < 1 && Math.abs(on.y) < 1;
            });
            if (inside) shown.set(kind, `${phase} at ${phaseTime.toFixed(2)} s: the end of arm ${paw} shows at ${aspect.toFixed(2)} to 1: see SHOULDER_AT in arm.js`);
          }
        });
      }
    }
    expect([...shown.values()]).toEqual([]);
  }, 120000);

  it('pats the moss twice and keeps the paws out of the ground and the eyes in bed', () => {
    const asleep = of('asleep');
    const lifted = asleep.map((s) => !s.pose.paws[1].planted);
    expect(lifted.filter((up, i) => up && !lifted[i - 1])).toHaveLength(2);
    for (const { phaseTime, pose } of asleep.filter((_, i) => i % 12 === 0)) {
      const eye = new Vector3(pose.head.x, pose.head.y, pose.head.z);
      pose.paws.forEach((state, paw) => {
        const bones = bonesOf(paw, state);
        for (let k = 0; k < meshes[paw].positions.length / 3; k++) {
          if (!isHand(meshes[paw], k)) continue;
          const point = skinned(meshes[paw], bones, k);
          expect(point.y - groundHeight(point.x, point.z), `paw ${paw} at ${phaseTime.toFixed(2)} s`).toBeGreaterThan(-0.05);
          expect(point.distanceTo(eye)).toBeGreaterThan(0.25);
        }
      });
    }
  }, 120000);
});
