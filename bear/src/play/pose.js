import { armed } from '../body/arm.js';
import { HOME, headAt, pawAt } from '../body/gait.js';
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

// Wrists as heights above the ground, so that the moss may change under them.
const BED_PAWS = [
  { wrist: [-0.82, 0.09, -0.08],yaw: -0.3, pitch: -0.04, roll: 0, spread: 0.9, curl: 0.05, load: 0.3 },
  { wrist: [0.21, 0.095, -0.4], yaw: 0.72, pitch: 0.03, roll: 0.2, spread: 1.5, curl: -0.15, load: 0.25 },
];

const REACH = [-1, 1].map((side) => ({ wrist: [side * 0.2, 0.125, -0.73], yaw: -side * 0.1, pitch: 0.12, roll: 0, spread: 2.4, curl: -0.1, load: 0.35 }));
const DRAWN = -0.4;

const lifted = (p) => [p[0], p[1] + groundHeight(p[0], p[2]), p[2]];

function lying(paw, rise) {
  return { ...paw, wrist: lifted(paw.wrist), lift: 0, planted: true, since: 1, rise };
}

function walkPaw(i, time, way) {
  return { ...pawAt(i, time, way), roll: 0 };
}

const blend = (a, b, t) => {
  const out = { ...b };
  for (const key of ['pitch', 'yaw', 'roll', 'spread', 'curl', 'load']) out[key] = mix(a[key], b[key], t);
  out.wrist = a.wrist.map((v, i) => mix(v, b.wrist[i], t));
  return out;
};

const withArms = (head, paws) => paws.map((paw, i) => armed(i, head, paw));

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
    return made;
  });
}

// The stretch's keys; what is left of the phase after them is the getting up.
export const STRETCH = 3;
const RISE = LENGTHS.stretch - STRETCH;
const CROUCH = { up: 0.58, pitch: -24 * DEG };
const REACHED = 1.05;
export const DRAG = 1.6;
const DRAGGED = 2.45;

function stretchHead(t, time) {
  const from = bedHead(time);
  const to = headAt(0);
  const rest = { ...from, y: from.y - groundHeight(from.x, from.z) };
  const end = { ...to, y: CROUCH.up, pitch: CROUCH.pitch };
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
    const far = lying(REACH[i], 0);
    if (t <= REACHED) {
      const u = smooth(0.05, REACHED, t);
      const made = blend(from, far, u);
      // Carried over in an arc, because a paw does not slide to where it reaches.
      made.wrist[1] += Math.sin(Math.PI * u) * (i ? 0.08 : 0.1);
      return made;
    }
    // Dragged before it is set down, because the furrows must be seen being cut.
    return blend(far, draggedPaw(i), smooth(DRAG, DRAGGED, t));
  });
}

function draggedPaw(i) {
  const far = lying(REACH[i], 0);
  const near = { ...far, wrist: [far.wrist[0], 0, DRAWN], pitch: -0.02, curl: 0, spread: 2 };
  near.wrist[1] = groundHeight(near.wrist[0], near.wrist[2]) + 0.102;
  return near;
}

// Lifted over on the way, and planted at both ends.
function stepped(from, to, u, high) {
  if (u <= 0) return from;
  if (u >= 1) return to;
  const made = blend(from, to, u);
  made.wrist[1] += Math.sin(Math.PI * u) * high;
  return { ...made, planted: true, since: 1 };
}

// Drawn in one after the other; the left one reaches out again as the bear settles, to where the walk has it.
function risePaws(u) {
  const under = { ...draggedPaw(0), spread: 1 };
  under.wrist = [-0.22, groundHeight(-0.22, -0.5) + 0.095, -0.5];
  const first = stepped(draggedPaw(0), under, smooth(0.02, 0.36, u), 0.11);
  return [
    stepped(first, walkPaw(0, 0), smooth(1.08, RISE, u), 0.13),
    stepped(draggedPaw(1), walkPaw(1, 0), smooth(0.26, 0.6, u), 0.11),
  ];
}

