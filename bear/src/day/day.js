// One day of the bear. createDay({ seed, day }), then step(input) once per 1/120 s with
// input = { yaw, pitch, press, next }: radians (yaw 0 is straight downstream, pitch up is positive), press is true
// only in the step where chomp went down, next only counts on the card. After the event "next" the caller makes the
// following day. state and events are changed in place: read them before the next step.
//
// The events of a step are the contract with the picture and the sound. "thing" below means id, kind, place,
// speed, direction, spin, length.
//   daybreak  { day }                  first step
//   phase     { phase }                a phase starts
//   throw     thing                    it leaves the pool
//   splash    thing, into              into false as it leaves the water, true as it goes back in
//   slide     thing                    it lands on the lip and slides off
//   press     {}                       a chomp starts, or the bear is woken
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
import { angleBetween, distanceTo, viewDirection } from './aim.js';
import { fly, launch, snapshot } from './air.js';
import { CHOMP, HAZARDS, KINDS, LENGTHS, PHASES, STEPS_PER_SECOND } from './numbers.js';
import { mix } from '../place/noise.js';
import { paceOf, planThrows } from './throws.js';

const steps = (seconds) => Math.round(seconds * STEPS_PER_SECOND);

const coneOf = (day) => mix(CHOMP.cone, CHOMP.coneLeast, (Math.min(day, CHOMP.coneLeastDay) - 1) / (CHOMP.coneLeastDay - 1));

export function createDay({ seed = 1, day = 1, hazards = true } = {}) {
  const throws = planThrows(seed, day, hazards);
  const { gravity } = paceOf(day);
  const cone = coneOf(day);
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
  let queued = false;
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
      queued = false;
    }
    if (phase === 'card') {
      const { caught, golden, bestCombo, belly } = state;
      events.push({ type: 'card', caught, golden, bestCombo, belly });
    }
  }

  function chomp() {
    queued = false;
    events.push({ type: 'press' });
    become('lunging', CHOMP.lunge);
  }

  function pressed() {
    if (state.doing === 'free') return chomp();
    if (state.doing === 'pinched' && struggles < CHOMP.struggles) {
      struggles++;
      doingUntil -= steps(CHOMP.struggle);
      events.push({ type: 'struggle', left: Math.max(0, doingUntil - now) / STEPS_PER_SECOND });
      return;
    }
    const freeAt = state.doing === 'holding' ? doingFrom + steps(CHOMP.afterHit) : doingUntil;
    if (state.doing !== 'lunging' && freeAt - now <= steps(CHOMP.early)) queued = true;
  }

  function inSight(yaw, pitch) {
    const view = viewDirection(yaw, pitch);
    let best = null;
    let nearest = cone;
    for (const thing of state.things) {
      if (distanceTo(thing.place) > CHOMP.reach) continue;
      const angle = angleBetween(view, thing.place);
      if (angle <= nearest) {
        best = thing;
        nearest = angle;
      }
    }
    return best;
  }

  function bite(yaw, pitch) {
    const thing = inSight(yaw, pitch);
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
    if (queued) chomp();
  }

  function fishing(input) {
    const since = now - phaseFrom;
    while (!fullAt && thrownSoFar < throws.length && since >= steps(throws[thrownSoFar].at)) {
      state.things.push(launch(throws[thrownSoFar++], now, events));
    }
    if (input.press && !fullAt) pressed();
    carryOn();
    if (state.doing === 'lunging' && now >= doingUntil) bite(input.yaw ?? 0, input.pitch ?? 0);
    if (fullAt) {
      if (now >= fullAt) enter('sunset');
    } else if (since >= steps(LENGTHS.fishing)) {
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
