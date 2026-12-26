import { PLACE, STEPS_PER_SECOND } from './numbers.js';
import { placeAt } from './throws.js';

export function launch(thrown, step, events) {
  const thing = {
    id: thrown.id,
    kind: thrown.kind,
    place: [...thrown.start],
    speed: 0,
    direction: [0, 1, 0],
    spin: thrown.spin,
    length: thrown.length,
    startTime: step / STEPS_PER_SECOND,
    sliding: false,
    arc: { from: step, start: thrown.start, velocity: thrown.velocity, gravity: thrown.gravity },
  };
  move(thing, step);
  events.push({ type: 'throw', ...snapshot(thing) });
  events.push({ type: 'splash', into: false, ...snapshot(thing) });
  return thing;
}

export const snapshot = ({ id, kind, place, speed, direction, spin, length }) => ({
  id,
  kind,
  place: [...place],
  speed,
  direction: [...direction],
  spin,
  length,
});

function move(thing, step) {
  const { arc } = thing;
  const age = (step - arc.from) / STEPS_PER_SECOND;
  const place = placeAt(arc, age);
  const vx = arc.velocity[0];
  const vy = arc.velocity[1] - arc.gravity * age;
  const vz = arc.velocity[2];
  thing.speed = Math.hypot(vx, vy, vz);
  for (let i = 0; i < 3; i++) thing.place[i] = place[i];
  thing.direction[0] = vx / (thing.speed || 1);
  thing.direction[1] = vy / (thing.speed || 1);
  thing.direction[2] = vz / (thing.speed || 1);
  return vy;
}

const turn = (thing, step, velocity, gravity) => {
  thing.arc = { from: step, start: [...thing.place], velocity, gravity };
};

export function fly(thing, step, gravity, events) {
  const vy = move(thing, step);
  const { place } = thing;
  // Already as good as caught: nothing may take it from the mouth that is on its way.
  if (thing.kept) return true;
  if (thing.sliding) {
    if (place[2] >= PLACE.lipEdge) return true;
    thing.sliding = false;
    turn(thing, step, [thing.arc.velocity[0], 0, -PLACE.slideSpeed], gravity);
    return true;
  }
  if (vy >= 0) return true;
  if (place[2] > PLACE.lipEdge && place[1] <= PLACE.lipHeight) {
    // A step falls less than this, so anything lower did not come from above and has met the rock face.
    if (place[1] > PLACE.lipHeight - 0.1 && highestOf(thing.arc) > PLACE.lipHeight) {
      place[1] = PLACE.lipHeight;
      thing.sliding = true;
      thing.landed = place[0];
      events.push({ type: 'slide', ...snapshot(thing) });
      // Faster from further back, so that no fish lies among the paws for long.
      turn(thing, step, [thing.arc.velocity[0] * 0.3, 0, -Math.max(PLACE.slideSpeed, (place[2] - PLACE.lipEdge) / PLACE.slideMost)], 0);
    } else {
      place[2] = PLACE.lipEdge;
      turn(thing, step, [thing.arc.velocity[0], vy, 0], gravity);
    }
    return true;
  }
  if (place[1] > PLACE.pool) return true;
  place[1] = PLACE.pool;
  events.push({ type: 'splash', into: true, ...snapshot(thing) });
  return false;
}

const highestOf = ({ start, velocity, gravity }) => start[1] + (gravity ? (velocity[1] * velocity[1]) / (2 * gravity) : 0);
