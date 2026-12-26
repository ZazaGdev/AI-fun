import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { MOST_STRETCH, armed } from '../src/body/arm.js';
import { buildClaws, buildPaw, mirrored } from '../src/body/paw-mesh.js';
import { CLAW, FORE_AXIS, FORE_METRES, SHOULDER, SIZE, UPPER_METRES, WRIST as SHAPE_WRIST } from '../src/body/paw-shape.js';
import { CYCLE, FOV, PITCH_DOWN, SIDES, SPEED, STANCE, WRIST, headAt, pawAt } from '../src/body/gait.js';
import { toeEnd } from '../src/body/skeleton.js';
import { STEPS_PER_SECOND } from '../src/day/numbers.js';
import { groundHeight } from '../src/place/ground-height.js';
import { LENGTH } from '../src/place/path.js';
import { createChomp } from '../src/play/catch.js';
import { createClock } from '../src/play/clock.js';
import { poseAt } from '../src/play/pose.js';
import { rayOf, viewOf } from '../src/play/view.js';
import { bonesOf, isHand, skinned } from './posed.js';

const DEG = Math.PI / 180;
// The furthest the mouse turns the eyes, as ui/look.js has it; each phase narrows it further in viewOf.
const MOUSE = { yaw: [-60, 0, 60], pitch: [-35, 0, 37] };
const LOOKS = MOUSE.yaw.flatMap((yaw) => MOUSE.pitch.map((pitch) => ({ yaw: yaw * DEG, pitch: pitch * DEG })));
const FUR = 0.035;

const right = buildPaw(0.008);
const meshes = [mirrored(right), right];
const camera = new PerspectiveCamera(FOV, 16 / 9, 0.04, 400);
camera.rotation.order = 'YXZ';

function aim(view, aspect = 16 / 9) {
  camera.aspect = aspect;
  camera.fov = view.fov ?? FOV;
  camera.position.set(view.x, view.y, view.z);
  camera.rotation.set(view.pitch, view.yaw, view.roll);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
}

function seen(point) {
  if (point.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near) return null;
  const p = point.clone().project(camera);
  return { x: (p.x + 1) * 960, y: (1 - p.y) * 540, inside: Math.abs(p.x) < 1 && Math.abs(p.y) < 1 };
}

function capOf(mesh) {
  const along = (p) => p.reduce((sum, v, i) => sum + (v - SHAPE_WRIST[i]) * FORE_AXIS[i], 0);
  const end = along(SHOULDER) - 0.02;
  const furred = mesh.positions.map((v, i) => v + mesh.normals[i] * FUR);
  const found = [];
  for (let k = 0; k < mesh.positions.length / 3; k++) if (along([...mesh.positions.subarray(k * 3, k * 3 + 3)]) > end) found.push(k);
  return { found, furred };
}
const caps = meshes.map(capOf);

function* frames() {
  const morning = createClock();
  let k = 0;
  while (morning.day.state.phase !== 'fishing') {
    if (morning.day.state.phase === 'bed' && morning.day.state.phaseTime > 0.5) morning.press();
    morning.steps(1);
    const { state } = morning.day;
    if (k++ % 3) continue;
    const pose = poseAt(state);
    for (const look of LOOKS) {
      const view = viewOf(pose, look);
      yield { when: `${state.phase} at ${state.phaseTime.toFixed(2)} s, look ${(look.yaw / DEG).toFixed(0)} and ${(look.pitch / DEG).toFixed(0)}`, view, paws: pose.paws.map((paw, i) => armed(i, view, paw)) };
    }
  }
  for (const [at, look] of [[8, 0], [16.1, 0], ...LOOKS.map((look) => [16.1, look]), ...LOOKS.map((look) => [8, look])]) {
    const mouse = look || { yaw: 0, pitch: 0 };
    const chomp = createChomp();
    const clock = createClock(1, {
      hazards: false,
      aim: (state, held) => rayOf(viewOf(poseAt(state), held), { x: 0, y: 0 }, 16 / 9),
      onStep: (events, state, day, held) => chomp.note(events, state, day, held),
    });
    clock.runTo('fishing', at);
    if (look !== 0) clock.press();
    for (let step = 0; step < 1.5 * STEPS_PER_SECOND; step++) {
      clock.steps(1, mouse);
      if (step % 2) continue;
      const { state } = clock.day;
      const made = chomp.frame(state, poseAt(state), mouse);
      yield { when: `chomp at ${at} s, look ${(mouse.yaw / DEG).toFixed(0)} and ${(mouse.pitch / DEG).toFixed(0)}, step ${step}`, view: made.view, paws: made.paws };
    }
  }
}

