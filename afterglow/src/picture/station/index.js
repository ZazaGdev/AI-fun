import { Group } from 'three';
import { createKit } from '../build.js';
import { buildCanopy } from './canopy.js';
import { buildColumns } from './columns.js';
import { buildEnds } from './ends.js';
import { buildFittings } from './fittings.js';
import { buildEdges, createFloor } from './floor.js';
import { buildFurniture } from './furniture.js';
import { buildKiosk } from './kiosk.js';
import { buildLift } from './lift.js';
import { buildSouth } from './south.js';
import { buildTrack, createBallast } from './track.js';

export function createStation(level, materials, env) {
  const group = new Group();
  const kit = createKit();
  buildEdges(kit);
  buildCanopy(kit);
  buildSouth(kit);
  buildEnds(kit);
  buildColumns(kit, level);
  buildKiosk(kit);
  buildLift(kit);
  buildFurniture(kit);
  buildTrack(kit);
  const fittings = buildFittings(kit);
  group.add(...kit.meshes(materials), createFloor(level, env), createBallast(), fittings.group);
  return { group, tick: fittings.tick };
}
