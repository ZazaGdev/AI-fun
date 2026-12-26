// Everything here is a function of the day's time, so that the same inputs give the same poses and a still can be taken
// at any moment of a chomp.
import { Vector3 } from 'three/webgpu';
import { armed } from '../body/arm.js';
import { inSight } from '../day/aim.js';
import { coneOf } from '../day/day.js';
import { CHOMP, STEPS_PER_SECOND } from '../day/numbers.js';
import { placeAt } from '../day/throws.js';
import { dayToWorld } from '../fish/space.js';
import { looksOf, facing } from '../fish/motion.js';
import { clamp, mix, smooth } from '../place/noise.js';
import { GONE, HELD, MOUTH, SIDE, between, bump, cameraOf, clap, ease, grip, lerp, standing, toWorld, wayToWorld } from './catch-shapes.js';
import { poseAt } from './pose.js';
import { aimOf, anglesTo, forwardOf, viewOf } from './view.js';

export const TIMES = { toMouth: 0.25, atMouth: 0.37, gone: 0.45, back: 0.42, home: 0.94, slap: 0.24, missHome: 0.54 };
const BEAT = Math.PI * 2 * 6;
const THRUST = 0.3;
const DRY = 20;

const still = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0 });
const mixOff = (a, b, t) => Object.fromEntries(Object.keys(a).map((key) => [key, mix(a[key], b[key], t)]));
const moved = (view, off) => Object.fromEntries(Object.entries(view).map(([key, v]) => [key, v + off[key]]));

function headOff(view, aim, thrust, turn) {
  const to = { yaw: view.yaw + aim.yaw * turn, pitch: view.pitch + aim.pitch * turn };
  const [x, y, z] = forwardOf(to).map((v) => v * THRUST * thrust);
  return { x, y: y - 0.035 * thrust, z, yaw: aim.yaw * turn, pitch: aim.pitch * turn, roll: 0, fov: 0 };
}

