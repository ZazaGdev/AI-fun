import { recentLandings } from '../body/gait.js';
import { createFace, createStone, faceGeometry, stoneGeometry } from './rock-face.js';
import { PAW_STONES } from './river-stones.js';
import { createSpray } from './spray.js';
import { WATER } from './river-shape.js';
import { makeNoise, wading, waterTime } from './water-kit.js';
import { createPool, poolGeometry } from './water-pool.js';
import { createSheet, sheetGeometry } from './water-sheet.js';
import { smooth } from './noise.js';

export const waterAbove = () => WATER;

export async function createFalls(rock, sunColor) {
  const noise = makeNoise();
  const meshes = [createFace(faceGeometry(), rock), ...PAW_STONES.map((stone) => createStone(stoneGeometry(stone), rock)), createPool(poolGeometry(), noise), createSheet(sheetGeometry(), noise), createSpray(noise, sunColor)];
  return {
    meshes,
    // `paws` as poseAt gives them; `walkTime` is null while the bear is not walking.
    update(paws, walkTime, time, way) {
      waterTime.value = time;
      const landed = walkTime === null ? [] : recentLandings(walkTime, 30, way);
      paws.forEach((paw, i) => {
        const [x, y, z] = paw.wrist;
        const deep = smooth(WATER + 0.1, WATER + 0.01, y);
        const ago = Math.min(9, ...landed.filter((l) => l.paw === i).map((l) => l.ago));
        wading[i].value.set(x, z, deep, ago);
      });
    },
  };
}
