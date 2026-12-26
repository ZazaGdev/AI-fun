import { Group } from 'three';
import { createKit } from '../build.js';
import { createStairDoors } from '../station/stair-doors.js';
import { booksMesh, createShelving } from './books.js';
import { createFloor } from './floor.js';
import { buildFurniture } from './furniture.js';
import { NOON } from './light.js';
import { buildRoof } from './roof.js';
import { buildShell } from './shell.js';
import { buildShelves } from './shelves.js';
import { buildRails, createStacks } from './stacks.js';

function furnish(level, materials, env) {
  const kit = createKit();
  const shelving = createShelving(311);
  buildShell(kit, level);
  buildRoof(kit, level);
  buildShelves(kit, shelving, level);
  buildFurniture(kit, shelving, level);
  buildRails(kit);
  const room = new Group();
  room.add(...kit.meshes(materials), createFloor(level, env), booksMesh(shelving.list));
  const stacks = createStacks(level, materials);
  const doors = createStairDoors(level, materials);
  return {
    parts: [room, stacks.group, doors.group],
    update({ fight, time }, history) {
      stacks.update(fight, time);
      doors.update(history, time);
    },
  };
}

export const LIBRARY = { hour: NOON, furnish };
