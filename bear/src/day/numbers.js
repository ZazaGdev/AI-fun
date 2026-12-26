// Metres, seconds and degrees. The origin is the eye of the bear at the falls, -z is downstream.

export const STEPS_PER_SECOND = 120;

export const PHASES = ['waking', 'bed', 'stretch', 'walk', 'fishing', 'sunset', 'home', 'asleep', 'card'];
export const LENGTHS = { waking: 5, bed: 8, stretch: 4.6, walk: 15, fishing: 38, sunset: 3.5, home: 10, asleep: 9.5, card: 0 };

export const PLACE = { lipHeight: -0.89, lipEdge: -1.38, pool: -3.3, slideSpeed: 0.8, slideMost: 0.65 };

export const DAYS = {
  faster: 1.06, // per day, on the pace of throws
  last: 8, // days beyond this one are as fast as this one
};

export const THROWS = {
  first: 0.3,
  every: 1.5,
  gravity: 7.4,
  gravityMost: 9.8,
  doubleFrom: 3,
  // With the shorter gap this comes to one thing every 0.75 s on the last day.
  doubleShare: 0.33,
  doubleFirst: 0.08,
  lastBefore: 1.5, // no throw this close to the end of the afternoon
  introLength: 6, // day 1: only salmon through the middle
  introSpread: [0.12, 0.08],
  startAhead: [2.2, 4.5],
  startAside: 0.5,
  passAfterTop: [-0.04, 0.08], // seconds from the top of the arc to the point in the window
};

export const WINDOW = {
  ahead: [1.0, 1.7],
  aside: 0.9,
  height: [-0.4, 0.35],
  // The next two pull in the corners of the box, because the view stands still and every fish has to be in the picture.
  yawMost: 34,
  distanceMost: 1.8,
};

export const KINDS = {
  salmon: { length: [0.45, 0.65], spin: 2.5, belly: 0.1 },
  golden: { length: [0.45, 0.55], spin: 3.5, belly: 0.1, pace: 1.25, share: 1 / 9 },
  boot: { length: [0.28, 0.32], spin: 4, daze: 1.4 },
  driftwood: { length: [0.5, 0.8], spin: 3, daze: 1.0 },
  crab: { length: [0.18, 0.24], spin: 5, daze: 1.6 },
};

export const HAZARDS = {
  kinds: ['boot', 'driftwood', 'crab'],
  share: 0.12,
  shareMost: 0.3,
  seenBy: 24, // one of each kind is thrown before this, so that an early full belly still meets them
  apart: 10, // degrees: closer than this a hazard covers a fish
};

export const CHOMP = {
  lunge: 0.17, // of a chomp at nothing
  quick: 0.14, // the lunge to a fish as near as `near`, and `slow` to one at the edge of sight
  slow: 0.3,
  near: 1,
  sight: 3.6,
  on: 6, // degrees from the click to a fish, on top of the angle of `body` metres at its distance
  body: 0.3,
  around: 0.08, // a click counts for where the fish was or will be this much before and after
  hold: 0.45,
  afterHit: 0.55,
  afterMiss: 0.45,
  early: 0.2, // a press this long before the bear is free is kept
  struggle: 0.25, // taken off the pinch by one press
  struggles: 2,
  full: 1.1, // the afternoon goes on this long after the belly is full
};
