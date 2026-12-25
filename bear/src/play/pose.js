import { forearm, headAt, pawAt } from '../body/gait.js';
import { LENGTHS } from '../day/numbers.js';
import { groundHeight } from '../place/ground-height.js';
import { clamp, mix, smooth } from '../place/noise.js';

export const EXPOSURE = 2.7;
const INSIDE_GAIN = 1.8;
const LOOK = { yaw: Math.PI / 3, down: 35 / 180 * Math.PI };
const IN_BED = 25 / 60;
const DEG = Math.PI / 180;
const FISHING = { yaw: 49 * DEG, pitch: -12 * DEG, tilt: [-35 * DEG, 25 * DEG] };
const EASE = 0.8;

// The walk's own clock starts from a stand, so that the first step is not at full speed at once.
export const walkClock = (seconds) => (seconds < EASE ? (seconds * seconds) / (2 * EASE) : seconds - EASE / 2);

const exposureAt = (s) => EXPOSURE * mix(INSIDE_GAIN, 1, smooth(0.2, 3.4, s));

const breath = (time) => Math.sin((time / 3.7) * Math.PI * 2);

// A positive roll, because the other way lifts the arm on the right out of the lower corner.
const BED_HEAD = { x: 0.02, up: 0.31, z: 0.08, yaw: -0.16, pitch: -0.18, roll: 0.56 };

// Wrists and elbows as heights above the ground, so that the moss may change under them.
const BED_PAWS = [
  { wrist: [-0.82, 0.09, -0.08], elbow: [-0.82, 0.09, 0.46], yaw: -0.3, pitch: -0.04, roll: 0, spread: 0.9, curl: 0.05, load: 0.3 },
  { wrist: [0.21, 0.095, -0.4], elbow: [0.6, 0.09, -0.11], yaw: 0.72, pitch: 0.03, roll: 0.2, spread: 1.5, curl: -0.15, load: 0.25 },
];

// The relation of eye, wrist and elbow of a planted paw in the walk, because two arms reaching any longer fill the picture as tubes.
const REACH = [-1, 1].map((side) => ({ wrist: [side * 0.2, 0.125, -0.73], elbow: [side * 0.47, 0.11, 0.09], yaw: -side * 0.02, pitch: 0.34, roll: 0, spread: 2.4, curl: -0.4, load: 0.35 }));
const DRAWN = -0.4;

const lifted = (p) => [p[0], p[1] + groundHeight(p[0], p[2]), p[2]];

function lying(paw, rise) {
  return { ...paw, wrist: lifted(paw.wrist), elbow: lifted(paw.elbow), lift: 0, planted: true, since: 1, rise };
}

function walkPaw(i, time) {
  const state = pawAt(i, time);
  return { ...state, roll: 0, elbow: forearm(i, state, time) };
}

const blend = (a, b, t) => {
  const out = { ...b };
  for (const key of ['pitch', 'yaw', 'roll', 'spread', 'curl', 'load']) out[key] = mix(a[key], b[key], t);
  out.wrist = a.wrist.map((v, i) => mix(v, b.wrist[i], t));
  out.elbow = a.elbow.map((v, i) => mix(v, b.elbow[i], t));
  return out;
};

function keyed(keys, t) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [from, a] = keys[i];
  const [to, b] = keys[i + 1];
  return mix(a, b, smooth(from, to, t));
}

function bedHead(time) {
  const air = breath(time);
  const { x, up, z, yaw, pitch, roll } = BED_HEAD;
  return { s: 0, x, y: groundHeight(x, z) + up + 0.004 * air, z, yaw, pitch: pitch + 0.005 * air, roll: roll + 0.006 * air };
}

function bedPaws(time) {
  return BED_PAWS.map((paw, i) => {
    const made = lying(paw, 0);
    const air = breath(time - 0.25) * (i ? 0.0025 : 0.001);
    made.wrist[1] += air;
    made.elbow[1] += air * 2;
    return made;
  });
}

const STRETCH = LENGTHS.stretch;
const REACHED = 1.05;
const DRAG = 1.6;
const DRAGGED = 2.45;

function stretchHead(t, time) {
  const from = bedHead(time);
  const to = headAt(0);
  const rest = { ...from, y: from.y - groundHeight(from.x, from.z) };
  const end = { ...to, y: to.y - groundHeight(to.x, to.z) };
  const of = (key, ...middle) => keyed([[0, rest[key]], ...middle, [STRETCH, end[key]]], t);
  const x = of('x', [REACHED, 0]);
  const z = of('z', [REACHED, 0.12], [DRAG, 0.12], [DRAGGED, 0.08]);
  return {
    s: 0,
    x,
    y: of('y', [0.6, 0.55], [REACHED, 0.58], [DRAG, 0.6], [DRAGGED, 0.59]) + groundHeight(x, z),
    z,
    yaw: of('yaw', [REACHED, 0]),
    pitch: of('pitch', [0.75, -0.5], [1.45, -0.43], [DRAGGED, -0.45]),
    roll: of('roll', [0.3, rest.roll * 0.75], [REACHED, 0]),
  };
}

