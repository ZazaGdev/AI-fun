import { VIEWS } from '../src/camera/views.js';

const view = (id, at = 4) => ({ at, ...VIEWS[id] });

const TIMES = [14, 17, 17.9, 19.5, 20.6, 20.9, 21.05];
const fall = Object.fromEntries([['v1', 'terrace'], ['v3', 'roof'], ['v4', 'promenade'], ['v5', 'above']]
  .flatMap(([short, id]) => TIMES.map((at) => [`fall-${short}-${String(at).replace('.', '_')}`, view(id, at)])));
const below = { from: [60, 4.6, 70], to: [-40, 90, -30], fov: 70 };

const HIT_TIMES = [21.05, 21.2, 21.5, 22, 24, 31, 51, 81];
const hit = Object.fromEntries([['v1', 'terrace'], ['v3', 'roof'], ['v5', 'above']]
  .flatMap(([short, id]) => HIT_TIMES.map((at) => [`hit-${short}-${String(at).replace('.', '_')}`, view(id, at)])));
const near = Object.fromEntries([21.5, 22, 24].map((at) => [`hit-close-${String(at).replace('.', '_')}`, { at, from: [95, 9, -40], to: [150, 22, 4], fov: 70 }]));

const FILM_TIMES = [22, 24, 31, 41, 51, 81, 120, 170, 230];
const film = Object.fromEntries([['v1', 'terrace'], ['v5', 'above']]
  .flatMap(([short, id]) => FILM_TIMES.map((at) => [`film-${short}-${at}`, view(id, at)])));

const head = { from: [-200, 140, 260], to: [190, 250, 40], fov: 48 };
const roll = Object.fromEntries([0, 1, 2, 3, 4, 5].map((k) => [`roll-${k + 1}`, { at: 45 + k / 2, ...head }]));

export const SPOTS = {
  ...film,
  ...roll,
  'shade-24': { at: 24, from: [430, 330, 300], to: [270, 0, -20], fov: 55 },
  'shade-51': { at: 51, from: [430, 330, 300], to: [270, 0, -20], fov: 55 },
  ...fall,
  ...hit,
  ...near,
  'trail-24': view('terrace', 24),
  'trail-60': view('terrace', 60),
  'trail-below-24': { at: 24, ...below },
  'trail-below-60': { at: 60, ...below },
  'view1-terrace': view('terrace'),
  'view2-street': view('street'),
  'view3-roof': view('roof'),
  'view4-promenade': view('promenade'),
  'view5-above': view('above'),
  'close-street': { at: 4, from: [108, 6.2, 0], to: [86, 4, -6], fov: 55 },
  'close-square': { at: 4, from: [133, 9, 24], to: [156, 6, -8], fov: 60 },
  'close-promenade': { at: 4, from: [66, 4.4, 36], to: [30, 3.5, 84], fov: 58 },
  'close-harbour': { at: 4, from: [72, 7, 91], to: [44, 0.5, 118], fov: 58 },
  'close-lamp': { at: 4, from: [141.5, 7.1, 63], to: [132.5, 7.4, 57.5], fov: 68 },
  'close-window': { at: 4, from: [131, 8.2, 63], to: [131, 8.4, 56], fov: 62 },
  'close-sea': { at: 4, from: [3, 2.3, -75], to: [-40, 0, -61.7], fov: 55 },
  'close-church': { at: 4, from: [126, 7.6, 2], to: [161, 19.5, -10], fov: 74 },
  'close-fountain': { at: 4, from: [134.6, 7.3, 16.2], to: [138.2, 6.4, 13.8], fov: 62 },
  'close-cafe': { at: 4, from: [149.5, 7.8, -4.5], to: [134, 6.6, -14], fov: 62 },
  'close-pier': { at: 4, from: [42, 4.7, 148.8], to: [-9, 4.4, 150.8], fov: 56 },
};
