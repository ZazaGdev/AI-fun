import { headAt } from '../body/gait.js';

// Long after the walk is over, so that it is the place where the bear has come to its stand.
const stand = headAt(100);
export const EYE = { x: stand.x, y: stand.y, z: stand.z, yaw: stand.yaw };

const cos = Math.cos(EYE.yaw);
const sin = Math.sin(EYE.yaw);

export const turnToWorld = ([x, y, z]) => [x * cos + z * sin, y, z * cos - x * sin];
export const turnToDay = ([x, y, z]) => [x * cos - z * sin, y, z * cos + x * sin];

export function dayToWorld(place) {
  const [x, y, z] = turnToWorld(place);
  return [x + EYE.x, y + EYE.y, z + EYE.z];
}

export const worldToDay = ([x, y, z]) => turnToDay([x - EYE.x, y - EYE.y, z - EYE.z]);