function walking(paw, time) {
  return armed(paw, headAt(time), { ...pawAt(paw, time), roll: 0 });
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
        const bones = bonesOf(paw, walking(paw, time));
        let low = Infinity;
        for (let k = 0; k < meshes[paw].positions.length / 3; k++) {
          if (!isHand(meshes[paw], k)) continue;
          const point = skinned(meshes[paw], bones, k);
          low = Math.min(low, point.y - groundHeight(point.x, point.z));
        }
        expect(low, `paw ${paw} at ${time.toFixed(2)} s: raise it in gait.js`).toBeGreaterThan(-0.045);
      }
    }
  });

  it('shows a paw for nine tenths of the walk', () => {
    let pictures = 0;
    let withPaw = 0;
    for (let time = 1; time < 1 + 2 * CYCLE; time += 0.02) {
      aim(headAt(time));
      const any = [0, 1].some((paw) => {
        const bones = bonesOf(paw, walking(paw, time));
        const hand = [...meshes[paw].positions.keys()].slice(0, meshes[paw].positions.length / 3).filter((k) => isHand(meshes[paw], k));
        return hand.filter((k) => seen(skinned(meshes[paw], bones, k))?.inside).length > hand.length / 4;
      });
      pictures++;
      if (any) withPaw++;
    }
    expect(withPaw / pictures).toBeGreaterThanOrEqual(0.9);
  });

  it('never shows the cut end of an arm and never stretches a bone by more than a quarter', () => {
    let longest = 0;
    const shown = new Map();
    for (const { when, view, paws } of frames()) {
      paws.forEach((paw, i) => {
        const fore = Math.hypot(...paw.wrist.map((v, k) => v - paw.elbow[k])) / FORE_METRES;
        const upper = Math.hypot(...paw.elbow.map((v, k) => v - paw.shoulder[k])) / UPPER_METRES;
        longest = Math.max(longest, fore, upper);
        if (longest > MOST_STRETCH + 1e-6) throw new Error(`${when}: arm ${i} is stretched ${longest.toFixed(2)} times: bring its wrist nearer, or lengthen FORE_METRES and UPPER_METRES in paw-shape.js`);
        const kind = `${when.split(' at ')[0]} arm ${i}`;
        if (shown.has(kind)) return;
        const bones = bonesOf(i, paw);
        const points = caps[i].found.map((k) => skinned(meshes[i], bones, k, caps[i].furred));
        for (const aspect of [16 / 9, 21 / 9]) {
          aim(view, aspect);
          if (points.some((p) => seen(p)?.inside)) shown.set(kind, `${when}: the end of arm ${i} shows at ${aspect.toFixed(2)} to 1: see SHOULDER_AT in arm.js`);
        }
      });
    }
    expect([...shown.values()]).toEqual([]);
    expect(longest).toBeLessThanOrEqual(MOST_STRETCH + 1e-6);
  }, 120000);

  it('plants the claw tips on the ground, pointing ahead and then down', () => {
    for (let paw = 0; paw < 2; paw++) {
      const claws = buildClaws(SIDES[paw]);
      const rings = claws.positions.length / 3 / 5;
      const across = 19;
      const middle = (bones, claw, ring) => {
        const sum = new Vector3();
        for (let a = 0; a < across - 1; a++) sum.add(skinned(claws, bones, claw * rings + ring * across + a));
        return sum.divideScalar(across - 1);
      };
      const last = rings / across - 1;
      for (const time of [3 * CYCLE - paw * 0.5 * CYCLE + 0.15, 3 * CYCLE - paw * 0.5 * CYCLE + 0.4, 40]) {
        const state = walking(paw, time);
        expect(state.planted).toBe(true);
        const bones = bonesOf(paw, state);
        const sole = state.wrist[1] - WRIST[1];
        const forward = new Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
        for (let claw = 0; claw < 5; claw++) {
          const where = `claw ${claw} of paw ${paw} at ${time.toFixed(2)} s: see CLAW in paw-shape.js`;
          expect(bones[toeEnd(claw)]).toBeDefined();
          expect(Math.abs(middle(bones, claw, last).y - sole), where).toBeLessThan(0.015);
          const first = middle(bones, claw, 5).sub(middle(bones, claw, 0)).normalize();
          expect(first.dot(forward), where).toBeGreaterThan(0.85);
          const end = middle(bones, claw, last).sub(middle(bones, claw, last - 5)).normalize();
          expect(end.y, where).toBeLessThan(-0.7);
        }
      }
    }
    expect(CLAW.length * SIZE).toBeGreaterThan(0.1);
  });

  it('shows a planted paw large', () => {
    expect(PITCH_DOWN).toBeGreaterThan(0);
    for (let paw = 0; paw < 2; paw++) {
      const time = (3 - paw * 0.5) * CYCLE + 0.12;
      aim(headAt(time));
      const bones = bonesOf(paw, walking(paw, time));
      const xs = [];
      for (let k = 0; k < meshes[paw].positions.length / 3; k++) if (isHand(meshes[paw], k)) xs.push(seen(skinned(meshes[paw], bones, k)).x);
      const wide = Math.max(...xs) - Math.min(...xs);
      expect(wide).toBeGreaterThan(250);
      expect(wide).toBeLessThan(460);
    }
  });
});
