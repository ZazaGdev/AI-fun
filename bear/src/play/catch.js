// Everything here is a function of the day's time, so that the same inputs give the same poses and a still can be taken
// at any moment of a chomp.
import { Quaternion, Vector3 } from 'three/webgpu';
import { armed } from '../body/arm.js';
import { viewDirection } from '../day/aim.js';
import { PLACE } from '../day/numbers.js';
import { facing, looksOf, poseOf } from '../fish/motion.js';
import { dayToWorld } from '../fish/space.js';
import { groundHeight } from '../place/ground-height.js';
import { clamp, mix, smooth } from '../place/noise.js';
import { GONE, JAWS, THROAT, bump, cameraOf, ease, lerp, toWorld, wayToWorld } from './catch-shapes.js';
import { poseAt } from './pose.js';
import { forwardOf, viewOf, worldOfAim } from './view.js';

export const TIMES = { nod: 0.16, beat: 0.3, down: 0.32, back: 0.2, gone: 0.52, home: 0.6, missBack: 0.1, missHome: 0.5 };
const DEG = Math.PI / 180;
// Only part of the way, because a view thrown round to every click is smeared and loses the fish.
const HEAD = { yaw: 0.6, pitch: 0.4, yawMost: 22 * DEG, pitchMost: 9 * DEG, forward: 0.28 };
// Less than half of what would bring the whole snout into the picture, where it reared up as a brown cone.
const LIFT = 0.35;
const DRY = 20;
// The water further off is behind the banks.
const SPLASHES = 14;
const NEAREST = 0.8;
const FINE = 0.05;
// The water that runs over the stones stands this far above them.
const FILM = 0.1;

const still = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0 });
const mixOff = (a, b, t) => Object.fromEntries(Object.keys(a).map((key) => [key, mix(a[key], b[key], t)]));
const moved = (view, off) => Object.fromEntries(Object.entries(view).map(([key, v]) => [key, v + off[key]]));
const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function headOff(view, aim, share) {
  const yaw = clamp(turnTo(view.yaw, aim.yaw) * HEAD.yaw, -HEAD.yawMost, HEAD.yawMost);
  const pitch = clamp((aim.pitch - view.pitch) * HEAD.pitch, -HEAD.pitchMost, HEAD.pitchMost);
  const [x, y, z] = forwardOf({ yaw: view.yaw + yaw, pitch: view.pitch + pitch }).map((v) => v * HEAD.forward * share);
  return { x, y, z, yaw: yaw * share, pitch: pitch * share, roll: 0, fov: 0 };
}

function aimAt({ yaw, pitch }) {
  const way = worldOfAim(yaw, pitch);
  return { yaw: Math.atan2(-way[0], -way[2]), pitch: Math.asin(way[1]) };
}

// Where the click met the stones or the water, or null. Asked of the ground that is drawn, because the lip is a
// horseshoe whose sides reach further out than the straight edge of the rules.
export function strikeOf({ yaw, pitch }) {
  const way = viewDirection(yaw, pitch);
  if (way[1] >= 0) return null;
  for (let far = NEAREST; far <= SPLASHES; far += FINE) {
    const at = way.map((v) => v * far);
    const [x, y, z] = dayToWorld(at);
    const pool = y - at[1] + PLACE.pool;
    if (y <= Math.max(pool, groundHeight(x, z) + FILM)) return [x, Math.max(y, pool), z];
  }
  return null;
}

