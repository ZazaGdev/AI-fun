// Everything here is a function of the day's time, so that the same inputs give the same poses and a still can be taken
// at any moment of a chomp.
import { Vector3 } from 'three/webgpu';
import { armed } from '../body/arm.js';
import { viewDirection } from '../day/aim.js';
import { PLACE } from '../day/numbers.js';
import { dayToWorld } from '../fish/space.js';
import { looksOf, facing } from '../fish/motion.js';
import { clamp, mix, smooth } from '../place/noise.js';
import { GONE, JAWS, JAW_DIP, SIDE, THROAT, between, bump, cameraOf, ease, lerp, standing, toWorld, under, wayToWorld } from './catch-shapes.js';
import { poseAt } from './pose.js';
import { viewOf, worldOfAim } from './view.js';

export const TIMES = { pawUp: 0.25, shake: 0.1, pawDown: 0.4, back: 0.42, gone: 0.56, home: 0.94, missBack: 0.1, missHome: 0.54 };
const BEAT = Math.PI * 2 * 6;
const SHAKES = Math.PI * 2 * 5;
const THRUST = 0.25;
const AHEAD = 0.4;
const DRY = 20;
// Further than a fish can be taken, because a click on the water beside the bear has to be answered by the water.
const SPLASHES = 2.8;

const still = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0 });
const mixOff = (a, b, t) => Object.fromEntries(Object.keys(a).map((key) => [key, mix(a[key], b[key], t)]));
const moved = (view, off) => Object.fromEntries(Object.entries(view).map(([key, v]) => [key, v + off[key]]));
const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function headOff(view, aim, thrust, turn) {
  const [x, y, z] = aim.way.map((v) => v * THRUST * thrust);
  return { x, y, z, yaw: turnTo(view.yaw, aim.yaw) * turn, pitch: (aim.pitch - view.pitch) * turn, roll: 0, fov: 0 };
}

// The eyes turn past the clicked place by the dip of the jaws, so that the jaws and not the eyes end up on it.
function aimAt({ yaw, pitch }) {
  const way = worldOfAim(yaw, pitch);
  return { way, yaw: Math.atan2(-way[0], -way[2]), pitch: Math.asin(way[1]) + JAW_DIP };
}

