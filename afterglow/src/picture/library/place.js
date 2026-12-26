import { Group } from 'three';
import { createKit } from '../build.js';
import { createPages } from '../pages.js';
import { createStairDoors } from '../station/stair-doors.js';
import { booksMesh, createShelving } from './books.js';
import { southOnly } from './city.js';
import { buildClock, createHands } from './clock.js';
import { createFloor } from './floor.js';
import { buildFurniture } from './furniture.js';
import { buildLadder } from './ladder.js';
import { NOON } from './light.js';
import { buildRoof } from './roof.js';
import { buildShell } from './shell.js';
import { buildShelves } from './shelves.js';
import { createSign } from './sign.js';
import { buildRails, createStacks } from './stacks.js';

function furnish(level, materials, env) {
  const kit = createKit();
  const shelving = createShelving(311);
  buildShell(kit, level);
  buildRoof(kit, level);
  buildShelves(kit, shelving, level);
  buildFurniture(kit, shelving, level);
  buildRails(kit);
  buildLadder(kit, level);
  buildClock(kit);
  const sign = createSign(kit, env);
  const room = new Group();
  room.add(...kit.meshes(materials), createFloor(level, env), booksMesh(shelving.list), sign);
  const stacks = createStacks(level, materials);
  const doors = createStairDoors(level, materials);
  const hands = createHands(materials);
  const pages = createPages(level, materials);
  return {
    parts: [room, stacks.group, doors.group, hands.mesh, pages.mesh],
    update(shown, history) {
      const { fight, time } = shown;
      stacks.update(fight, time);
      doors.update(history, time);
      hands.update(time);
      pages.update(shown, history);
    },
  };
}

export const LIBRARY = { hour: NOON, furnish, city: southOnly };