export function createChomp({ onEffect = () => {} } = {}) {
  let day = null;
  let record = null;
  let wet = { from: -100, amount: 0 };
  let due = [];
  const slid = new Map();

  const wetAt = (time) => wet.amount * clamp(1 - (time - wet.from) / DRY, 0, 1);
  const soak = (time, more) => {
    wet = { from: time, amount: Math.min(1, wetAt(time) + more) };
  };

  function heldFish(camera, a) {
    const { fish, side, phase, lying } = record;
    const down = ease((a - TIMES.down) / 0.1);
    const past = ease((a - TIMES.down - 0.08) / (TIMES.gone - TIMES.down - 0.08));
    const beat = a * Math.PI * 2 * 7;
    const strength = 1 - smooth(TIMES.beat - 0.1, TIMES.beat, a);
    const forward = [side * 0.97, 0.05 + 0.08 * Math.sin(beat * 0.5 + 1) * strength, 0.08 * Math.cos(beat) * strength + 0.02];
    return {
      id: fish.id,
      position: toWorld(camera, lerp(lerp(JAWS, THROAT, down), GONE, past)),
      quaternion: facing(wayToWorld(camera, forward), wayToWorld(camera, [0, 1, 0.12]), side * (0.15 + 0.25 * Math.sin(beat - 0.4) * strength)).toArray(),
      length: fish.length,
      curl: side * (0.2 + 0.8 * Math.cos(beat - 0.9) * strength),
      wave: 0.16 + 0.3 * strength,
      // Carried on from the flight, or the tail would flick as the jaws take it.
      phase: phase + a * 34,
      lying: lying * (1 - smooth(0, 0.2, a)),
      gape: 0.34 + 0.12 * Math.sin(beat * 0.5) * strength,
      arch: 0.3 + 0.35 * Math.sin(beat - 2) * strength,
      kind: fish.kind,
      male: fish.male,
      seed: fish.seed,
    };
  }

  function frameAt(time, view) {
    const idle = { view, held: null, drawn: null, jaws: { lift: 0, open: 0 } };
    if (!record) return idle;
    if (record.end !== null) {
      const a = time - record.end;
      return record.caught ? holding(a, view) : missing(a, view);
    }
    const { from, aim, fish, seconds } = record;
    const u = clamp((time - record.press) / seconds, 0, 1);
    const eyes = moved(view, mixOff(from.off, headOff(view, aim, 1), ease(u)));
    const drawn = fish ? { id: fish.id, pose: heldFish(cameraOf(eyes), 0), weight: ease(u) } : null;
    const jaws = {
      lift: mix(from.jaws.lift, LIFT, ease(u * 1.6)),
      open: mix(mix(from.jaws.open, 1, ease((u - 0.1) / 0.45)), fish ? 0.35 : 0, smooth(0.86, 1, u)),
    };
    return { ...idle, view: eyes, drawn, jaws };
  }

  // One nod as the jaws shut.
  function nodded(view, aim, a, back, home) {
    const off = headOff(view, aim, 1 - ease((a - back) / (home - back)));
    off.pitch -= 0.04 * bump(0, TIMES.nod, a);
    return moved(view, off);
  }

  function holding(a, view) {
    const eyes = nodded(view, record.aim, a, TIMES.back, TIMES.home);
    const fish = a < TIMES.gone ? heldFish(cameraOf(eyes), a) : null;
    const jaws = {
      lift: LIFT * (1 - ease((a - TIMES.down) / (TIMES.home - TIMES.down))),
      open: 0.35 * (1 - ease((a - TIMES.down + 0.05) / 0.15)),
    };
    return { view: eyes, held: fish, drawn: null, jaws };
  }

  function missing(a, view) {
    const eyes = nodded(view, record.aim, a, TIMES.missBack, TIMES.missHome);
    const jaws = { lift: LIFT * (1 - ease((a - 0.14) / 0.3)), open: 0 };
    return { view: eyes, held: null, drawn: null, jaws };
  }

  const viewNow = (state, look) => viewOf(poseAt(state), look);

  const later = (at, run) => due.push({ at, run });

  const fishOf = (thing) => ({ id: thing.id, length: thing.length, ...looksOf(thing) });

  const flightOf = (thing, time) => {
    const { phase, lying, quaternion } = poseOf(thing, time, slid.get(thing.id));
    return { phase, lying, quaternion };
  };

  function press(state, event, look) {
    const view = viewNow(state, look);
    const before = frameAt(state.time, view);
    const off = Object.fromEntries(Object.keys(still()).map((key) => [key, before.view[key] - view[key]]));
    const thing = state.things.find((one) => one.id === event.id);
    record = {
      press: state.time, end: null, caught: false, seconds: event.seconds, aim: aimAt(event),
      thing, fish: thing ? fishOf(thing) : null, side: 1, phase: 0, lying: 0, from: { off, jaws: before.jaws },
    };
    due = [];
    if (!thing) return;
    const flying = flightOf(thing, state.time);
    const nose = new Vector3(1, 0, 0).applyQuaternion(new Quaternion().fromArray(flying.quaternion));
    // Turned the shorter way round into the jaws, or it would spin on its way there.
    record.side = nose.dot(new Vector3(...wayToWorld(cameraOf(before.view), [1, 0, 0]))) < 0 ? -1 : 1;
    Object.assign(record, { phase: flying.phase, lying: flying.lying });
  }

  function caught(state, event, look) {
    record.end = state.time;
    record.caught = true;
    record.fish = fishOf(event);
    if (record.thing) {
      const { phase, lying } = flightOf(record.thing, state.time);
      Object.assign(record, { phase, lying });
    }
    soak(state.time, 0.85);
    const view = viewNow(state, look);
    const camera = cameraOf(frameAt(state.time, view).view);
    const at = toWorld(camera, JAWS);
    const toEye = new Vector3(view.x - at[0], view.y - at[1], view.z - at[2]).normalize().toArray();
    const { length, seed } = record.fish;
    // Begun before the hit, so that the drops are already in the air while everything stands still.
    onEffect({ type: 'burst', at, velocity: toEye, along: wayToWorld(camera, [1, 0.12, 0]), time: state.time - 0.07, length, seed });
    later(state.time + 0.09, (s) => onEffect({ type: 'eye', time: s.time, count: 5, seed: event.id }));
  }

  function missed(state, event) {
    record.end = state.time;
    record.caught = false;
    record.fish = null;
    const water = strikeOf(event);
    if (!water) return;
    const seed = (state.time * 0.618) % 1;
    onEffect({ type: 'land', at: water, velocity: [0, -1, 0], time: state.time - 0.03, length: 0.4, seed });
    onEffect({ type: 'burst', at: [water[0], water[1] + 0.06, water[2]], velocity: [0, 1, 0], time: state.time, length: 0.8, seed: (seed + 0.2) % 1 });
    // Nothing from the pool comes up as far as the eye.
    if (water[1] < dayToWorld([0, PLACE.lipHeight - 0.5, 0])[1]) return;
    soak(state.time, 0.3);
    later(state.time + 0.08, (s) => onEffect({ type: 'eye', time: s.time, count: 6, seed: Math.round(s.time * 100) }));
  }

  return {
    note(events, state, made, look) {
      if (made !== day) {
        day = made;
        record = null;
        due = [];
        slid.clear();
        wet = { from: -100, amount: 0 };
        onEffect({ type: 'clear' });
      }
      for (const event of events) {
        if (event.type === 'slide') slid.set(event.id, state.time);
        else if (event.type === 'press' && state.phase === 'fishing') press(state, event, look);
        else if (event.type === 'caught' && record) caught(state, event, look);
        else if (event.type === 'missed' && record) missed(state, event);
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
      const made = frameAt(state.time, viewOf(pose, look));
      // The paws stay where they stand: only the arms follow the head.
      return { ...made, paws: pose.paws.map((paw, i) => armed(i, made.view, paw)), wet: wetAt(state.time) };
    },
  };
}
