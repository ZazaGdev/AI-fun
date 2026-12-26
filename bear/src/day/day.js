// One day of the bear. createDay({ seed, day }), then step(input) once per 1/120 s with
// input = { yaw, pitch, press, next }: radians (yaw 0 is straight downstream, pitch up is positive), press is true
// only in the step where chomp went down, anywhere with a press takes the fish nearest to the ray however far off,
// next only counts on the card. After the event "next" the caller makes the
// following day. state and events are changed in place: read them before the next step.
//
// The events of a step are the contract with the picture and the sound. "thing" below means id, kind, place,
// speed, direction, spin, length.
//   daybreak  { day }                  first step
//   phase     { phase }                a phase starts
//   throw     thing                    it leaves the pool
//   splash    thing, into              into false as it leaves the water, true as it goes back in
//   slide     thing                    it lands on the lip and slides off
//   press     { yaw, pitch, id, seconds }  a chomp starts at that ray (the chosen thing's, if there is one), id is
//                                      its id or null, seconds is how long until the jaws shut; {} wakes the bear
//   caught    thing, belly, combo      a salmon or golden salmon is in the jaws
//   swallow   { id, kind }             the held fish goes down
//   missed    { yaw, pitch }           jaws shut on nothing
//   hazard    thing                    a boot, driftwood or crab was chomped
//   struggle  { left }                 a press while pinched, left is the seconds of pinch remaining
//   recovered { from }                 free again after "dazed" or "pinched"
//   combo     { combo }                from 2 on, after caught
//   bellyFull {}                       no more throws, the afternoon ends shortly
//   timeUp    {}                       the afternoon ran out
//   card      { caught, golden, bestCombo, belly }
//   next      { day }                  the number of the day to make
import { angleBetween, distanceTo, lookAt, viewDirection } from './aim.js';
import { fly, launch, snapshot } from './air.js';
import { CHOMP, HAZARDS, KINDS, LENGTHS, PHASES, PLACE, STEPS_PER_SECOND } from './numbers.js';
import { clamp, mix } from '../place/noise.js';
import { paceOf, placeAt, planThrows } from './throws.js';

const steps = (seconds) => Math.round(seconds * STEPS_PER_SECOND);

const DEGREES = 180 / Math.PI;

const placeAfter = ({ arc }, now, ahead) => placeAt(arc, (now - arc.from) / STEPS_PER_SECOND + ahead / STEPS_PER_SECOND);

// The ledge hides what is under the line from the eye over its lip, but not what lies on the ledge itself.
export function inSight(place) {
  const [, y, z] = place;
  const lowest = z > PLACE.lipEdge ? PLACE.lipHeight : (PLACE.lipHeight * z) / PLACE.lipEdge;
  return z < 0 && y >= lowest && distanceTo(place) < CHOMP.sight;
}

// The thing in sight that the ray is on, or null. With `anywhere` the fish nearest to the ray, however far off.
export function chosenOf(things, now, yaw, pitch, anywhere = false) {
  const view = viewDirection(yaw, pitch);
  const around = steps(CHOMP.around);
  let best = null;
  let nearest = Infinity;
  for (const thing of things) {
    if (thing.kept || !inSight(thing.place) || (anywhere && HAZARDS.kinds.includes(thing.kind))) continue;
    for (const ahead of [-around, 0, around]) {
      const place = placeAfter(thing, now, ahead);
      const angle = angleBetween(view, place);
      const most = anywhere ? Infinity : CHOMP.on + Math.atan(CHOMP.body / distanceTo(place)) * DEGREES;
      if (angle > most || angle >= nearest) continue;
      best = thing;
      nearest = angle;
    }
  }
  return best;
}

const lungeTo = (place) => mix(CHOMP.quick, CHOMP.slow, clamp((distanceTo(place) - CHOMP.near) / (CHOMP.sight - CHOMP.near), 0, 1));