// Gathered, a dip as the weight comes on, one heave with the forequarters first, and a settling.
function riseHead(u, time) {
  const from = stretchHead(STRETCH, time);
  const to = headAt(0);
  const low = from.y - groundHeight(from.x, from.z);
  const high = to.y - groundHeight(to.x, to.z);
  const of = (start, end, ...middle) => keyed([[0, start], ...middle, [RISE, end]], u);
  const across = smooth(0, RISE, u);
  const x = mix(from.x, to.x, across) + of(0, 0, [0.55, 0], [0.95, 0.045], [1.35, -0.012]);
  const z = mix(from.z, to.z, across) + of(0, 0, [0.55, 0.05]);
  return {
    s: 0,
    x,
    y: of(low, high, [0.3, low], [0.55, low - 0.028], [1.32, high + 0.035]) + groundHeight(x, z),
    z,
    yaw: mix(from.yaw, to.yaw, across),
    pitch: of(from.pitch, to.pitch, [0.45, -0.52], [1.1, -0.24]),
    roll: of(from.roll, to.roll, [0.55, -0.025], [0.95, 0.075], [1.32, -0.03]),
  };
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
  if (phase === 'sunset') return keyed([[0, 0], [1, 0], [1.8, 0.42], [2.4, 0.28], [3.4, 1], [LENGTHS.sunset, 1]], t);
  if (phase === 'home') return keyed([[0, 1], [0.1, 1], [0.7, 0], [9.1, 0], [9.9, 1], [LENGTHS.home, 1]], t);
  // Shut early, so that the next morning is not seen to join on.
  if (phase === 'asleep') return keyed([[0, 1], [0.1, 1], [0.6, 0], [4.8, 0], [5.4, 0.72], [6.1, 0.12], [6.6, 0.2], [7.4, 0.93], [7.9, 0.5], [8.3, 1], [LENGTHS.asleep, 1]], t);
  return 0;
}

function focusAt(phase, t) {
  if (phase === 'waking') return { distance: mix(0.45, 5.6, smooth(3.1, 4.7, t)), strength: 1 };
  if (phase === 'bed') return { distance: 5.6, strength: 1 };
  if (phase === 'stretch') return { distance: mix(5.6, 1.1, smooth(0, 0.8, t)), strength: 1 - smooth(0.4, 1.4, t) };
  if (phase === 'asleep') return { distance: keyed([[0, 1.2], [1.2, 1.2], [2, 5.6], [2.5, 5.6], [3, 0.55], [4.7, 0.55], [7.1, 0.2], [LENGTHS.asleep, 0.2]], t), strength: 1 };
  return { distance: 5, strength: 0 };
}

const BEFORE_WALK = ['waking', 'bed', 'stretch'];

// The camera opens up as the light goes, as eyes do.
const DUSK_GAIN = 1.15;
const DUSK_GAIN_INSIDE = 1.65;
const dusky = (evening, s) => mix(1, DUSK_GAIN, evening) * mix(1, mix(DUSK_GAIN_INSIDE, 1, smooth(2.8, 6, s)), evening);

const NIGHT_GAIN = 1.2;
const HOMEWARD_GAIN = 1.25;
const SUNSET_PITCH = 4 * DEG;
export const PATS = [{ from: 2.7, to: 3.5, high: 0.11 }, { from: 3.6, to: 4.4, high: 0.085 }];
// Where the paws stand as the bear comes to its bed, before it lets itself down.
const STOOD = [{ x: -0.27, z: -0.72, from: 0.05 }, { x: 0.27, z: -0.66, from: 0.25 }];

function fishingHead(walkTime, settled, time) {
  const head = headAt(walkTime);
  const air = breath(time) * settled;
  return { ...head, y: head.y + 0.006 * air, pitch: mix(head.pitch, FISHING.pitch, settled) + 0.004 * air, roll: head.roll + 0.003 * breath(time * 0.63) * settled };
}

function downPaws(t, time) {
  return bedPaws(time).map((bed, i) => {
    const { x, z, from } = STOOD[i];
    const stood = { ...bed, wrist: [x, groundHeight(x, z) + 0.13, z], yaw: 0, pitch: 0.1, roll: 0, spread: 1, load: 0.6 };
    return stepped(stood, bed, smooth(from, from + 0.55, t), 0.07);
  });
}

// Let down from standing: the front first, rolled to the side, with a small bounce as the weight lands.
function downHead(t, time) {
  const bed = bedHead(time);
  const of = (start, ...middle) => keyed([[0, start], ...middle, [2.2, 0]], t);
  return {
    ...bed,
    y: bed.y + of(0.49, [0.45, 0.49], [1.7, -0.028], [1.95, 0.018]),
    pitch: bed.pitch + of(-0.1, [0.45, -0.1], [1.15, -0.26]),
    roll: bed.roll * smooth(0.7, 1.85, t),
  };
}

function patPaws(t, time) {
  const paws = downPaws(t, time);
  const pat = PATS.find(({ from, to }) => t > from && t < to);
  if (!pat) return paws;
  const up = Math.sin((Math.PI * (t - pat.from)) / (pat.to - pat.from));
  const near = paws[1];
  near.wrist[1] += pat.high * up;
  near.pitch -= 4 * pat.high * up;
  near.spread -= 0.6 * up;
  near.planted = up < 0.05;
  return paws;
}

