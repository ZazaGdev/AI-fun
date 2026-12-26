import { Quaternion } from 'three/webgpu';
import { mix } from '../place/noise.js';
import { createFish } from './fish.js';
import { createRibbons } from './ribbons.js';
import { poseOf } from './motion.js';
import { SPLASH, createSplashes } from './splash.js';
import { dayToWorld, turnToWorld } from './space.js';
import { makeNoise } from '../place/water-kit.js';
import { createWater } from './water-look.js';

const from = new Quaternion();
const to = new Quaternion();

function towards(a, b, t) {
  if (t <= 0) return a;
  const made = { ...a };
  for (const key of ['length', 'curl', 'wave', 'arch', 'gape']) made[key] = mix(a[key], b[key], t);
  made.position = a.position.map((v, i) => mix(v, b.position[i], t));
  made.quaternion = from.fromArray(a.quaternion).slerp(to.fromArray(b.quaternion), t).toArray();
  return made;
}

export function createSchool(sunColor) {
  const fish = createFish(sunColor);
  const noise = makeNoise();
  const water = createWater(sunColor);
  const splashes = createSplashes(noise, sunColor, water);
  const ribbons = createRibbons(noise, water);
  const splash = (what) => {
    splashes.add(what);
    if (!what.drops && (what.type === SPLASH.slap || what.type === SPLASH.burst)) ribbons.add(what);
  };
  const slid = new Map();
  let poses = [];
  let extra = [];
  let day = null;

  const forget = () => {
    slid.clear();
    splashes.clear();
    ribbons.clear();
    fish.forget();
    poses = [];
  };

  function note(events, state) {
    for (const event of events) {
      const seed = ((event.id ?? 0) * 0.618) % 1;
      const length = event.length;
      if (event.type === 'throw') {
        const thing = state.things.find((one) => one.id === event.id);
        if (!thing) continue;
        splashes.add({
          type: SPLASH.leave, key: event.id, seed, length, time: thing.startTime,
          at: dayToWorld(thing.arc.start), velocity: turnToWorld(thing.arc.velocity), gravity: thing.arc.gravity,
        });
      } else if (event.type === 'splash' && event.into) {
        splashes.end(event.id, state.time);
        splashes.add({ type: SPLASH.land, seed: (seed + 0.37) % 1, length, time: state.time, at: dayToWorld(event.place), velocity: turnToWorld(event.direction) });
      } else if (event.type === 'slide') {
        slid.set(event.id, state.time);
        splashes.end(event.id, state.time);
        splash({ type: SPLASH.slap, seed, length, time: state.time, at: dayToWorld(event.place), velocity: turnToWorld(event.direction) });
      } else if (event.type === 'caught') {
        splashes.end(event.id, state.time);
      }
    }
  }

  return {
    meshes: [...fish.meshes, splashes.mesh, ribbons.mesh],
    // Told the day by the clock, because a still makes a new one without warning.
    note(events, state, made) {
      if (made !== day) {
        day = made;
        forget();
      }
      note(events, state);
    },
    update(state, eye, drawn) {
      poses = state.things.filter((thing) => thing.kind === 'salmon' || thing.kind === 'golden').map((thing) => {
        const pose = poseOf(thing, state.time, slid.get(thing.id));
        return drawn?.id === thing.id ? towards(pose, drawn.pose, drawn.weight) : pose;
      });
      fish.show([...poses, ...extra], eye);
      splashes.update(state.time);
      ribbons.update(state.time);
    },
    hold(list) {
      extra = list;
    },
    splash,
    poses: () => poses,
    // Drawn once out of sight while loading, so that the first leap does not build the shaders.
    warm(on) {
      const sample = { id: -1, position: [0, -30, -18], quaternion: [0, 0, 0, 1], length: 0.5, curl: 0, wave: 0, phase: 0, gape: 0, arch: 0, kind: 0, male: 1, seed: 0.5 };
      fish.show(on ? [sample, { ...sample, id: -2, position: [0, -40, -30] }] : [], { x: 0, y: -30, z: -18 });
      if (on) splashes.add({ type: SPLASH.leave, at: [0, -30, -18], velocity: [0, 1, 0], time: 0, seed: 0.5 });
      if (on) splash({ type: SPLASH.burst, at: [0, -30, -18], velocity: [0, 1, 0], time: 0, seed: 0.5 });
      if (on) {
        splashes.update(0);
        ribbons.update(0);
      } else {
        splashes.clear();
        ribbons.clear();
      }
    },
  };
}
