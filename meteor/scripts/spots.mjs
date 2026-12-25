import { VIEWS } from '../src/camera/views.js';

const view = (id, at = 4) => ({ at, ...VIEWS[id] });

export const SPOTS = {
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
