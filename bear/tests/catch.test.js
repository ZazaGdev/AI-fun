import { Color, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FOV } from '../src/body/gait.js';
import { createMuzzle } from '../src/body/muzzle.js';
import { buildPaw, mirrored } from '../src/body/paw-mesh.js';
import { FORE_AXIS, SHOULDER, WRIST } from '../src/body/paw-shape.js';
import { angleBetween, viewDirection } from '../src/day/aim.js';
import { STEPS_PER_SECOND } from '../src/day/numbers.js';
import { createSchool } from '../src/fish/school.js';
import { turnToDay, worldToDay } from '../src/fish/space.js';
import { createEyeDrops } from '../src/picture/drops.js';
import { cameraOf, JAWS, toWorld } from '../src/play/catch-shapes.js';
import { TIMES, createChomp, strikeOf } from '../src/play/catch.js';
import { createClock } from '../src/play/clock.js';
import { poseAt } from '../src/play/pose.js';
import { forwardOf, rayOf, viewOf } from '../src/play/view.js';
import { bonesOf, skinned } from './posed.js';

const REACHED = 16.1;
const EMPTY = 8;
const DEG = 180 / Math.PI;
const NEAR = 6;
const WIDE = 16 / 9;

function play({ at, point = { x: 0, y: 0 }, aspect = WIDE, fish = false, seconds = 1.6 }) {
  const effects = [];
  const events = [];
  const chomp = createChomp({ onEffect: (effect) => effects.push(effect) });
  const look = { yaw: (-point.x * 22) / DEG, pitch: (point.y * (point.y > 0 ? 10 : 12)) / DEG };
  const clock = createClock(1, {
    hazards: false,
    aim: (state, mouse, to) => rayOf(viewOf(poseAt(state), mouse), to ?? point, aspect),
    onStep(found, state, day, mouse) {
      chomp.note(found, state, day, mouse);
      for (const event of found) events.push({ ...event, when: state.time });
    },
  });
  clock.runTo('fishing', at);
  events.length = 0;
  const start = viewOf(poseAt(clock.day.state), look);
  const ray = rayOf(start, point, aspect);
  if (fish) {
    const { things, time } = clock.day.state;
    const place = viewDirection(ray.yaw, ray.pitch).map((v) => v * 1.3);
    things.length = 0;
    things.push({
      id: 999, kind: 'salmon', place, speed: 0, direction: [0, 1, 0], spin: 1, length: 0.55, startTime: time, sliding: false,
      arc: { from: Math.round(time * STEPS_PER_SECOND), start: [...place], velocity: [0, 0, 0], gravity: 0 },
    });
  }
  const frame = () => {
    const { state } = clock.day;
    const pose = poseAt(state);
    return { doing: state.doing, stones: pose.paws, ...chomp.frame(state, pose, look) };
  };
  const frames = [frame()];
  clock.press(point);
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
    clock.steps(1, look);
    frames.push(frame());
  }
  const shut = frames.findIndex((f) => f.doing === 'holding' || f.doing === 'recovering');
  return { frames, events, effects, start, ray, shut };
}

const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const caught = play({ at: REACHED });
const missed = play({ at: EMPTY });

const PLACES = { left: { x: -0.85, y: 0 }, right: { x: 0.85, y: 0 }, high: { x: 0.1, y: 0.75 }, low: { x: -0.1, y: -0.75 }, middle: { x: 0, y: 0 } };
const clicks = Object.entries(PLACES).flatMap(([name, point]) => [WIDE, 21 / 9].flatMap((aspect) => [true, false].map((fish) => ({
  name: `${name}, ${aspect.toFixed(2)} to 1, ${fish ? 'a fish there' : 'nothing there'}`, point, fish,
  run: play({ at: EMPTY, point, aspect, fish }),
}))));

