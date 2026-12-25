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
};