function homePose(t) {
  const head = headAt(t, HOME);
  const evening = mix(0.8, 1, smooth(0, LENGTHS.home, t));
  return {
    head,
    paws: withArms(head, [walkPaw(0, t, HOME), walkPaw(1, t, HOME)]),
    walkTime: t, way: HOME, homeward: true,
    lids: lidsAt('home', t), focus: focusAt('home', t), hint: false,
    // With the light behind it the fur would be as dark as the ground of the cave, and the paws be lost on it.
    fill: mix(0.42, 0.22, smooth(2.5, 7, head.s)),
    exposure: exposureAt(head.s) * dusky(evening, head.s) * HOMEWARD_GAIN,
    breath: 0, breathAge: 0, evening, night: 0,
    look: { yaw: Infinity, pitch: Infinity },
    furrows: furrowsAt(STRETCH),
    shadowBear: true,
  };
}

function asleepPose(t, time) {
  const night = mix(0.3, 1, smooth(0, 7.5, t));
  const sinking = smooth(5.5, 8.3, t);
  const bed = downHead(t, time);
  const head = { ...bed, y: bed.y - 0.025 * sinking, pitch: bed.pitch - 0.05 * sinking };
  return {
    head,
    paws: withArms(head, patPaws(t, time)),
    walkTime: null, homeward: false,
    lids: lidsAt('asleep', t), focus: focusAt('asleep', t), hint: false,
    exposure: exposureAt(0) * dusky(1, 0) * mix(1, NIGHT_GAIN, night),
    breath: 0, breathAge: 0, evening: 1, night,
    look: { yaw: LOOK.yaw * IN_BED, pitch: LOOK.down * IN_BED },
    furrows: furrowsAt(STRETCH),
    shadowBear: false,
  };
}

export function poseAt({ phase, phaseTime, time }) {
  const lids = lidsAt(phase, phaseTime);
  const focus = focusAt(phase, phaseTime);
  const hint = phase === 'bed' && phaseTime > 1.5;
  if (phase === 'home') return homePose(phaseTime);
  if (phase === 'asleep') return asleepPose(phaseTime, time);
  if (phase === 'card') return asleepPose(LENGTHS.asleep, time);
  if (BEFORE_WALK.includes(phase)) {
    const stretching = phase === 'stretch';
    const rising = stretching && phaseTime > STRETCH;
    const head = rising ? riseHead(phaseTime - STRETCH, time) : stretching ? stretchHead(phaseTime, time) : bedHead(time);
    const paws = rising ? risePaws(phaseTime - STRETCH) : stretching ? stretchPaws(phaseTime, time) : bedPaws(time);
    const free = stretching ? mix(IN_BED, 1, smooth(1.6, STRETCH, phaseTime)) : phase === 'bed' ? IN_BED : IN_BED * smooth(4.4, LENGTHS.waking, phaseTime);
    return {
      head, paws: withArms(head, paws), walkTime: null, lids, focus, hint,
      exposure: exposureAt(0),
      breath: stretching ? smooth(0.7, 0.95, phaseTime) * (1 - smooth(1.3, 2, phaseTime)) : 0,
      breathAge: stretching ? clamp((phaseTime - 0.7) / 1.3, 0, 1) : 0,
      look: { yaw: LOOK.yaw * free, pitch: LOOK.down * free },
      furrows: furrowsAt(stretching ? phaseTime : 0),
      shadowBear: head.y > 0.52,
      evening: 0, night: 0, homeward: false,
    };
  }
  // A fixed time, because the bear has long come to its stand by these phases.
  const walkTime = phase === 'walk' ? walkClock(phaseTime) : walkClock(LENGTHS.walk) + (phase === 'fishing' ? phaseTime : 100);
  const fishing = phase === 'fishing';
  const sunset = phase === 'sunset';
  let head = headAt(walkTime);
  if (fishing) head = fishingHead(walkTime, smooth(0, 1.6, phaseTime), time);
  if (sunset) {
    const still = fishingHead(walkTime, 1, time);
    const up = smooth(0.2, 2.4, phaseTime);
    head = { ...still, y: still.y + 0.05 * up, pitch: mix(still.pitch, SUNSET_PITCH, up) };
  }
  const evening = sunset ? 0.8 * smooth(0, 3, phaseTime) : 0;
  return {
    head,
    paws: withArms(head, [walkPaw(0, walkTime), walkPaw(1, walkTime)]),
    walkTime, lids, focus, hint,
    exposure: exposureAt(head.s) * dusky(evening, head.s),
    breath: 0,
    breathAge: 0,
    look: { yaw: fishing || sunset ? FISHING.yaw : Infinity, pitch: Infinity },
    tilt: fishing || sunset ? FISHING.tilt : undefined,
    furrows: furrowsAt(STRETCH),
    shadowBear: true,
    evening, night: 0, homeward: false,
  };
}
