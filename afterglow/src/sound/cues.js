import { CLOCK } from '../picture/library/clock.js';
import { shakesPages } from '../picture/pages.js';
import { PLAYER } from '../sim/feel.js';

const CLOSE = 1.3;
// Thinned, or the landings of a hundred pieces are one noise.
export const CLATTER = { apart: 0.045, most: 10 };

export const SILENT = {
  in: 'a bot coming in is seen; the doors have their own sound',
  aim: 'the raised arm is the warning',
  won: 'the replay begins and says it',
};
export const HELD = { turn: 'the train or the stacks roll while they move' };

const clamp = (x) => Math.min(1, Math.max(0, x));
const stacks = (shown) => shown.fight.level.turn.kind === 'stacks';
export const ambientOf = (level) => (level.turn.kind === 'stacks' ? 'air' : 'morning');

// The point of the stacks nearest to the player, or their width would be heard from one side only.
function ofStacks({ fight, x }) {
  const from = Math.min(...fight.turning.map((box) => box.min[0]));
  const to = Math.max(...fight.turning.map((box) => box.max[0]));
  return [Math.max(from, Math.min(to, x)), 1, fight.turning[0].max[2]];
}

// The replay, and the world running on after a win, move at full speed whatever the rate of the fight's own step says.
export const paceOf = (mode, fight) => (mode === 'replay' || mode === 'after' || fight.over === 'won' ? 1 : fight.rate);

function placed(shown, point) {
  const dx = point[0] - shown.x;
  const dz = point[2] - shown.z;
  const far = Math.hypot(dx, dz);
  const right = far > 0.2 ? (dx * Math.cos(shown.yaw) - dz * Math.sin(shown.yaw)) / far : 0;
  return { far, gain: 1 / (1 + far * 0.13), pan: right * 0.8 };
}

function sound(name, shown, point, more = {}) {
  const { gain, pan } = placed(shown, point);
  return { name, gain, pan, ...more };
}

export const BY_EVENT = {
  shot(event, shown) {
    if (event.by === 'player') return { name: 'shot' };
    // The opening bullet has been hanging there since before the fight.
    if (event.step === 0) return null;
    return sound('theirShot', shown, event.from, { cut: 9000 / (1 + placed(shown, event.from).far * 0.35) });
  },
  // A bot or the player that is met has its own sound, from the fall or the death.
  end: (event, shown) => (event.on === 'wall' ? sound(event.kind === 'glass' ? 'glass' : 'wall', shown, event.at) : null),
  fall(event, shown) {
    const bot = shown.fight.bots[event.bot];
    // A little apart and unlike, or four at once would add up to one loud crack.
    return sound('shatter', shown, [bot.x, 1, bot.z], { tune: 0.9 + ((event.bot * 3) % 8) * 0.035, after: (event.bot % 4) * 0.011 });
  },
  // The gun a fallen bot lets go of would be one noise with the shatter.
  drop(event, shown) {
    if (event.bot !== null || event.kind === 'air' || event.kind === 'bot') return null;
    if (event.item === 'book') return sound('thud', shown, event.at);
    return sound(event.kind === 'glass' ? 'glass' : 'clank', shown, event.at);
  },
  throw: (event) => ({ name: event.item === 'book' ? 'flutter' : 'throw' }),
  take: (event) => ({ name: event.item === 'book' ? 'pick' : 'take' }),
  land: (event, shown) => sound(event.item === 'book' ? 'thud' : 'land', shown, event.at),
  open: (event, shown) => (stacks(shown) ? sound('rest', shown, ofStacks(shown)) : sound('doors', shown, [shown.x, 1, -4.25])),
  dead: () => ({ name: 'hit' }),
};