export function strikeOf({ yaw, pitch }) {
  const way = viewDirection(yaw, pitch);
  if (way[1] >= 0) return null;
  const far = PLACE.lipHeight / way[1];
  const at = way.map((v) => v * far);
  return far <= SPLASHES && at[2] >= PLACE.lipEdge - 0.25 ? dayToWorld(at) : null;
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

  const shaken = (a) => smooth(TIMES.shake, TIMES.shake + 0.07, a) * (1 - smooth(TIMES.back, TIMES.back + 0.1, a));
  const swing = (a) => Math.sin((a - TIMES.shake) * SHAKES);

  function heldFish(camera, a) {
    const { fish } = record;
    const down = ease((a - TIMES.back) / 0.09);
    const past = ease((a - TIMES.back - 0.07) / (TIMES.gone - TIMES.back - 0.07));
    const beat = a * BEAT;
    const strength = 1 - 0.45 * down;
    // Behind the head, as a weight in the mouth is.
    const lag = shaken(a) * Math.sin((a - TIMES.shake) * SHAKES - 1.4);
    const place = lerp(lerp(JAWS, THROAT, down), GONE, past);
    place[0] += 0.035 * lag;
    place[1] += 0.014 * Math.sin(beat + 0.6) * strength;
    const forward = [fish.hand * 0.97, 0.12 + 0.12 * Math.sin(beat * 0.5 + 1) * strength + 0.14 * lag, 0.11 * Math.cos(beat) * strength + 0.02];
    return {
      id: fish.id,
      position: toWorld(camera, place),
      quaternion: facing(wayToWorld(camera, forward), wayToWorld(camera, [0, 1, 0.12]), fish.hand * (0.1 + 0.32 * Math.sin(beat - 0.4) * strength)).toArray(),
      length: fish.length,
      curl: fish.hand * (0.25 + 1.1 * Math.cos(beat - 0.9) * strength),
      wave: 0.46 * strength,
      phase: a * 34 + 1,
      gape: 0.34 + 0.16 * Math.sin(beat * 0.5),
      arch: 0.35 + 0.4 * Math.sin(beat - 2) * strength,
      kind: fish.kind,
      male: fish.male,
      seed: fish.seed,
    };
  }

  const raised = (camera, stone, up, place, beat) => {
    const { side } = record;
    return between(stone, under(camera, SIDE[side], place, beat), up, wayToWorld(camera, [SIDE[side] * 0.1, 0.02, 0]));
  };

  function frameAt(time, view, stones) {
    const idle = { view, paws: stones, held: null, drawn: null, blur: 0, nod: 0, jaws: { lift: 0, open: 0 }, snort: 0, snortAge: 0, fill: 0 };
    if (!record) return idle;
    if (record.end !== null) {
      const a = time - record.end;
      return record.caught ? holding(a, view, stones) : missing(a, view, stones);
    }
    const { from, aim, fish, seconds } = record;
    const u = clamp((time - record.press) / seconds, 0, 1);
    // A small draw back before the strike, then fast away and soft to a stop.
    const go = u < 0.14 ? -0.04 * Math.sin((Math.PI * u) / 0.14) : 1 - (1 - (u - 0.14) / 0.86) ** 2.2;
    const off = mixOff(from.off, headOff(view, aim, 1, 1), go);
    off.fov = mix(from.off.fov, u < 0.5 ? -4 * smooth(0, 0.5, u) : mix(-4, 2, smooth(0.5, 1, u)), Math.min(1, u * 4));
    const eyes = moved(view, off);
    const camera = cameraOf(eyes);
    // Already under way, or it could not be under the fish by the time the head shakes it.
    const paws = stones.map((stone, i) => {
      const back = between(from.paws[i] ?? stone, stone, clamp(go, 0, 1));
      return fish && i === record.side ? raised(camera, back, AHEAD * clamp(go, 0, 1), JAWS, 0) : back;
    });
    const drawn = fish ? { id: fish.id, pose: heldFish(camera, 0), weight: smooth(0.1, 1, u) ** 1.5 } : null;
    const bite = smooth(0.86, 1, u);
    const jaws = {
      lift: mix(from.jaws.lift, 1, ease(u * 1.6)),
      open: mix(mix(from.jaws.open, 1, ease((u - 0.1) / 0.45)), fish ? 0.35 : 0, bite),
    };
    return { ...idle, view: eyes, paws, drawn, jaws, blur: Math.sin(Math.PI * u), fill: fish ? ease(u) : 0 };
  }

  function holding(a, view, stones) {
    const { aim, side } = record;
    const thrust = (1 - 0.25 * smooth(0.02, 0.3, a)) * (1 - ease((a - TIMES.back) / 0.42));
    const off = headOff(view, aim, thrust, 1 - ease((a - TIMES.back) / 0.5));
    off.fov = 2 * (1 - smooth(0, 0.22, a));
    const shake = shaken(a);
    off.yaw += 0.12 * shake * swing(a);
    off.roll += 0.09 * shake * Math.sin((a - TIMES.shake) * SHAKES - 0.7);
    const gulp = bump(TIMES.back, TIMES.back + 0.3, a);
    off.pitch += 0.05 * bump(TIMES.back - 0.04, TIMES.back + 0.14, a) - 0.09 * gulp;
    off.y -= 0.03 * gulp;
    const eyes = moved(view, off);
    const camera = cameraOf(eyes);
    const up = AHEAD + (1 - AHEAD) * ease(a / TIMES.pawUp);
    const home = ease((a - TIMES.pawDown) / (TIMES.home - TIMES.pawDown));
    // A paw cannot follow a shaking head, so it takes only part of the swing.
    const steady = cameraOf({ ...eyes, yaw: eyes.yaw - 0.6 * 0.12 * shake * swing(a) });
    const place = lerp(JAWS, THROAT, 0.35 * ease((a - 0.3) / 0.1));
    const paws = stones.map((stone, i) => {
      if (i !== side) return stone;
      const under = raised(steady, stone, up, place, Math.sin(Math.min(a, TIMES.pawDown) * BEAT) * ease(a / 0.1));
      return home > 0 ? between(under, stone, home, wayToWorld(camera, [SIDE[i] * 0.07, 0.04, 0])) : under;
    });
    const fish = a < TIMES.gone ? heldFish(camera, a) : null;
    const jaws = {
      lift: 1 - ease((a - TIMES.back - 0.1) / 0.34),
      open: (0.35 + 0.06 * Math.sin(a * BEAT)) * (1 - ease((a - TIMES.back - 0.1) / 0.14)) + 0.5 * bump(TIMES.back - 0.02, TIMES.back + 0.16, a),
    };
    return { view: eyes, paws, held: fish, drawn: null, blur: 0, nod: 0.012 * bump(0.45, 0.7, a), jaws, snort: 0, snortAge: 0, fill: 1 - home };
  }

  function missing(a, view, stones) {
    const { aim } = record;
    const gone = ease((a - TIMES.missBack) / (TIMES.missHome - TIMES.missBack));
    const off = headOff(view, aim, 1 - gone, 1 - gone);
    off.fov = 2 * (1 - smooth(0, 0.22, a));
    off.pitch -= 0.035 * bump(0, 0.1, a) + 0.05 * bump(0.14, 0.44, a);
    const eyes = moved(view, off);
    const jaws = { lift: 1 - ease((a - 0.14) / 0.3), open: 0 };
    const snort = bump(0.14, 0.62, a);
    return { view: eyes, paws: stones, held: null, drawn: null, blur: 0, nod: 0, jaws, snort, snortAge: clamp((a - 0.14) / 0.48, 0, 1), fill: 0 };
  }

  const baseOf = (state, look) => {
    const pose = poseAt(state);
    return { pose, view: viewOf(pose, look), stones: pose.paws.map(standing) };
  };

  const later = (at, run) => due.push({ at, run });

  function frameOf(time, state, look) {
    const { view, stones } = baseOf(state, look);
    return { frame: frameAt(time, view, stones), view };
  }

  function press(state, event, look) {
    const { view, stones } = baseOf(state, look);
    const before = frameAt(state.time, view, stones);
    const off = Object.fromEntries(Object.keys(still()).map((key) => [key, before.view[key] - view[key]]));
    const thing = state.things.find((one) => one.id === event.id);
    record = {
      press: state.time, end: null, caught: false, seconds: event.seconds, aim: aimAt(event), side: event.yaw < 0 ? 0 : 1,
      fish: thing ? fishOf(thing) : null, from: { off, paws: before.paws, jaws: before.jaws },
    };
    due = [];
  }

  const fishOf = (thing) => ({ id: thing.id, length: clamp(thing.length * 1.36, 0.76, 0.82), ...looksOf(thing) });

  function caught(state, event, look) {
    record.end = state.time;
    record.caught = true;
    record.fish = fishOf(event);
    soak(state.time, 0.85);
    const { frame, view } = frameOf(state.time, state, look);
    const camera = cameraOf(frame.view);
    const at = toWorld(camera, JAWS);
    const toEye = [view.x - at[0], view.y - at[1], view.z - at[2]];
    const { length, seed } = record.fish;
    // Begun before the hit, so that the drops are already in the air while everything stands still.
    onEffect({ type: 'burst', at, velocity: new Vector3(...toEye).normalize().toArray(), along: wayToWorld(camera, [1, 0.12, 0]), time: state.time - 0.07, length, seed });
    later(state.time + 0.09, (s) => onEffect({ type: 'eye', time: s.time, count: 9, seed: event.id }));
    for (const [k, after] of [0.2, 0.3].entries()) {
      later(state.time + after, (s, l) => {
        const now = cameraOf(frameOf(s.time, s, l).frame.view);
        onEffect({ type: 'burst', at: toWorld(now, [(k ? -1 : 1) * 0.16, JAWS[1], JAWS[2]]), velocity: wayToWorld(now, [(k ? -1 : 1) * 1.2, 0.4, 0]), time: s.time, length: length * 0.45, seed: (seed + 0.3 * (k + 1)) % 1 });
      });
    }
    later(state.time + TIMES.home - 0.04, (s, l) => {
      soak(s.time, 0.1);
      const { wrist } = frameOf(s.time, s, l).frame.paws[record.side];
      onEffect({ type: 'slap', at: [wrist[0], wrist[1] - 0.07, wrist[2] - 0.12], velocity: [SIDE[record.side] * 0.3, -1, -0.4], time: s.time, length: 0.3, seed: (seed + 0.71) % 1 });
    });
  }

  function missed(state, event, look) {
    record.end = state.time;
    record.caught = false;
    record.fish = null;
    const water = strikeOf(event);
    const { frame } = frameOf(state.time, state, look);
    const camera = cameraOf(frame.view);
    const seed = (state.time * 0.618) % 1;
    if (!water) {
      onEffect({ type: 'burst', at: toWorld(camera, JAWS), velocity: wayToWorld(camera, [0, 0.3, 0.4]), time: state.time, length: 0.22, seed, drops: true });
      return;
    }
    onEffect({ type: 'land', at: water, velocity: [0, -1, 0], time: state.time - 0.03, length: 0.4, seed });
    onEffect({ type: 'burst', at: [water[0], water[1] + 0.06, water[2]], velocity: [0, 1, 0], time: state.time, length: 0.8, seed: (seed + 0.2) % 1, drops: true });
    soak(state.time, 0.3);
    later(state.time + 0.08, (s) => onEffect({ type: 'eye', time: s.time, count: 6, seed: Math.round(s.time * 100) }));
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
        if (event.type === 'press' && state.phase === 'fishing') press(state, event, look);
        else if (event.type === 'caught' && record) caught(state, event, look);
        else if (event.type === 'missed' && record) missed(state, event, look);
      }
      while (due.length && due.some((one) => state.time >= one.at)) {
        const k = due.findIndex((one) => state.time >= one.at);
        due.splice(k, 1)[0].run(state, look);
      }
    },
    frame(state, pose, look) {
      // A bite begun as the time ran out finishes and comes back, and nothing of it follows the bear home.
      if (record && state.phase !== 'fishing') {
        due = [];
        if (state.phase !== 'sunset') record = null;
        else if (record.end === null && state.time >= record.press + record.seconds) Object.assign(record, { end: state.time, caught: false, fish: null });
      }
      const view = viewOf(pose, look);
      const made = frameAt(state.time, view, pose.paws.map(standing));
      // Untouched outside a chomp, because the moss is pressed by the angles a chomp's paws do not have.
      const paws = record ? made.paws : pose.paws;
      return { ...made, paws: paws.map((paw, i) => armed(i, made.view, paw)), wet: wetAt(state.time) };
    },
  };
}
