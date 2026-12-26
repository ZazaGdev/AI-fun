import { Color, PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { FOV } from '../src/body/gait.js';
import { createMuzzle } from '../src/body/muzzle.js';
import { buildPaw, mirrored } from '../src/body/paw-mesh.js';
import { FORE_AXIS, SHOULDER, WRIST } from '../src/body/paw-shape.js';
import { angleBetween, viewDirection } from '../src/day/aim.js';
import { inSight } from '../src/day/day.js';
import { PLACE, STEPS_PER_SECOND } from '../src/day/numbers.js';
import { createSchool } from '../src/fish/school.js';
import { worldToDay } from '../src/fish/space.js';
import { createEyeDrops } from '../src/picture/drops.js';
import { cameraOf, JAWS, toWorld } from '../src/play/catch-shapes.js';
import { TIMES, createChomp, strikeOf } from '../src/play/catch.js';
import { createClock } from '../src/play/clock.js';
import { poseAt } from '../src/play/pose.js';
import { randomFrom } from '../src/place/noise.js';
import { forwardOf, rayOf, viewOf } from '../src/play/view.js';
import { createLook } from '../src/ui/look.js';
import { bonesOf, skinned } from './posed.js';

const REACHED = 16.1;
const EMPTY = 8;
const DEG = 180 / Math.PI;
const WIDE = 16 / 9;

function play({ at, point = { x: 0, y: 0 }, aspect = WIDE, fish = false, seconds = 1.6 }) {
  const effects = [];
  const events = [];
  const chomp = createChomp({ onEffect: (effect) => effects.push(effect) });
  const look = { yaw: 0, pitch: 0 };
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

  it.each([['catch', caught], ['miss', missed], ...clicks.map((c) => [c.name, c.run])])('has no jump of the head or the jaws in a %s', (name, { frames, shut }) => {
    for (let i = 1; i < frames.length; i++) {
      const [a, b] = [frames[i - 1], frames[i]];
      const when = `${name}, picture ${i}: see TIMES in catch.js`;
      expect(apart([a.view.x, a.view.y, a.view.z], [b.view.x, b.view.y, b.view.z]), `the head jumps, ${when}`).toBeLessThan(0.05);
      for (const key of ['yaw', 'pitch', 'roll']) expect(Math.abs(a.view[key] - b.view[key]) * DEG, `the head's ${key} jumps, ${when}`).toBeLessThan(3);
      // Not before they shut, because that snap is meant to be sudden.
      if (i > shut) expect(Math.abs(a.jaws.open - b.jaws.open), `the jaws jump, ${when}`).toBeLessThan(0.2);
      expect(Math.abs(a.jaws.lift - b.jaws.lift), `the snout jumps, ${when}`).toBeLessThan(0.1);
    }
  });

  it.each([['catch', caught], ['miss', missed], ...clicks.map((c) => [c.name, c.run])])('never takes a paw off its stone in a %s', (name, { frames }) => {
    for (const { paws, stones } of frames) paws.forEach((paw, i) => expect(apart(paw.wrist, stones[i].wrist)).toBeLessThan(1e-9));
  });

  it.each(clicks.map((c) => [c.name, c]))('turns the head only part of the way to the click, and back: %s', (name, { fish, run }) => {
    const { frames, events, start } = run;
    expect(events.map((e) => e.type)).toContain(fish ? 'caught' : 'missed');
    for (const { view } of frames) {
      expect(Math.abs(view.yaw - start.yaw) * DEG, 'see HEAD in catch.js').toBeLessThanOrEqual(22 + 1e-6);
      expect(Math.abs(view.pitch - start.pitch) * DEG, 'see HEAD in catch.js').toBeLessThanOrEqual(9 + 0.04 * DEG + 0.6);
      expect(apart([view.x, view.y, view.z], [start.x, start.y, start.z])).toBeLessThan(0.3);
    }
    const last = frames.at(-1).view;
    expect(apart([last.x, last.y, last.z, last.yaw, last.pitch], [start.x, start.y, start.z, start.yaw, start.pitch]), 'the head does not come back').toBeLessThan(0.02);
  });

  it('takes the fish crosswise into the jaws, low in the picture, with its own length', () => {
    const { frames, shut } = caught;
    const thing = caught.events.find((e) => e.type === 'caught');
    const held = frames.slice(shut, shut + Math.floor(TIMES.down * STEPS_PER_SECOND));
    for (const { held: fish, view } of held) {
      expect(apart(fish.position, toWorld(cameraOf(view), JAWS)), 'the fish has left the jaws: see heldFish in catch.js').toBeLessThan(0.01);
      expect(fish.length).toBe(thing.length);
      const nose = new Vector3(1, 0, 0).applyQuaternion(new Quaternion().fromArray(fish.quaternion));
      expect(Math.abs(nose.dot(new Vector3(...forwardOf(view)))), 'the fish is not crosswise: see heldFish').toBeLessThan(0.35);
    }
    expect(Math.atan2(-JAWS[1], -JAWS[2]) * DEG).toBeGreaterThan(20);
    expect(frames.at(-1).held, 'the fish is still there').toBeNull();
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

  it('splashes where the ray of a miss meets the ledge or the pool below, and only there', () => {
    expect(strikeOf({ yaw: 0, pitch: 0.1 }), 'a ray into the air').toBeNull();
    expect(strikeOf({ yaw: 0, pitch: -0.05 }), 'further off than the water is seen').toBeNull();
    const ledge = strikeOf({ yaw: 0.2, pitch: -0.7 });
    const pool = strikeOf({ yaw: 0.2, pitch: -0.35 });
    expect(worldToDay(ledge)[1]).toBeCloseTo(PLACE.lipHeight, 1);
    expect(worldToDay(pool)[1]).toBeCloseTo(PLACE.pool);
    for (const [hit, pitch] of [[ledge, -0.7], [pool, -0.35]]) expect(angleBetween(worldToDay(hit), viewDirection(0.2, pitch))).toBeLessThan(0.1);
    for (const { run } of clicks.filter((c) => !c.fish)) {
      const water = strikeOf(run.ray);
      expect(run.effects.filter((e) => e.type === 'land').map((e) => e.at)).toEqual(water ? [water] : []);
      expect(run.effects.filter((e) => e.type === 'slap'), 'a sheet of water: only drops in a chomp').toEqual([]);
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

describe('the fish on its way into the mouth', () => {
  // Clicks on any fish in sight, early ones too, through whole afternoons, with the school that draws them.
  function afternoons(seed) {
    const random = randomFrom(seed);
    const chomp = createChomp();
    const school = createSchool(new Color(1, 0.8, 0.5));
    let chosen = null;
    const clock = createClock(seed, {
      hazards: false,
      aim: (state, look, to) => to ?? look,
      onStep(found, state, day, mouse) {
        school.note(found, state, day);
        chomp.note(found, state, day, mouse);
      },
    });
    clock.runTo('fishing', 0);
    const look = { yaw: 0, pitch: 0 };
    const trails = new Map();
    let last = 0;
    while (clock.day.state.phase === 'fishing') {
      const { state } = clock.day;
      const fish = state.things.filter((t) => !t.kept && inSight(t.place));
      if (fish.length && random() < 0.04) {
        chosen = fish[Math.floor(random() * fish.length)];
        clock.press({ yaw: Math.atan2(chosen.place[0], -chosen.place[2]), pitch: Math.atan2(chosen.place[1], Math.hypot(chosen.place[0], chosen.place[2])) });
      }
      clock.steps(1, look);
      const made = chomp.frame(state, poseAt(state), look);
      school.hold(made.held ? [made.held] : []);
      school.update(state, { x: made.view.x, y: made.view.y, z: made.view.z }, made.drawn);
      last++;
      for (const pose of [...school.poses(), ...(made.held ? [made.held] : [])]) {
        const trail = trails.get(pose.id) ?? { steps: [], kept: false };
        trail.kept ||= state.things.some((t) => t.id === pose.id && t.kept);
        trail.steps.push({ ...pose, at: last, kept: trail.kept });
        trails.set(pose.id, trail);
      }
    }
    return [...trails.values()].filter((t) => t.kept);
  }

  it('never jumps, turns or grows from the click to the swallow', () => {
    let seen = 0;
    for (let seed = 1; seed <= 12; seed++) {
      for (const { steps } of afternoons(seed)) {
        seen++;
        for (let i = 1; i < steps.length; i++) {
          const [a, b] = [steps[i - 1], steps[i]];
          // Before the click the fish is the school's own.
          if (!b.kept || b.at !== a.at + 1) continue;
          const when = `seed ${seed}, fish ${b.id}, step ${i}: see towards in school.js and heldFish in catch.js`;
          expect(apart(a.position, b.position), `it jumps, ${when}`).toBeLessThan(0.2);
          const turn = new Quaternion().fromArray(a.quaternion).angleTo(new Quaternion().fromArray(b.quaternion));
          expect(turn * DEG, `it flips, ${when}`).toBeLessThan(25);
          expect(Math.abs(a.length - b.length), `it grows, ${when}`).toBeLessThan(0.001);
        }
      }
    }
    expect(seen).toBeGreaterThan(40);
  }, 60000);
});

describe('the view of the fishing', () => {
  it('stands still wherever the pointer goes and whatever the arrows do', () => {
    const heard = {};
    vi.stubGlobal('addEventListener', (name, call) => { heard[name] = call; });
    vi.stubGlobal('innerWidth', 1600);
    vi.stubGlobal('innerHeight', 900);
    const mouse = createLook();
    for (const [x, y] of [[0, 0], [1600, 900], [1600, 0], [200, 800]]) {
      heard.pointermove({ clientX: x, clientY: y });
      heard.keydown({ code: 'ArrowLeft', preventDefault() {} });
      for (let i = 0; i < 60; i++) mouse.step(1 / 60, true);
      expect([mouse.look.yaw, mouse.look.pitch]).toEqual([0, 0]);
    }
    expect(mouse.pointer.x).toBeCloseTo(-0.75);
    vi.unstubAllGlobals();
  });
});
