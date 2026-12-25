export const STEP = 1 / 120;
export const SEED = 2016;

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
  reload: 0.45,
  bulletSpeed: 26,
  muzzle: { right: 0.14, down: 0.12, ahead: 0.4 },
};

export const BOTS = {
  speed: 2.2,
  aim: 0.45,
  waitLeast: 0.9,
  waitMost: 1.5,
  leadMost: 0.7,
  spreadDegrees: 1.5,
  bulletSpeed: 15,
  radius: 0.24,
  height: 1.8,
  eye: 1.5,
  hand: 1.35,
  muzzle: { right: 0.18, ahead: 0.35 },
  arrivals: [1.5, 3.0, 4.5],
  openingDistance: 5,
  // Close by and not at the player, because whoever stands and looks around for the first time must not be hit after ten seconds.
  openingMiss: 0.5,
};
