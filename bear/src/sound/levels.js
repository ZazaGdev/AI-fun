// What is heard, without Web Audio: the loudness of every loop from the pose, and the single sounds of each step from
// the day's events and times.
import { HOME, LAND_AHEAD, OUT, recentLandings, walked } from '../body/gait.js';
import { viewDirection } from '../day/aim.js';
import { clamp, hash2, mix, smooth } from '../place/noise.js';
import { LENGTH } from '../place/path.js';
import { TIMES, strikeOf } from '../play/catch.js';
import { DRAG, PATS, STRETCH } from '../play/pose.js';

export const insideOf = (s) => 1 - smooth(4.5, 6.5, s);

const OPEN = 14000;
// What a cave lets through from outside.
const IN_CAVE = { loud: 0.65, cutoff: 1500 };
// Loudness of each loop at its most: the files all have the same level.
export const MOST = { falls: 0.4, river: 0.19, birds: 0.34, wind: 0.09, crickets: 0.28, breath: 0.085 };
export const BEDS = Object.keys(MOST);

const dayShare = (phase, t) => {
  if (phase === 'fishing') return 0.75;
  if (phase === 'sunset') return 0.75 * (1 - smooth(0, 3, t));
  return ['waking', 'bed', 'stretch', 'walk'].includes(phase) ? 1 : 0;
};

const nightShare = (phase, t) => {
  if (phase === 'sunset') return 0.2 * smooth(1.5, 3.5, t);
  if (phase === 'home') return mix(0.2, 0.75, smooth(0, 10, t));
  if (phase === 'asleep') return mix(0.75, 1, smooth(0, 5, t));
  return phase === 'card' ? 1 : 0;
};

export function bedsOf({ phase, phaseTime }, { head }, excited = 0) {
  const far = Math.max(0, LENGTH - head.s);
  const near = 1 / (1 + (far / 6) ** 1.5);
  const close = 1 / (1 + (far / 4) ** 1.8);
  const inside = insideOf(head.s);
  const out = {};
  const outside = (name, share, cutoff = OPEN, through = IN_CAVE.cutoff) => {
    out[name] = { gain: MOST[name] * share * mix(1, IN_CAVE.loud, inside), cutoff: Math.min(cutoff, mix(OPEN, through, inside)), pace: 1 };
  };
  outside('falls', near, 450 * (OPEN / 450) ** (near ** 0.7));
  outside('river', 0.06 + 0.94 * close, 900 * (OPEN / 900) ** close);
  outside('birds', dayShare(phase, phaseTime));
  outside('wind', 1);
  // Dulled as the rest is, nothing of their high song would be left in the cave.
  outside('crickets', nightShare(phase, phaseTime), OPEN, 6000);
  out.breath = { gain: MOST.breath * (1 + 0.6 * excited), cutoff: OPEN, pace: 1 + 0.45 * excited };
  return out;
}

const numbered = (name, count) => Array.from({ length: count }, (_, i) => `${name}-${i + 1}`);

export const GROUPS = {
  step: numbered('step', 5), wet: numbered('wet', 4), snore: numbered('snore', 3), leap: numbered('leap', 3),
  plop: numbered('plop', 3), beat: numbered('beat', 3), bite: numbered('bite', 3), snap: numbered('snap', 2),
  chew: numbered('chew', 3), pat: numbered('pat', 2), claws: ['claws'], yawn: ['yawn'], growl: ['growl'],
  grumble: ['grumble'], huff: ['huff'], gulp: ['gulp'], shake: ['shake'],
};
export const SINGLES = Object.values(GROUPS).flat();

const STONES = 15;
const WATER = 17.8;
const UNDERFOOT = {
  earth: { kind: 'step', gain: 0.6, pace: 1, cutoff: 1500 },
  stone: { kind: 'step', gain: 0.6, pace: 1.18, cutoff: 4500 },
  water: { kind: 'wet', gain: 0.55, pace: 1, cutoff: OPEN },
};

export const surfaceAt = (s) => (s >= WATER ? 'water' : s >= STONES ? 'stone' : 'earth');

// A place of the day's events: metres from the eyes at the ledge, -z downstream.
export function placed(place, lookYaw = 0) {
  const [x, y, z] = place;
  const far = Math.hypot(x, y, z);
  const bearing = Math.atan2(x, -z) + lookYaw;
  return { pan: clamp(0.85 * Math.sin(bearing), -0.85, 0.85), loud: 1 / (1 + (far / 3.5) ** 1.4), cutoff: OPEN / (1 + far / 4) };
}

// Longer than this between two looks, and what lies between is not made up for.
const MISSED = 0.1;