export function createChomp({ onEffect = () => {} } = {}) {
  let day = null;
  let record = null;
  let wet = { from: -100, amount: 0 };
  let due = [];

  const wetAt = (time) => wet.amount * clamp(1 - (time - wet.from) / DRY, 0, 1);
  const soak = (time, more) => {
    wet = { from: time, amount: Math.min(1, wetAt(time) + more) };
  };

  function heldFish(camera, a) {
    const { fish } = record;
    const down = ease((a - TIMES.toMouth) / (TIMES.atMouth - TIMES.toMouth));
    const past = ease((a - TIMES.atMouth) / (TIMES.gone - TIMES.atMouth));
    const place = lerp(lerp(HELD, MOUTH, down), GONE, past);
    const beat = a * BEAT;
    const strength = 1 - 0.55 * down;
    place[1] += 0.014 * Math.sin(beat + 0.6) * strength;
    const forward = [fish.hand * 0.97, 0.16 + 0.08 * Math.sin(beat * 0.5 + 1) * strength, 0.09 * Math.cos(beat) * strength + 0.02];
    return {
      id: fish.id,
      position: toWorld(camera, place),
      quaternion: facing(wayToWorld(camera, forward), wayToWorld(camera, [0, 1, 0.12]), fish.hand * (0.1 + 0.28 * Math.sin(beat - 0.4) * strength)).toArray(),
      length: fish.length,
      curl: fish.hand * (0.25 + 0.95 * Math.cos(beat - 0.9) * strength),
      wave: 0.42 * strength,
      phase: a * 34 + 1,
      gape: 0.34 + 0.16 * Math.sin(beat * 0.5),
      arch: 0.35 + 0.35 * Math.sin(beat - 2) * strength,
      kind: fish.kind,
      male: fish.male,
      seed: fish.seed,
    };
  }

  function frameAt(time, view, stones) {
    const idle = { view, paws: stones, held: null, drawn: null, blur: 0, nod: 0, snort: 0, snortAge: 0, fill: 0 };
    if (!record) return idle;
    const { from, aim } = record;
    if (record.end === null) {
      const u = clamp((time - record.press) * STEPS_PER_SECOND / Math.round(CHOMP.lunge * STEPS_PER_SECOND), 0, 1);
      // The paws are away first and arrive last, so that they are in the picture for most of the tenth of a second.
      const go = 1 - (1 - u) ** 1.8;
      const off = mixOff(from.off, headOff(view, aim, 1, 1), ease(u));
      off.fov = mix(from.off.fov, u < 0.5 ? -5 * smooth(0, 0.5, u) : mix(-5, 3, smooth(0.5, 1, u)), Math.min(1, u * 4));
      const eyes = moved(view, off);
      const camera = cameraOf(eyes);
      const target = record.fish ? grip(camera, HELD, -0.9, record.fish.hand, 1) : clap(camera);
      const paws = target.map((to, i) => between(from.paws[i] ?? stones[i], to, go, wayToWorld(camera, [SIDE[i] * 0.24, 0.1, 0])));
      const drawn = record.fish ? { id: record.fish.id, pose: heldFish(camera, 0), weight: smooth(0.1, 1, u) ** 1.5 } : null;
      return { ...idle, view: eyes, paws, drawn, blur: Math.sin(Math.PI * u), nod: 0.014 * ease(u), fill: record.fish ? ease(u) : 0 };
    }
    const a = time - record.end;
    return record.caught ? holding(a, view, stones) : missing(a, view, stones);
  }

  function holding(a, view, stones) {
    const { aim } = record;
    const home = ease((a - TIMES.back) / (TIMES.home - TIMES.back));
    const thrust = (1 - 0.3 * smooth(0.02, 0.3, a)) * (1 - ease((a - TIMES.back) / 0.45));
    const off = headOff(view, aim, thrust, 1 - ease((a - TIMES.back) / 0.5));
    off.fov = 3 * (1 - smooth(0, 0.22, a));
    const shake = smooth(0.19, 0.26, a) * (1 - smooth(0.49, 0.58, a));
    off.yaw += 0.13 * shake * Math.sin((a - 0.19) * Math.PI * 2 * 5.4);
    off.roll += 0.07 * shake * Math.sin((a - 0.19) * Math.PI * 2 * 5.4 - 0.7);
    const gulp = bump(0.42, 0.68, a);
    off.pitch -= 0.08 * gulp;
    off.y -= 0.035 * gulp;
    const eyes = moved(view, off);
    const camera = cameraOf(eyes);
    const fishAt = lerp(HELD, MOUTH, ease((Math.min(a, TIMES.atMouth) - TIMES.toMouth) / (TIMES.atMouth - TIMES.toMouth)));
    const held = grip(camera, fishAt, Math.min(a, TIMES.back) * BEAT - 0.9, record.fish.hand, 1 - smooth(0.03, 0.17, a));
    const paws = held.map((from, i) => between(from, stones[i], home, wayToWorld(camera, [SIDE[i] * 0.09, 0.07, 0])));
    const fish = a < TIMES.gone ? heldFish(camera, a) : null;
    const nod = 0.014 * (1 - ease((a - 0.5) / 0.3)) + 0.012 * bump(0.28, 0.46, a);
    return { view: eyes, paws, held: fish, drawn: null, blur: 0, nod, snort: 0, snortAge: 0, fill: 1 - home };
  }

  function missing(a, view, stones) {
    const { aim } = record;
    const off = headOff(view, aim, 1 - ease((a - 0.02) / 0.42), 1 - ease((a - 0.05) / 0.45));
    off.fov = 3 * (1 - smooth(0, 0.22, a));
    off.pitch -= 0.05 * bump(0.14, 0.44, a);
    off.y -= 0.03 * bump(0.14, 0.44, a);
    const eyes = moved(view, off);
    const camera = cameraOf(eyes);
    const struck = clap(camera, 0.07 * bump(0, 0.14, a) * 0.6 + 0.07 * ease(a / 0.14));
    const flat = cameraOf(view);
    const slapped = stones.map((stone, i) => {
      const way = wayToWorld(flat, [SIDE[i] * 0.13, 0, -0.1]);
      return { ...stone, wrist: [stone.wrist[0] + way[0], stone.wrist[1] - 0.045, stone.wrist[2] + way[2]], spread: 2.4, load: 0.8 };
    });
    const down = ease((a - 0.05) / (TIMES.slap - 0.05));
    const home = ease((a - TIMES.slap - 0.02) / (TIMES.missHome - TIMES.slap - 0.02));
    const paws = struck.map((from, i) => {
      const hit = between(from, slapped[i], down, wayToWorld(camera, [SIDE[i] * 0.05, 0.05, 0]));
      return home > 0 ? between(slapped[i], stones[i], home, [0, 0.07, 0]) : hit;
    });
    const snort = bump(0.14, 0.62, a);
    return { view: eyes, paws, held: null, drawn: null, blur: 0, nod: 0.014 * (1 - ease(a / 0.4)), snort, snortAge: clamp((a - 0.14) / 0.48, 0, 1) };
  }

  const baseOf = (state, look) => {
    const pose = poseAt(state);
    return { pose, view: viewOf(pose, look), stones: pose.paws.map(standing) };
  };

  const later = (at, run) => due.push({ at, run });

  function pawsAt(time, state, look) {
    const { view, stones } = baseOf(state, look);
    return { frame: frameAt(time, view, stones), view };
  }

  function splashAtPaws(time, state, look, seed, length, burst) {
    const { frame } = pawsAt(time, state, look);
    frame.paws.forEach((paw, i) => {
      const at = [paw.wrist[0], paw.wrist[1] - 0.07, paw.wrist[2] - 0.12];
      onEffect({ type: 'slap', at, velocity: [SIDE[i] * 0.3, -1, -0.4], time, length, seed: (seed + i * 0.41) % 1 });
      if (burst) onEffect({ type: 'burst', at: [at[0], at[1] + 0.06, at[2]], velocity: [SIDE[i] * 0.4, 0.8, 0], time, length, seed: (seed + 0.2 + i * 0.41) % 1 });
    });
  }

  function press(state, events, look) {
    const { view, stones } = baseOf(state, look);
    const before = frameAt(state.time, view, stones);
    const eyes = before.view;
    const off = Object.fromEntries(Object.keys(still()).map((key) => [key, eyes[key] - view[key]]));
    const aim = aimOf(view);
    const thing = inSight(state.things, aim.yaw, aim.pitch, coneOf(state.day), CHOMP.reach);
    let fish = null;
    let turn = { yaw: 0, pitch: 0 };
    if (thing) {
      const age = state.time + CHOMP.lunge - thing.arc.from / STEPS_PER_SECOND;
      const to = anglesTo(view, dayToWorld(thing.sliding ? thing.place : placeAt(thing.arc, age)));
      // Only part of the way up, so that the falls stay behind the catch and not the sky.
      turn = { yaw: clamp(to.yaw - view.yaw, -0.35, 0.35), pitch: clamp((to.pitch - view.pitch) * 0.4, -0.2, 0.18) };
      fish = fishOf(thing);
    }
    record = { press: state.time, end: null, caught: false, aim: turn, fish, from: { off, paws: before.paws } };
    due = [];
    later(state.time + 0.02, (s, l) => splashAtPaws(s.time, s, l, 0.13, 0.3, false));
  }

  const fishOf = (thing) => ({ id: thing.id, length: clamp(thing.length * 1.36, 0.76, 0.82), ...looksOf(thing) });

  function caught(state, event, look) {
    record.end = state.time;
    record.caught = true;
    record.fish = fishOf(event);
    soak(state.time, 0.85);
    const { frame, view } = pawsAt(state.time, state, look);
    const camera = cameraOf(frame.view);
    const at = toWorld(camera, HELD);
    const toEye = [view.x - at[0], view.y - at[1], view.z - at[2]];
    // Begun before the hit, so that the drops are already in the air while everything stands still.
    onEffect({ type: 'burst', at, velocity: new Vector3(...toEye).normalize().toArray(), along: wayToWorld(camera, [1, 0.17, 0]), time: state.time - 0.07, length: record.fish.length, seed: record.fish.seed });
    later(state.time + 0.09, (s) => onEffect({ type: 'eye', time: s.time, count: 9, seed: event.id }));
    for (const [k, after] of [0.27, 0.4].entries()) later(state.time + after, (s, l) => splashAtPaws(s.time, s, l, 0.3 + k * 0.27, 0.22, true));
    later(state.time + TIMES.home - 0.04, (s, l) => {
      soak(s.time, 0.1);
      splashAtPaws(s.time, s, l, 0.71, 0.3, false);
    });
  }

  function missed(state) {
    record.end = state.time;
    record.caught = false;
    record.fish = null;
    later(state.time + TIMES.slap, (s, l) => {
      soak(s.time, 0.6);
      splashAtPaws(s.time, s, l, 0.57, 0.6, true);
      onEffect({ type: 'eye', time: s.time, count: 10, seed: Math.round(s.time * 100) });
    });
  }

  return {
    note(events, state, made, look) {
      if (made !== day) {
        day = made;
        record = null;
        due = [];
        wet = { from: -100, amount: 0 };
        onEffect({ type: 'clear' });
      }
      for (const event of events) {
        if (event.type === 'press' && state.phase === 'fishing') press(state, events, look);
        else if (event.type === 'caught' && record) caught(state, event, look);
        else if (event.type === 'missed' && record) missed(state);
      }
      while (due.length && due.some((one) => state.time >= one.at)) {
        const k = due.findIndex((one) => state.time >= one.at);
        due.splice(k, 1)[0].run(state, look);
      }
    },
    frame(state, pose, look) {
      const view = viewOf(pose, look);
      const made = frameAt(state.time, view, pose.paws.map(standing));
      // Untouched outside a chomp, because the moss is pressed by the angles a chomp's paws do not have.
      const paws = record ? made.paws : pose.paws;
      return { ...made, paws: paws.map((paw, i) => armed(i, made.view, paw)), wet: wetAt(state.time) };
    },
  };
}
