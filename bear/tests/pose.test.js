import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildClaws, buildPaw, mirrored } from '../src/body/paw-mesh.js';
import { SIDES } from '../src/body/gait.js';
import { LENGTHS, STEPS_PER_SECOND } from '../src/day/numbers.js';
import { buildCave } from '../src/place/cave.js';
import { groundHeight } from '../src/place/ground-height.js';
import { eyeAt, pointAt } from '../src/place/path.js';
import { createClock } from '../src/play/clock.js';
import { poseAt } from '../src/play/pose.js';
import { bonesOf, isHand, skinned } from './posed.js';

const STEP = 1 / STEPS_PER_SECOND;
const DEGREE = Math.PI / 180;

// Stepped and not jumped to, because a press may come at any moment of the bed.
function morning(pressAfter = null) {
  const clock = createClock();
  const steps = [];
  let pressed = false;
  while (clock.day.state.phase !== 'walk' || clock.day.state.phaseTime < 0.2) {
    const { phase, phaseTime } = clock.day.state;
    if (!pressed && pressAfter !== null && phase === 'bed' && phaseTime >= pressAfter) {
      clock.press();
      pressed = true;
    }
    clock.steps(1);
    const { state } = clock.day;
    steps.push({ phase: state.phase, phaseTime: state.phaseTime, pose: poseAt(state) });
  }
  return steps;
}

const right = buildPaw(0.008);
const skins = [mirrored(right), right];
const claws = SIDES.map(buildClaws);

function posed(paw, state) {
  const bones = bonesOf(paw, state);
  return [skins[paw], claws[paw]].flatMap((mesh) => {
    const points = [];
    for (let k = 0; k < mesh.positions.length / 3; k += 3) points.push({ point: skinned(mesh, bones, k), hand: isHand(mesh, k) });
    return points;
  });
}

