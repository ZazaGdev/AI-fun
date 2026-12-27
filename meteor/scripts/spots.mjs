import { VIEWS } from '../src/camera/views.js';
import { HIT_AT } from '../src/event/script.js';

const named = (seconds) => String(seconds).replace('.', '_');
const view = (id, at = 0) => ({ at, ...VIEWS[id] });

// Whole seconds and tenths to go; all other lists count from the hit on.
const TIMES = [7, 6, 5, 4, 3.1, 1.5, 0.4, 0.1];
const fall = Object.fromEntries([['v1', 'terrace'], ['v3', 'roof'], ['v4', 'promenade'], ['v5', 'above']]
  .flatMap(([short, id]) => TIMES.map((left) => [`fall-${short}-${named(left)}`, view(id, HIT_AT - left)])));
const below = { from: [60, 4.6, 70], to: [-40, 90, -30], fov: 70 };

const HIT_TIMES = [0.05, 0.2, 0.5, 1, 3, 10, 30, 60];
const hit = Object.fromEntries([['v1', 'terrace'], ['v3', 'roof'], ['v5', 'above']]
  .flatMap(([short, id]) => HIT_TIMES.map((since) => [`hit-${short}-${named(since)}`, view(id, HIT_AT + since)])));
const near = Object.fromEntries([0.5, 1, 3].map((since) => [`hit-close-${named(since)}`, { at: HIT_AT + since, from: [95, 9, -40], to: [150, 22, 4], fov: 70 }]));

const FILM_TIMES = [1, 3, 10, 20, 30, 60, 99, 149, 209];
const film = Object.fromEntries([['v1', 'terrace'], ['v5', 'above']]
  .flatMap(([short, id]) => FILM_TIMES.map((since) => [`film-${short}-${since}`, view(id, HIT_AT + since)])));

const head = { from: [-200, 140, 260], to: [190, 250, 40], fov: 48 };
const roll = Object.fromEntries([0, 1, 2, 3, 4, 5].map((k) => [`roll-${k + 1}`, { at: HIT_AT + 24 + k / 2, ...head }]));

// Fires 15 m off, and the whole town while it burns. Since the hit, not to go.
const CLOSE = { a: { from: [233.5, 17, 27], to: [219, 15.6, 17], fov: 55 }, b: { from: [203, 15, -78], to: [191, 13.5, -90], fov: 55 }, car: { from: [136.5, 8.6, -49], to: [146, 7.2, -56], fov: 55 } };
const burning = Object.fromEntries([
  ...Object.entries(CLOSE).flatMap(([name, spot]) => [30, 120].map((since) => [`fire-${name}-${since}`, { at: HIT_AT + since, ...spot }])),
  ...[['v1', 'terrace'], ['v2', 'street'], ['v3', 'roof'], ['v4', 'promenade'], ['v5', 'above']]
    .flatMap(([short, id]) => [30, 60, 120, 200].map((since) => [`fire-${short}-${since}`, view(id, HIT_AT + since)])),
]);

export const SPOTS = {
  ...burning,
  ...film,
  ...roll,
  'shade-3': { at: HIT_AT + 3, from: [430, 330, 300], to: [270, 0, -20], fov: 55 },
  'shade-30': { at: HIT_AT + 30, from: [430, 330, 300], to: [270, 0, -20], fov: 55 },
  ...fall,
  ...hit,
  ...near,
  'trail-3': view('terrace', HIT_AT + 3),
  'trail-39': view('terrace', HIT_AT + 39),
  'trail-below-3': { at: HIT_AT + 3, ...below },
  'trail-below-39': { at: HIT_AT + 39, ...below },
  'view1-terrace': view('terrace'),
  'view2-street': view('street'),
  'view3-roof': view('roof'),
  'view4-promenade': view('promenade'),
  'view5-above': view('above'),
  'close-street': { at: 0, from: [108, 6.2, 0], to: [86, 4, -6], fov: 55 },
  'close-square': { at: 0, from: [133, 9, 24], to: [156, 6, -8], fov: 60 },
  'close-promenade': { at: 0, from: [66, 4.4, 36], to: [30, 3.5, 84], fov: 58 },
  'close-harbour': { at: 0, from: [72, 7, 91], to: [44, 0.5, 118], fov: 58 },
  'close-lamp': { at: 0, from: [141.5, 7.1, 63], to: [132.5, 7.4, 57.5], fov: 68 },
  'close-window': { at: 0, from: [131, 8.2, 63], to: [131, 8.4, 56], fov: 62 },
  'close-sea': { at: 0, from: [3, 2.3, -75], to: [-40, 0, -61.7], fov: 55 },
  'close-church': { at: 0, from: [126, 7.6, 2], to: [161, 19.5, -10], fov: 74 },
  'close-fountain': { at: 0, from: [134.6, 7.3, 16.2], to: [138.2, 6.4, 13.8], fov: 62 },
  'close-cafe': { at: 0, from: [149.5, 7.8, -4.5], to: [134, 6.6, -14], fov: 62 },
  'close-pier': { at: 0, from: [42, 4.7, 148.8], to: [-9, 4.4, 150.8], fov: 56 },
};
