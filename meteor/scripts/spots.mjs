import { VIEWS } from '../src/camera/views.js';

const view = (id, at = 4) => ({ at, ...VIEWS[id] });

export const SPOTS = {
  'view1-terrace': view('terrace'),
  'view2-street': view('street'),
  'view3-roof': view('roof'),
  'view4-promenade': view('promenade'),
  'view5-above': view('above'),
  'close-street': { at: 4, from: [108, 6.2, 0], to: [86, 4, -6], fov: 55 },
  'close-square': { at: 4, from: [129, 10, 30], to: [156, 6, -8], fov: 60 },
  'close-harbour': { at: 4, from: [72, 7, 84], to: [44, 0.5, 116], fov: 58 },
};