export function createCues(seed = 7) {
  let before = null;
  let due = [];
  let number = 0;
  let bitten = -100;
  const last = new Map();
  const stepped = new Map();

  function pick(kind) {
    const of = GROUPS[kind];
    let i = Math.floor(hash2(number, 1, seed) * of.length);
    if (of[i] === last.get(kind)) i = (i + 1) % of.length;
    last.set(kind, of[i]);
    return of[i];
  }

  function cue(kind, { gain = 1, pace = 1, pan = 0, cutoff = OPEN, own = true } = {}) {
    number++;
    return { name: pick(kind), gain: gain * mix(0.85, 1, hash2(number, 3, seed)), pace: pace * mix(0.93, 1.07, hash2(number, 2, seed)), pan, cutoff, own };
  }

  function landings(state, pose, out) {
    const { walkTime, way = OUT } = pose;
    if (walkTime === null || walkTime === undefined) return;
    for (const { paw, ago } of recentLandings(walkTime, MISSED, way)) {
      const at = walkTime - ago;
      const key = `${way === HOME ? 'home' : 'out'} ${at.toFixed(2)}`;
      if (stepped.get(paw) === key) continue;
      stepped.set(paw, key);
      const under = UNDERFOOT[surfaceAt(walked(at, way) + way.sign * LAND_AHEAD)];
      out.push(cue(under.kind, { ...under, pan: paw ? 0.25 : -0.25 }));
    }
  }

  function moments(state, gone, out) {
    const { phase, phaseTime } = state;
    const at = (t) => gone < t && phaseTime >= t;
    if (phase === 'stretch') {
      // Late enough that the sound, begun by the same press, is ready for it.
      if (at(0.25)) out.push(cue('growl', { gain: 0.4 }));
      if (at(0.75)) out.push(cue('yawn', { gain: 0.7 }));
      if (at(DRAG)) out.push(cue('claws', { gain: 0.6 }));
      if (at(STRETCH + 0.36)) out.push(cue('step', { gain: 0.4, cutoff: 1200, pan: -0.25 }));
      if (at(STRETCH + 0.6)) out.push(cue('step', { gain: 0.4, cutoff: 1200, pan: 0.25 }));
    } else if (phase === 'asleep') {
      if (at(0.6)) out.push(cue('step', { gain: 0.35, cutoff: 1100, pan: -0.25 }));
      if (at(0.8)) out.push(cue('step', { gain: 0.35, cutoff: 1100, pan: 0.25 }));
      if (at(1.75)) out.push(cue('pat', { gain: 0.8, pace: 0.6, cutoff: 900 }));
      for (const pat of PATS) if (at(pat.to - 0.05)) out.push(cue('pat', { gain: 0.6, pan: 0.2 }));
      if (at(6.9)) out.push(cue('snore', { gain: 0.2 }));
      if (at(8.7)) out.push(cue('snore', { gain: 0.3 }));
    } else if (phase === 'waking' && state.day > 1 && at(0.9)) out.push(cue('snore', { gain: 0.16 }));
  }

  function answer(state, event, look, out) {
    const later = (after, kind, how) => due.push({ at: state.time + after, kind, how });
    if (event.type === 'press' && event.yaw === undefined) out.push(cue('huff', { gain: 0.45 }));
    else if (event.type === 'splash' || event.type === 'slide') {
      const { pan, loud, cutoff } = placed(event.place, look.yaw);
      const [kind, gain] = event.type === 'slide' ? ['beat', 0.9] : event.into ? ['plop', 1] : ['leap', 0.7];
      out.push(cue(kind, { gain: gain * loud * 1.3, pan, cutoff, own: false }));
    } else if (event.type === 'caught') {
      bitten = state.time;
      out.push(cue('bite', { gain: 1 }));
      later(0.12, 'beat', { gain: 0.6, pan: 0.25 });
      later(TIMES.shake + 0.08, 'shake', { gain: 0.5 });
      later(0.3, 'beat', { gain: 0.45, pan: -0.25 });
      later(TIMES.home, 'wet', { gain: 0.3, pan: 0.2 });
    } else if (event.type === 'swallow') {
      out.push(cue('chew', { gain: 0.6 }));
      later(0.3, 'chew', { gain: 0.5 });
      later(0.62, 'gulp', { gain: 0.45 });
    } else if (event.type === 'missed') {
      bitten = state.time;
      out.push(cue('snap', { gain: 0.8 }));
      if (strikeOf(event)) {
        const { pan } = placed(viewDirection(event.yaw, event.pitch), look.yaw);
        later(0.03, 'plop', { gain: 0.7, pan, own: false });
      }
    } else if (event.type === 'hazard') out.push(cue('snap', { gain: 0.8 }));
    // After the last fish is down.
    else if (event.type === 'bellyFull') later(1.45, 'grumble', { gain: 0.45 });
  }

  return {
    excited: (time) => (time < bitten ? 0 : Math.max(0, 1 - (time - bitten) / 4)),
    // Once for each step of the day, and nothing comes of a step that is looked at again.
    take(state, events, pose, look = { yaw: 0 }) {
      const out = [];
      const { phase, phaseTime, time, day } = state;
      if (before && (day !== before.day || time < before.time)) {
        due = [];
        bitten = -100;
        stepped.clear();
      }
      if (before && before.day === day && before.time === time) return out;
      const followed = before && before.day === day && time - before.time <= MISSED;
      // What was waiting while nobody listened would otherwise all sound at once.
      if (!followed) due = [];
      const gone = !followed ? phaseTime : before.phase === phase ? before.phaseTime : -1;
      moments(state, gone, out);
      landings(state, pose, out);
      for (const event of events) answer(state, event, look, out);
      due = due.filter((one) => {
        if (time < one.at) return true;
        out.push(cue(one.kind, one.how));
        return false;
      });
      before = { phase, phaseTime, time, day };
      return out;
    },
  };
}
