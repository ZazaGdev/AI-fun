import { Scene } from 'three';
import { createCity } from './city.js';
import { createFigures } from './figures.js';
import { createHistory } from './history.js';
import { createLights } from './light.js';
import { createMarks } from './marks.js';
import { createFog, createSky } from './sky.js';

// What each place has to itself. The guns and trails are one for all, and move to the scene of the place one is in.
export function createPlace(level, { hour, furnish, city: keeps }, materials, env) {
  const scene = new Scene();
  scene.fog = createFog();
  const sky = createSky(hour.sun, hour.warm);
  const city = createCity(keeps?.(level));
  const set = furnish(level, materials, env);
  const figures = createFigures(level);
  const marks = createMarks(level, set.layout);
  scene.add(sky, ...createLights(hour).all, ...city, ...set.parts, figures.mesh, marks.group);
  return { level, hour, scene, set, figures, marks, history: createHistory(level), standing: [sky, ...city, ...set.parts] };
}
