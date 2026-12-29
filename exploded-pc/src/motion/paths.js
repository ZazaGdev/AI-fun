// The order is the one a builder takes the parts out in; where a share or an offset looks uneven, it is so that a
// part waits until what hangs in front of it has gone.
const step = (by, from, to) => ({ by, from, to });
const X = (v) => [v, 0, 0];
const Y = (v) => [0, v, 0];
const Z = (v) => [0, 0, v];

const sideFan = (spread) => [step(Z(300), 0.46, 0.57), step([190, spread, 0], 0.53, 0.65)];
const bottomFan = (spread) => [step(Y(12), 0.36, 0.39), step(Z(390), 0.38, 0.5), step([spread, -235, 0], 0.48, 0.6)];
const cardLayer = (dy) => [step(Y(dy), 0.44, 0.68)];
const pumpLayer = (dz) => [step(Z(dz), 0.58, 0.76)];
const fanLayer = (dx) => [step(X(dx), 0.63, 0.8)];
const topFan = [step([0, 0, -105], 0.55, 0.6), step(Y(-85), 0.58, 0.67)];
// The supply's cables leave with what is left of them.
const supply = [step(X(5), 0.27, 0.3), step(Z(-300), 0.3, 0.46), step([320, -300, 0], 0.42, 0.56)];

export const PATHS = {
  'top-panel': [step(X(-15), 0.02, 0.05), step(Y(370), 0.04, 0.2)],
  'left-glass': [step(Y(25), 0.07, 0.11), step(Z(560), 0.1, 0.26), step(X(-500), 0.17, 0.28)],
  'front-glass': [step(Y(25), 0.08, 0.12), step(X(320), 0.11, 0.28)],
  'right-panel': [step(Z(-420), 0.09, 0.27)],

  'graphics-card': [step(Z(560), 0.16, 0.34), step(Y(-90), 0.31, 0.44)],
  'card-back': cardLayer(150),
  'card-board': cardLayer(100),
  'card-base': cardLayer(52),
  'card-fan-1': cardLayer(-55),
  'card-fan-2': cardLayer(-55),
  'card-fan-3': cardLayer(-55),
  'card-shroud': cardLayer(-120),

  cooler: [step(Y(-12), 0.28, 0.31), step(Z(380), 0.31, 0.43), step(Y(300), 0.42, 0.55)],
  'pump-block': [step(Z(40), 0.25, 0.29), step(Y(-60), 0.5, 0.57)],
  'pump-screen': pumpLayer(120),
  'pump-cover': pumpLayer(-60),
  'pump-impeller': pumpLayer(-118),
  'pump-jet': pumpLayer(-176),
  'pump-plate': pumpLayer(-236),
  'top-fan-1': topFan,
  'top-fan-2': topFan,
  'top-fan-3': topFan,

  'memory-1': [step(Z(250), 0.36, 0.52), step([-22, 40, 0], 0.5, 0.6)],
  'memory-2': [step(Z(250), 0.385, 0.545), step([22, 40, 0], 0.52, 0.62)],

  'side-fan-1': sideFan(25),
  'side-fan-2': sideFan(0),
  'side-fan-3': sideFan(-25),
  'bottom-fan-1': bottomFan(-25),
  'bottom-fan-2': bottomFan(0),
  'bottom-fan-3': bottomFan(25),

  'rear-fan': [step(X(32), 0.4, 0.44), step(Z(330), 0.43, 0.54), step(X(-330), 0.52, 0.63)],
  'rear-fan-ring': fanLayer(150),
  'rear-fan-screen': fanLayer(95),
  'rear-fan-blades': fanLayer(45),
  'rear-fan-frame': fanLayer(-40),

  'm2-cover-1': [step(Z(360), 0.47, 0.62)],
  'm2-cover-2': [step(Z(360), 0.485, 0.635)],
  'ssd-1': [step(Z(240), 0.52, 0.66)],
  'ssd-2': [step(Z(240), 0.535, 0.675)],
  cpu: [step(Z(430), 0.56, 0.72)],
  motherboard: [step(Z(90), 0.62, 0.77)],

  disk: [step(Z(-300), 0.31, 0.47), step([240, -270, 0], 0.43, 0.56)],
  'power-supply': supply,
  cables: supply,

  'front-pillar': [step(X(190), 0.64, 0.8)],
  'port-bar': [step(Y(-150), 0.66, 0.82)],
};

// A picture taller than wide has no room beside the case, so there the parts go on up and down once they are out, and
// the glass side leaves the picture.
export const TALL = {
  from: 0.62,
  to: 0.95,
  by: {
    'top-panel': [0, 230, 0],
    cooler: [40, 170, 0],
    'graphics-card': [40, -330, 0],
    'rear-fan': [190, 0, 0],
    'left-glass': [-350, 0, 0],
    'front-glass': [-100, 0, 0],
    'front-pillar': [-60, 0, 0],
    'bottom-fan-1': [0, -360, 0],
    'bottom-fan-2': [0, -360, 0],
    'bottom-fan-3': [0, -360, 0],
    'power-supply': [60, 0, 0],
    cables: [60, 0, 0],
    disk: [-60, -200, 0],
  },
};

export const CABLE_DRAW = { from: 0.01, to: 0.15, stub: 34 };
