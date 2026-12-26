import { MORNING } from '../light.js';
import { createBirds } from '../sky.js';
import { createStation } from './index.js';
import { createStairDoors } from './stair-doors.js';
import { createTrain } from './train.js';

function furnish(level, materials, env) {
  const station = createStation(level, materials, env);
  const train = createTrain(level, materials);
  const stairDoors = createStairDoors(level, materials);
  const birds = createBirds();
  return {
    parts: [station.group, train.group, stairDoors.group, birds.mesh],
    layout: train.layout,
    update({ fight, time }, history) {
      station.tick(time);
      birds.update(time);
      train.update(fight, time);
      stairDoors.update(history, time);
    },
  };
}

export const STATION = { hour: MORNING, furnish };