export function createDay({ seed = 1, day = 1, hazards = true } = {}) {
  const throws = planThrows(seed, day, hazards);
  const { gravity } = paceOf(day);
  const events = [];
  const state = {
    day,
    phase: PHASES[0],
    time: 0,
    phaseTime: 0,
    share: 0,
    belly: 0,
    caught: 0,
    golden: 0,
    combo: 0,
    bestCombo: 0,
    doing: 'free',
    doingTime: 0,
    held: null,
    things: [],
    done: false,
  };
  let now = 0;
  let phaseFrom = 0;
  let doingFrom = 0;
  let doingUntil = 0;
  let thrownSoFar = 0;
  let fullAt = 0;
  let queued = null;
  let bitten = null;
  let struggles = 0;

  function become(doing, seconds) {
    state.doing = doing;
    doingFrom = now;
    doingUntil = now + steps(seconds);
  }

  function enter(phase) {
    state.phase = phase;
    phaseFrom = now;
    events.push({ type: 'phase', phase });
    if (phase === 'sunset') {
      if (state.held) events.push({ type: 'swallow', ...state.held });
      if (state.doing === 'dazed' || state.doing === 'pinched') events.push({ type: 'recovered', from: state.doing });
      become('free', 0);
      state.held = null;
      queued = null;
    }
    if (phase === 'card') {
      const { caught, golden, bestCombo, belly } = state;
      events.push({ type: 'card', caught, golden, bestCombo, belly });
    }
  }

  // Chosen at the click and not when the bear is free, or the fish would have moved on from under it.
  function choose({ yaw, pitch, anywhere }) {
    const thing = chosenOf(state.things, now, yaw, pitch, anywhere);
    if (thing) thing.kept = true;
    return { yaw, pitch, thing };
  }

  function chomp({ yaw, pitch, thing }) {
    queued = null;
    const seconds = thing ? lungeTo(thing.place) : CHOMP.lunge;
    // To the fish and not to the click, which may be far from it: with Space, or after a wait for the bear.
    const at = thing ? lookAt(placeAfter(thing, now, steps(seconds))) : { yaw, pitch };
    bitten = { ...at, thing };
    events.push({ type: 'press', ...at, id: thing?.id ?? null, seconds: steps(seconds) / STEPS_PER_SECOND });
    become('lunging', seconds);
  }

  function pressed(aim) {
    if (state.doing === 'free') return chomp(choose(aim));
    if (state.doing === 'pinched' && struggles < CHOMP.struggles) {
      struggles++;
      doingUntil -= steps(CHOMP.struggle);
      events.push({ type: 'struggle', left: Math.max(0, doingUntil - now) / STEPS_PER_SECOND });
      return;
    }
    const freeAt = state.doing === 'holding' ? doingFrom + steps(CHOMP.afterHit) : doingUntil;
    // A fish already waiting for the mouth is not given up for a later click.
    if (state.doing !== 'lunging' && freeAt - now <= steps(CHOMP.early) && !queued?.thing) queued = choose(aim);
  }

  function bite() {
    const { yaw, pitch, thing } = bitten;
    if (!thing) {
      state.combo = 0;
      events.push({ type: 'missed', yaw, pitch });
      become('recovering', CHOMP.afterMiss);
      return;
    }
    state.things.splice(state.things.indexOf(thing), 1);
    const rule = KINDS[thing.kind];
    if (HAZARDS.kinds.includes(thing.kind)) {
      state.combo = 0;
      struggles = 0;
      events.push({ type: 'hazard', ...snapshot(thing) });
      become(thing.kind === 'crab' ? 'pinched' : 'dazed', rule.daze);
      return;
    }
    state.caught++;
    if (thing.kind === 'golden') state.golden++;
    state.combo++;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    // Rounded, so that adding up shares ends at exactly 1.
    state.belly = Math.min(1, Math.round((state.belly + rule.belly) * 1000) / 1000);
    state.held = { id: thing.id, kind: thing.kind };
    events.push({ type: 'caught', ...snapshot(thing), belly: state.belly, combo: state.combo });
    if (state.combo >= 2) events.push({ type: 'combo', combo: state.combo });
    become('holding', CHOMP.hold);
    if (state.belly >= 1 && !fullAt) {
      fullAt = now + steps(CHOMP.full);
      events.push({ type: 'bellyFull' });
    }
  }

  function carryOn() {
    if (state.doing === 'free' || state.doing === 'lunging' || now < doingUntil) return;
    if (state.doing === 'holding') {
      events.push({ type: 'swallow', ...state.held });
      state.held = null;
      doingUntil = doingFrom + steps(CHOMP.afterHit);
      state.doing = 'recovering';
      return;
    }
    if (state.doing === 'dazed' || state.doing === 'pinched') events.push({ type: 'recovered', from: state.doing });
    become('free', 0);
    if (queued) chomp(queued);
  }

  function fishing(input) {
    const since = now - phaseFrom;
    while (!fullAt && thrownSoFar < throws.length && since >= steps(throws[thrownSoFar].at)) {
      state.things.push(launch(throws[thrownSoFar++], now, events));
    }
    if (input.press && !fullAt) pressed({ yaw: input.yaw ?? 0, pitch: input.pitch ?? 0, anywhere: input.anywhere });
    carryOn();
    if (state.doing === 'lunging' && now >= doingUntil) bite();
    if (fullAt) {
      if (now >= fullAt) enter('sunset');
    // Never in the middle of a bite, or the fish would jump out of the mouth, nor before a chosen fish is in it.
    } else if (since >= steps(LENGTHS.fishing) && state.doing !== 'lunging' && state.doing !== 'holding' && !queued?.thing) {
      events.push({ type: 'timeUp' });
      enter('sunset');
    }
  }

  function step(input = {}) {
    events.length = 0;
    if (now === 0) events.push({ type: 'daybreak', day }, { type: 'phase', phase: state.phase });
    now++;
    for (let i = state.things.length - 1; i >= 0; i--) {
      if (!fly(state.things[i], now, gravity, events)) state.things.splice(i, 1);
    }
    const { phase } = state;
    const over = now - phaseFrom >= steps(LENGTHS[phase]);
    if (phase === 'fishing') fishing(input);
    else if (phase === 'bed') {
      if (input.press) events.push({ type: 'press' });
      if (input.press || over) enter('stretch');
    } else if (phase === 'card') {
      if (input.next && !state.done) {
        state.done = true;
        events.push({ type: 'next', day: day + 1 });
      }
    } else if (over) enter(PHASES[PHASES.indexOf(phase) + 1]);
    state.time = now / STEPS_PER_SECOND;
    state.phaseTime = (now - phaseFrom) / STEPS_PER_SECOND;
    state.share = LENGTHS[state.phase] ? Math.min(1, state.phaseTime / LENGTHS[state.phase]) : 0;
    state.doingTime = (now - doingFrom) / STEPS_PER_SECOND;
    return events;
  }

  return { step, state, events };
}
