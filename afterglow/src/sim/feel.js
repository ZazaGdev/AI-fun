export const STEP = 1 / 120;
export const SEED = 2021;

export const TIME = {
  crawl: 0.03,
  pushHold: 0.12,
  pushFall: 0.08,
};

export const PLAYER = {
  speed: 4.5,
  startUp: 0.07,
  stop: 0.06,
  wallRadius: 0.3,
  eye: 1.62,
  bodyRadius: 0.2,
  height: 1.7,
  chest: 1.15,
  head: 1.55,
  reload: 0.35,
  // Not the rate of time, or the next shot would take ten seconds for one who stands still.
  reloadRate: 0.4,
  bulletSpeed: 26,
  muzzle: { right: 0.14, down: 0.12, ahead: 0.4 },
};

export const GUN = {
  rounds: 4,
  dropped: 3,
  speed: 14,
  straight: 0.35,
  gravity: 9.8,
  radius: 0.09,
  rise: 3.2,
  share: 0.4,
  most: 5,
  reach: 1.1,
  reachHeight: 2.2,
  rest: 0.05,
};

export const BOTS = {
  speed: 2.2,
  aim: 0.45,
  waitLeast: 0.9,
  waitMost: 1.5,
  gapEvery: 1.2,
  gapLook: 0.06,
  leadMost: 0.7,
  spreadDegrees: 1.5,
  bulletSpeed: 15,
  radius: 0.24,
  height: 1.8,
  eye: 1.5,
  hand: 1.35,
  muzzle: { right: 0.18, ahead: 0.35 },
  mostAlive: 4,
  fewest: 2,
  shove: 0.9,
  // Near enough to be the first thing one sees, to the left of the head (the gun in the hand is on the right) and not at
  // the player, because whoever stands and looks around for the first time must not be hit.
  openingDistance: 2.2,
  openingMiss: -0.58,
  // Above the eye, or the trail would lie level with the horizon instead of running slanting back to the gun that fired it.
  openingRise: 0.4,
};

export const BULLET_RANGE = 60;
