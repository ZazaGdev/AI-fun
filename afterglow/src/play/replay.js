import { createFight } from '../sim/fight.js';
import { FIRST_TRAIN } from '../sim/levels/first-train.js';
import { keep, shownOf } from './shown.js';

export const SMOOTH = { half: 0.09, atShot: 0.08 };

// Run once ahead, because the camera is smoothed by world time and so must know the time of steps not yet shown.
function trackOf(inputs, seed, level) {
  const fight = createFight(level, seed);
  const times = [0];
  const yaws = [];
  const pitches = [];
  const shots = [];
  const sums = [[0, 0]];
  for (const input of inputs) {
    const events = fight.step(input);
    const dt = fight.time - times[times.length - 1];
    const [yaw, pitch] = sums[sums.length - 1];
    times.push(fight.time);
    yaws.push(input.yaw);
    pitches.push(input.pitch);
    sums.push([yaw + input.yaw * dt, pitch + input.pitch * dt]);
    if (events.some((event) => event.type === 'throw' || (event.type === 'shot' && event.by === 'player'))) shots.push({ time: fight.time, yaw: input.yaw, pitch: input.pitch });
  }
  return { times, yaws, pitches, sums, shots, end: fight.time };
}

function stepAt(times, time) {
  let low = 0;
  let high = times.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (times[middle] <= time) low = middle;
    else high = middle - 1;
  }
  return low;
}

function integral({ times, yaws, pitches, sums }, time) {
  const step = Math.min(stepAt(times, time), yaws.length - 1);
  const over = time - times[step];
  return [sums[step][0] + yaws[step] * over, sums[step][1] + pitches[step] * over];
}

export function directionAt(track, time) {
  const from = Math.max(0, time - SMOOTH.half);
  const to = Math.min(track.end, time + SMOOTH.half);
  let yaw = track.yaws[0] ?? 0;
  let pitch = track.pitches[0] ?? 0;
  if (to > from) {
    const a = integral(track, from);
    const b = integral(track, to);
    [yaw, pitch] = [(b[0] - a[0]) / (to - from), (b[1] - a[1]) / (to - from)];
  }
  let near = null;
  for (const shot of track.shots) if (!near || Math.abs(shot.time - time) < Math.abs(near.time - time)) near = shot;
  if (near) {
    const far = Math.min(1, Math.abs(near.time - time) / SMOOTH.atShot);
    const exact = 1 - far * far * (3 - 2 * far);
    yaw += (near.yaw - yaw) * exact;
    pitch += (near.pitch - pitch) * exact;
  }
  return { yaw, pitch };
}

export function createReplay(inputs, seed, level = FIRST_TRAIN) {
  const track = trackOf(inputs, seed, level);
  const fight = createFight(level, seed);
  let index = 0;
  let clock = 0;
  let before = keep(fight);

  return {
    fight,
    track,
    get clock() { return clock; },
    get done() { return index >= inputs.length && clock >= track.end; },
    advance(dt) {
      clock = Math.min(track.end, clock + dt);
      const seen = fight.events.length;
      while (index < inputs.length && fight.time < clock) {
        before = keep(fight);
        fight.step(inputs[index++]);
      }
      return fight.events.slice(seen);
    },
    shown() {
      const span = fight.time - before.time;
      const share = span > 0 ? Math.min(1, Math.max(0, (clock - before.time) / span)) : 1;
      return { ...shownOf(fight, before, share), ...directionAt(track, clock) };
    },
  };
}