function stretchPaws(t, time) {
  return bedPaws(time).map((from, i) => {
    const end = walkPaw(i, 0);
    const far = lying(REACH[i], 0);
    if (t <= REACHED) {
      const u = smooth(0.05, REACHED, t);
      const made = blend(from, far, u);
      // Carried over in an arc, because a paw does not slide to where it reaches.
      made.wrist[1] += Math.sin(Math.PI * u) * (i ? 0.08 : 0.1);
      return made;
    }
    // Dragged before it is set down, because the furrows must be seen being cut.
    const back = smooth(DRAG, DRAGGED, t);
    const near = { ...far, wrist: [far.wrist[0], 0, DRAWN], pitch: -0.08, curl: 0.2, spread: 2, elbow: [far.elbow[0] * 1.15, 0.12, 0.34] };
    near.wrist[1] = groundHeight(near.wrist[0], near.wrist[2]) + 0.095;
    near.elbow[1] += groundHeight(near.elbow[0], near.elbow[2]);
    const dragged = blend(far, near, back);
    const home = smooth(DRAGGED, STRETCH, t);
    if (home <= 0) return dragged;
    const made = blend(dragged, end, home);
    made.wrist[1] += Math.sin(Math.PI * home) * (i ? 0.07 : 0.03);
    return home >= 1 ? end : { ...made, planted: true, since: 1 };
  });
}

function furrowsAt(t) {
  const strength = smooth(REACHED - 0.05, DRAG, t);
  return [0, 1].map((i) => {
    const far = REACH[i].wrist;
    const near = mix(far[2], DRAWN, smooth(DRAG, DRAGGED, t));
    return { x: far[0], far: far[2] - 0.5, near: near - 0.24, strength };
  });
}

// The yawn only half shuts the eyes and is over before the claws drag, because the dragging has to be seen.
function lidsAt(phase, t) {
  if (phase === 'waking') return keyed([[0, 1], [0.35, 1], [1.05, 0.46], [1.5, 1], [1.75, 1], [2.45, 0.3], [2.85, 0.92], [3.1, 0.88], [4.3, 0]], Math.min(t, 4.3));
  if (phase === 'stretch') return keyed([[0, 0], [0.4, 0], [0.8, 0.45], [1.1, 0.45], [1.45, 0], [STRETCH, 0]], t);
  if (phase === 'sunset') return smooth(0, 2, t);
  return 0;
}

function focusAt(phase, t) {
  if (phase === 'waking') return { distance: mix(0.45, 5.6, smooth(3.1, 4.7, t)), strength: 1 };
  if (phase === 'bed') return { distance: 5.6, strength: 1 };
  if (phase === 'stretch') return { distance: mix(5.6, 1.1, smooth(0, 0.8, t)), strength: 1 - smooth(0.4, 1.4, t) };
  return { distance: 5, strength: 0 };
}

const BEFORE_WALK = ['waking', 'bed', 'stretch'];

export function poseAt({ phase, phaseTime, time }) {
  const lids = lidsAt(phase, phaseTime);
  const focus = focusAt(phase, phaseTime);
  const hint = phase === 'bed' && phaseTime > 1.5;
  if (BEFORE_WALK.includes(phase)) {
    const stretching = phase === 'stretch';
    const head = stretching ? stretchHead(phaseTime, time) : bedHead(time);
    const paws = stretching ? stretchPaws(phaseTime, time) : bedPaws(time);
    const free = stretching ? mix(IN_BED, 1, smooth(1.6, STRETCH, phaseTime)) : phase === 'bed' ? IN_BED : IN_BED * smooth(4.4, LENGTHS.waking, phaseTime);
    return {
      head, paws, walkTime: null, lids, focus, hint,
      exposure: exposureAt(0),
      breath: stretching ? smooth(0.7, 0.95, phaseTime) * (1 - smooth(1.3, 2, phaseTime)) : 0,
      breathAge: stretching ? clamp((phaseTime - 0.7) / 1.3, 0, 1) : 0,
      look: { yaw: LOOK.yaw * free, pitch: LOOK.down * free },
      furrows: furrowsAt(stretching ? phaseTime : 0),
      shadowBear: head.y > 0.52,
    };
  }
  // A fixed time, because the bear has long come to its stand by these phases.
  const walkTime = phase === 'walk' ? walkClock(phaseTime) : walkClock(LENGTHS.walk) + (phase === 'fishing' ? phaseTime : 100);
  let head = headAt(walkTime);
  const fishing = phase === 'fishing';
  if (fishing) {
    const settled = smooth(0, 1.6, phaseTime);
    const air = breath(time) * settled;
    head = { ...head, y: head.y + 0.006 * air, pitch: mix(head.pitch, FISHING.pitch, settled) + 0.004 * air, roll: head.roll + 0.003 * breath(time * 0.63) * settled };
  }
  return {
    head,
    paws: [walkPaw(0, walkTime), walkPaw(1, walkTime)],
    walkTime, lids, focus, hint,
    exposure: exposureAt(head.s),
    breath: 0,
    breathAge: 0,
    look: { yaw: fishing ? FISHING.yaw : Infinity, pitch: Infinity },
    tilt: fishing ? FISHING.tilt : undefined,
    furrows: furrowsAt(STRETCH),
    shadowBear: true,
  };
}
