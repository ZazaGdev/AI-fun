import { distanceTo, lookAt } from '../src/day/aim.js';
import { createDay } from '../src/day/day.js';
import { CHOMP, HAZARDS, STEPS_PER_SECOND } from '../src/day/numbers.js';
import { hash2, randomFrom } from '../src/place/noise.js';

const RAD = Math.PI / 180;

export function madeUpPlayer(seed, { delay = 0.25, turn = 200, error = 3, fooled = 0.15 } = {}) {
  const random = randomFrom(Math.floor(hash2(seed, 91, 7) * 4294967296));
  const spread = () => (random() + random() + random() - 1.5) * 2;
  const known = new Map();
  let yaw = 0;
  let pitch = 0;
  let after = null;
  let freeSince = 0;

  return (state) => {
    if (state.phase === 'bed') return { yaw, pitch, press: state.phaseTime > 0.8 };
    if (state.phase !== 'fishing') return { yaw, pitch, press: false };
    if (state.doing !== after) {
      if (state.doing === 'free') freeSince = state.time;
      after = state.doing;
    }
    let target = null;
    for (const thing of state.things) {
      let memo = known.get(thing.id);
      if (!memo) {
        const wanted = !HAZARDS.kinds.includes(thing.kind) || random() < fooled;
        memo = { wanted, off: [spread() * error * RAD, spread() * error * RAD] };
        known.set(thing.id, memo);
      }
      if (!memo.wanted || thing.sliding || state.time - Math.max(thing.startTime, freeSince) < delay) continue;
      // The oldest is the one about to be lost, unless it is already on its way down past reach.
      const gone = thing.direction[1] < 0 && distanceTo(thing.place) > CHOMP.reach;
      if (!gone && (!target || thing.startTime < target.thing.startTime)) target = { thing, memo };
    }
    if (!target) return { yaw, pitch, press: false };
    const { thing, memo } = target;
    const soon = thing.place.map((v, i) => v + thing.direction[i] * thing.speed * CHOMP.lunge);
    const at = lookAt(soon);
    const dYaw = at.yaw + memo.off[0] - yaw;
    const dPitch = at.pitch + memo.off[1] - pitch;
    const away = Math.hypot(dYaw, dPitch);
    const share = Math.min(1, (turn * RAD) / STEPS_PER_SECOND / (away || 1));
    yaw += dYaw * share;
    pitch += dPitch * share;
    const press = state.doing === 'free' && away < 4 * RAD && distanceTo(soon) < CHOMP.reach - 0.05;
    const struggle = state.doing === 'pinched' && random() < 0.05;
    return { yaw, pitch, press: press || struggle };
  };
}

export function play(seed, day, player) {
  const game = createDay({ seed, day });
  const phases = [game.state.phase];
  const counts = {};
  while (game.state.phase !== 'card' && game.state.time < 200) {
    for (const event of game.step(player ? player(game.state) : {})) {
      counts[event.type] = (counts[event.type] ?? 0) + 1;
      if (event.type === 'phase' && event.phase !== phases.at(-1)) phases.push(event.phase);
    }
  }
  return { state: game.state, phases, counts };
}