describe('the cave', () => {
  const cave = buildCave();

  it('has a closed mesh', () => {
    const edges = new Map();
    for (let f = 0; f < cave.indices.length; f += 3) {
      for (let k = 0; k < 3; k++) {
        const a = cave.indices[f + k];
        const b = cave.indices[f + ((k + 1) % 3)];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    const open = [...edges.values()].filter((uses) => uses === 1).length;
    expect(open, 'edges used once are holes: widen BOUNDS in src/place/cave.js so that no rock is cut off').toBe(0);
  });

  it('keeps 0.6 m clear of the eyes for the first 7 m', () => {
    const eyes = morning(1).map(({ pose }) => new Vector3(pose.head.x, pose.head.y, pose.head.z));
    for (let s = 0; s <= 7; s += 0.1) {
      const p = pointAt(s);
      eyes.push(new Vector3(p.x, p.y + eyeAt(s), p.z));
    }
    const near = eyes.filter((_, i) => i % 8 === 0);
    const point = new Vector3();
    let least = Infinity;
    for (let i = 0; i < cave.positions.length; i += 3) {
      point.fromArray(cave.positions, i);
      for (const eye of near) least = Math.min(least, point.distanceToSquared(eye));
    }
    expect(Math.sqrt(least), 'move the hollows of INNER in src/place/cave.js further from the way').toBeGreaterThan(0.6);
  });
});

describe('the poses of the morning', () => {
  it.each([null, 0, 0.1, 1.7, 5])('goes from phase to phase without a jump (press in bed after %s s)', (pressAfter) => {
    const steps = morning(pressAfter);
    const changes = steps.slice(1).map((after, i) => [steps[i], after]).filter(([a, b]) => a.phase !== b.phase);
    expect(changes.map(([, b]) => b.phase)).toEqual(['bed', 'stretch', 'walk']);
    for (const [before, after] of changes) {
      const where = `${before.phase} to ${after.phase}`;
      for (const key of ['x', 'y', 'z']) expect(Math.abs(after.pose.head[key] - before.pose.head[key]), `${where}: eye ${key}`).toBeLessThan(0.002);
      for (const key of ['yaw', 'pitch', 'roll']) expect(Math.abs(after.pose.head[key] - before.pose.head[key]), `${where}: head ${key}`).toBeLessThan(0.3 * DEGREE);
      for (let paw = 0; paw < 2; paw++) {
        for (const end of ['wrist', 'elbow']) {
          const moved = new Vector3(...after.pose.paws[paw][end]).distanceTo(new Vector3(...before.pose.paws[paw][end]));
          expect(moved, `${where}: ${end} ${paw}`).toBeLessThan(0.002);
        }
        for (const key of ['yaw', 'pitch']) expect(Math.abs(after.pose.paws[paw][key] - before.pose.paws[paw][key]), `${where}: paw ${key}`).toBeLessThan(0.3 * DEGREE);
      }
      expect(Math.abs(after.pose.exposure - before.pose.exposure), `${where}: exposure`).toBeLessThan(0.02);
      // Not into the walk, where the mouse has no limit at all.
      if (before.phase !== 'stretch') for (const key of ['yaw', 'pitch']) expect(Math.abs(after.pose.look[key] - before.pose.look[key]), `${where}: how far the mouse may look`).toBeLessThan(DEGREE);
    }
  });

  it('keeps the paws on the ground and out of the eyes while lying and stretching', () => {
    const lying = morning(1).filter(({ phase }, i) => phase !== 'walk' && i % 12 === 0);
    for (const { phase, phaseTime, pose } of lying) {
      const eye = new Vector3(pose.head.x, pose.head.y, pose.head.z);
      pose.paws.forEach((state, paw) => {
        let under = 0;
        let near = Infinity;
        for (const { point, hand } of posed(paw, state)) {
          if (hand) under = Math.min(under, point.y - groundHeight(point.x, point.z));
          // Hands and claws only: the upper arm goes past under the eyes, which gait.test keeps out of the picture.
          if (hand) near = Math.min(near, point.distanceTo(eye));
        }
        const when = `${phase} at ${phaseTime.toFixed(2)} s, paw ${paw}`;
        expect(under, `${when} is under the ground: raise its wrist in src/play/pose.js`).toBeGreaterThan(-0.05);
        expect(near, `${when} comes to the eye: lead it further round in stretchPaws`).toBeGreaterThan(0.25);
      });
    }
  });

  it('gives the same poses for the same input', () => {
    expect(JSON.stringify(morning(1.3))).toBe(JSON.stringify(morning(1.3)));
  });

  it('gets up from lying to standing, felt and not lifted', () => {
    const steps = morning(1);
    const up = steps.map(({ pose: { head } }) => head.y - groundHeight(head.x, head.z));
    expect(Math.max(...up.filter((_, i) => steps[i].phase === 'bed'))).toBeLessThan(0.35);
    let highest = 0;
    let deepest = 0;
    for (const [i, height] of up.entries()) {
      if (steps[i].phase === 'walk') expect(height, `walk at ${steps[i].phaseTime.toFixed(2)} s`).toBeGreaterThan(0.95);
      highest = Math.max(highest, height);
      if (steps[i].phase === 'stretch' && steps[i].phaseTime > 3) deepest = Math.max(deepest, highest - height);
      if (!i) continue;
      const [a, b] = [steps[i - 1].pose.head, steps[i].pose.head];
      const speed = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / STEP;
      expect(speed, `${steps[i].phase} at ${steps[i].phaseTime.toFixed(2)} s: give riseHead in pose.js more time`).toBeLessThan(steps[i].phase === 'walk' ? 1.4 : 1.2);
      if (steps[i].phase === 'stretch' && steps[i].phaseTime > 3) expect(steps[i].pose.lids).toBeLessThan(0.5);
    }
    // The dip before the heave, and the settling after it.
    expect(deepest).toBeLessThanOrEqual(0.05);
    expect(up.findLast((_, i) => steps[i].phase === 'stretch')).toBeGreaterThan(0.95);
  });

  it('carries the eyes a metre high all the way to the ledge and there', () => {
    for (const [phase, long] of [['walk', LENGTHS.walk], ['fishing', 5]]) {
      for (let t = 0; t < long; t += 0.05) {
        const { head } = poseAt({ phase, phaseTime: t, time: t });
        expect(head.y - groundHeight(head.x, head.z), `${phase} at ${t.toFixed(2)} s: see EYE in path.js`).toBeGreaterThan(0.95 - 0.05);
      }
    }
  });

  it('shows the claws dragging with open eyes', () => {
    const stretch = morning(1).filter(({ phase }) => phase === 'stretch');
    const at = (t) => stretch[Math.round(t / STEP)].pose;
    expect(Math.max(...stretch.map(({ pose }) => pose.lids))).toBeLessThanOrEqual(0.45);
    for (let t = 1.55; t < LENGTHS.stretch - STEP; t += 0.1) expect(at(t).lids, `lids at ${t.toFixed(2)} s`).toBe(0);
    expect(at(2.4).paws[0].wrist[2]).toBeGreaterThan(at(1.55).paws[0].wrist[2] + 0.2);
  });
});