describe('the picture of a chomp', () => {
  it('builds everything it draws', () => {
    // A name used before its line only fails when it is run, and then the page does not start at all.
    expect(createSchool(new Color(1, 0.8, 0.5)).meshes.length).toBeGreaterThan(1);
    expect(createEyeDrops()).toBeTruthy();
    expect(createMuzzle().meshes.length).toBeGreaterThan(0);
  });

  it('is a catch with a fish in reach and a miss without', () => {
    expect(caught.events.map((e) => e.type)).toContain('caught');
    expect(missed.events.map((e) => e.type)).toContain('missed');
  });

  it.each([['catch', caught], ['miss', missed], ...clicks.map((c) => [c.name, c.run])])('has no jump after the lunge of a %s', (name, { frames, shut }) => {
    for (let i = shut + 1; i < frames.length; i++) {
      const [a, b] = [frames[i - 1], frames[i]];
      const when = `${name}, ${((i - shut) / STEPS_PER_SECOND).toFixed(3)} s after the lunge: see TIMES in catch.js`;
      expect(apart([a.view.x, a.view.y, a.view.z], [b.view.x, b.view.y, b.view.z]), `the head jumps, ${when}`).toBeLessThan(0.05);
      for (const key of ['yaw', 'pitch', 'roll']) expect(Math.abs(a.view[key] - b.view[key]) * DEG, `the head's ${key} jumps, ${when}`).toBeLessThan(3);
      a.paws.forEach((paw, k) => expect(apart(paw.wrist, b.paws[k].wrist), `paw ${k} jumps, ${when}`).toBeLessThan(0.05));
      expect(Math.abs(a.jaws.open - b.jaws.open), `the jaws jump, ${when}`).toBeLessThan(0.2);
    }
  });

  it.each([['catch', caught], ['miss', missed]])('has the paws on their stones after a %s', (name, { frames }) => {
    const last = frames.at(-1);
    last.paws.forEach((paw, i) => expect(apart(paw.wrist, last.stones[i].wrist)).toBeLessThan(1e-6));
  });

  it.each(clicks.map((c) => [c.name, c]))('takes the head and the jaws to the click: %s', (name, { fish, run }) => {
    const { frames, events, start, ray, shut } = run;
    expect(events.map((e) => e.type)).toContain(fish ? 'caught' : 'missed');
    const { view } = frames[shut];
    const way = viewDirection(ray.yaw, ray.pitch);
    const eye = [start.x, start.y, start.z];
    const jaws = turnToDay(toWorld(cameraOf(view), JAWS).map((v, i) => v - eye[i]));
    expect(angleBetween(turnToDay(forwardOf(view)), way), 'the head: see aimAt in catch.js').toBeLessThanOrEqual(NEAR);
    expect(angleBetween(jaws, way), 'the jaws: see JAWS in catch-shapes.js').toBeLessThanOrEqual(NEAR);
  });

  it.each(clicks.filter((c) => !c.fish).map((c) => [c.name, c]))('leaves both paws on their stones: %s', (name, { run }) => {
    for (const { paws, stones } of run.frames) paws.forEach((paw, i) => expect(apart(paw.wrist, stones[i].wrist)).toBeLessThan(1e-9));
  });

  it.each(clicks.filter((c) => c.fish).map((c) => [c.name, c]))('raises only the paw of the click: %s', (name, { point, run }) => {
    const side = point.x > 0 ? 1 : point.x < 0 ? 0 : run.ray.yaw < 0 ? 0 : 1;
    const moved = [0, 1].map((i) => Math.max(...run.frames.map(({ paws, stones }) => apart(paws[i].wrist, stones[i].wrist))));
    expect(moved[side]).toBeGreaterThan(0.1);
    expect(moved[1 - side]).toBeLessThan(1e-9);
  });

  it('holds the fish across the jaws with the paw under it until it goes down', () => {
    const held = caught.frames.slice(caught.shut).filter((f) => f.held).slice(0, Math.floor(TIMES.back * STEPS_PER_SECOND));
    expect(held.length).toBeGreaterThan(40);
    for (const { held: fish, view } of held) expect(apart(fish.position, toWorld(cameraOf(view), JAWS)), 'the fish has left the jaws: see heldFish in catch.js').toBeLessThan(0.08);
    const { held: fish, paws } = held[Math.round(0.3 * STEPS_PER_SECOND)];
    expect(Math.min(...paws.map((paw) => apart(paw.wrist, fish.position))), 'no paw is under the fish: see under in catch-shapes.js').toBeLessThan(0.35);
    expect(caught.frames.at(-1).held, 'the fish is still there').toBeNull();
  });

  it('never shows the cut end of an arm while the head goes to a click', () => {
    const along = (p) => p.reduce((sum, v, i) => sum + (v - WRIST[i]) * FORE_AXIS[i], 0);
    const meshes = [mirrored(buildPaw(0.012)), buildPaw(0.012)];
    const caps = meshes.map((mesh) => {
      const furred = mesh.positions.map((v, i) => v + mesh.normals[i] * 0.035);
      const found = [...mesh.positions.keys()].slice(0, mesh.positions.length / 3).filter((k) => along([...mesh.positions.subarray(k * 3, k * 3 + 3)]) > along(SHOULDER) - 0.02);
      return { furred, found };
    });
    const camera = new PerspectiveCamera(FOV, WIDE, 0.04, 400);
    camera.rotation.order = 'YXZ';
    const shown = [];
    for (const { name, run } of clicks) {
      for (let f = 0; f < run.frames.length; f += 8) {
        const { view, paws } = run.frames[f];
        camera.fov = view.fov;
        camera.aspect = 21 / 9;
        camera.position.set(view.x, view.y, view.z);
        camera.rotation.set(view.pitch, view.yaw, view.roll);
        camera.updateMatrixWorld();
        camera.updateProjectionMatrix();
        paws.forEach((paw, i) => {
          const bones = bonesOf(i, paw);
          const out = caps[i].found.some((k) => {
            const p = skinned(meshes[i], bones, k, caps[i].furred);
            if (p.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near) return false;
            p.project(camera);
            return Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
          });
          if (out) shown.push(`${name}, picture ${f}, arm ${i}`);
        });
      }
    }
    expect(shown.slice(0, 5), 'see SHOULDER_AT in arm.js').toEqual([]);
  }, 120000);

  it('splashes where the ray of a miss meets the water, and only there', () => {
    expect(strikeOf({ yaw: 0, pitch: 0.1 }), 'a ray into the air').toBeNull();
    expect(strikeOf({ yaw: 0, pitch: -0.3 }), 'out of reach').toBeNull();
    const hit = strikeOf({ yaw: 0.2, pitch: -0.7 });
    expect(angleBetween(worldToDay(hit), viewDirection(0.2, -0.7))).toBeLessThan(0.1);
    for (const { run } of clicks.filter((c) => !c.fish)) {
      const water = strikeOf(run.ray);
      const splashes = run.effects.filter((e) => e.type === 'land');
      expect(splashes.map((e) => e.at)).toEqual(water ? [water] : []);
    }
  });

  it('gives the same poses for the same inputs', () => {
    expect(JSON.stringify(play({ at: REACHED }).frames)).toBe(JSON.stringify(caught.frames));
  });
});

describe('the hit stop', () => {
  it('changes neither the time nor the result of the rules', () => {
    const run = (drive) => {
      const clock = createClock(1, { hazards: false, aim: (state, mouse) => rayOf(viewOf(poseAt(state), mouse), { x: 0, y: 0 }, WIDE) });
      clock.runTo('fishing', REACHED);
      clock.paused = false;
      const until = clock.day.state.time + 1;
      clock.press();
      while (clock.day.state.time < until - 1e-6) drive(clock);
      const { time, caught: fish, belly, combo } = clock.day.state;
      return { time: Math.round(time * STEPS_PER_SECOND), fish, belly, combo };
    };
    const look = { yaw: 0, pitch: 0 };
    expect(run((clock) => clock.pass(1.0001 / STEPS_PER_SECOND, look))).toEqual(run((clock) => clock.steps(1, look)));
  });
});