export function createCues() {
  let events = null;
  let read = 0;
  let ahead = new Map();
  let clatters = new Map();
  let cooling = false;
  let second = 0;

  // With the hands of the clock, which jump at each whole second of world time.
  function tick(shown, heard) {
    const now = Math.floor(shown.time);
    if (stacks(shown) && now > second) heard.push(sound('tick', shown, CLOCK.at));
    second = now;
  }

  function passing(shown, heard) {
    for (const bullet of shown.fight.bullets) {
      if (bullet.by === 'player') continue;
      const [dx, dy, dz] = bullet.dir;
      const flat = dx * dx + dz * dz || 1;
      const to = ((shown.x - bullet.at[0]) * dx + (shown.z - bullet.at[2]) * dz) / flat;
      const side = Math.abs((shown.x - bullet.at[0]) * dz - (shown.z - bullet.at[2]) * dx) / Math.sqrt(flat);
      const miss = Math.hypot(side, bullet.at[1] + dy * to - PLAYER.eye);
      if (ahead.get(bullet.id) > 0 && to <= 0 && miss < CLOSE) heard.push({ name: 'pass', gain: 1 - (miss / CLOSE) * 0.6, pan: placed(shown, bullet.at).pan });
      ahead.set(bullet.id, to);
    }
  }

  function clatter(shown, knocks, heard) {
    for (const knock of knocks) {
      const told = clatters.get(knock.fall) ?? [];
      if (told.length >= CLATTER.most || told.some((time) => Math.abs(time - knock.time) < CLATTER.apart)) continue;
      told.push(knock.time);
      clatters.set(knock.fall, told);
      heard.push(sound(knock.wood ? 'wood' : 'china', shown, knock.at, { tune: 0.82 + ((told.length * 7) % 10) * 0.04 }));
    }
  }

  function ready({ player }, heard) {
    const now = player.held?.rounds > 0 && player.cooldown > 0;
    if (cooling && !now && player.held?.rounds > 0 && !player.dead) heard.push({ name: 'ready' });
    cooling = now;
  }

    return function cues(shown, knocks = []) {
    const { fight } = shown;
    if (fight.events !== events || fight.events.length < read) {
      events = fight.events;
      read = 0;
      ahead = new Map();
      clatters = new Map();
      cooling = false;
      second = Math.floor(shown.time);
    }
    const heard = [];
    for (; read < events.length; read++) {
      const event = events[read];
      const cue = BY_EVENT[event.type]?.(event, shown);
      if (cue) heard.push(cue);
      if (event.type === 'end' && event.on === 'wall' && stacks(shown) && shakesPages(event)) heard.push(sound('rustle', shown, event.at, { after: 0.04 }));
    }
    tick(shown, heard);
    passing(shown, heard);
    clatter(shown, knocks, heard);
    ready(fight, heard);
    return heard;
  };
}

export function trainVoices(shown) {
  const { fight } = shown;
  const still = { roll: { gain: 0, pan: 0 }, brake: { gain: 0, pan: 0 } };
  // A death freezes the world, and the train would drone on for ever in it.
  if (stacks(shown) || fight.turnAt === null || !fight.turning || fight.over === 'dead') return still;
  const { glide } = fight.level.turn;
  const since = shown.time - fight.turnAt;
  if (since < 0 || since > glide + 0.3) return still;
  const from = Math.min(...fight.turning.map((box) => box.min[0]));
  const to = Math.max(...fight.turning.map((box) => box.max[0]));
  const { gain, pan } = placed(shown, [Math.max(from, Math.min(to, shown.x)), 1, -5.6]);
  const left = clamp(1 - since / glide);
  return {
    roll: { gain: gain * clamp(since / 0.4) * clamp(left * 2.2), pan },
    brake: { gain: gain * clamp((since - 0.7) / 0.9) * clamp((glide + 0.2 - since) / 0.35), pan },
  };
}

export function stacksVoice(shown) {
  const { fight } = shown;
  const still = { gain: 0, pan: 0 };
  if (!stacks(shown) || fight.turnAt === null || fight.over === 'dead') return still;
  const share = (shown.time - fight.turnAt) / fight.level.turn.glide;
  if (share <= 0 || share >= 1) return still;
  const { gain, pan } = placed(shown, ofStacks(shown));
  // As loud as they are fast: they start and stop softly.
  return { gain: gain * Math.sqrt(4 * share * (1 - share)), pan };
}
