import { Mesh, Vector3 } from 'three/webgpu';
import { createFalls, struckPieces } from '../blast/strike.js';
import { fallsOf, placeOf } from '../damage/falling.js';
import { fateOf } from '../damage/fate.js';
import { cutParts } from '../damage/panels.js';
import { createRubbleMeshes } from '../damage/rubble-mesh.js';
import { HIT_AT } from '../event/script.js';
import { HARBOUR, WALL_TOP, WALL_X } from '../ground/height.js';
import { createGlassMaterial } from '../materials/glass.js';
import { KIND, createSolidMaterial } from '../materials/solid.js';
import { createCars } from '../cars/cars.js';
import { writeChurch } from './church.js';
import { addBuilding } from './buildings.js';
import { createFar } from './far.js';
import { STRIDE, createHerd, createPieces } from './pieces.js';
import { writePier } from './pier.js';
import { createPlants } from './plants.js';
import { createSignMaterial, createSigns } from './signs.js';
import { FALLS, writeSquare } from './square.js';
import { FOUNTAIN, createStreet } from './street.js';
import { createWaterMaterials } from '../materials/water.js';
import { createBeaconMaterial } from '../materials/beacon.js';
import { createWriter, pieceList } from './writer.js';

const TRIM_REACH = 170;
const SMALL_SHADOWS = 60;

export function writeBuildings(pieces, buildings, signs) {
  const groups = new Map();
  for (const b of buildings) {
    b.fate = fateOf(b, buildings);
    const key = `${Math.floor((b.x0 + b.x1) / 2 / (b.detailed ? 62 : 130))} ${Math.floor(((b.z0 + b.z1) / 2 + 30) / (b.detailed ? 60 : 120))} ${b.detailed}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  const made = [];
  const work = [...groups.values()].map((members) => () => {
    const kit = { pieces, signs, core: createWriter(), trim: createWriter(), glass: createWriter({ extra: 4 }), clear: createWriter({ extra: 4 }), printed: createWriter({ extra: 4 }) };
    const from = pieces.list.length;
    for (const b of members) addBuilding(kit, b);
    cutParts([kit.core, kit.trim, kit.glass, kit.clear, kit.printed], pieces, from, members);
    made.push({ kit, detailed: members[0].detailed, from, to: pieces.list.length });
  });
  return { made, work };
}

function seaWall(pieces) {
  const writer = createWriter();
  const long = 7.5;
  for (let z = -225; z < 225 - 0.1; z += long) {
    const inHarbour = z + long / 2 > HARBOUR.z0 && z + long / 2 < HARBOUR.z1;
    const foot = inHarbour ? HARBOUR.bed : 0.6;
    const middle = [WALL_X + 0.17, (foot + WALL_TOP) / 2, z + long / 2];
    writer.set({ piece: pieces.add({ kind: 'sea wall', at: middle, size: [0.5, WALL_TOP - foot, long], mass: 9000 }), middle, color: [0.36, 0.35, 0.32], kind: KIND.concrete, shade: 1 });
    writer.box([WALL_X - (inHarbour ? 0.12 : 0.02), foot, z + 0.01], [WALL_X + 0.36, WALL_TOP + 0.02, z + long - 0.01]);
    writer.set({ color: [0.45, 0.44, 0.4] });
    writer.box([WALL_X - (inHarbour ? 0.2 : 0.09), WALL_TOP + 0.02, z + 0.01], [WALL_X + 0.42, WALL_TOP + 0.17, z + long - 0.01]);
  }
  return writer;
}

// How far the parts of one group of houses come to lie from where they stood, or they would be culled with their house.
function farthestOf(paths, list, from, to) {
  const rest = new Array(7);
  let far = 0;
  for (let id = from; id < to; id++) {
    if (!paths[id * STRIDE + 15]) continue;
    const { at } = list[id];
    placeOf(paths, id, at, 1000, rest);
    far = Math.max(far, Math.hypot(rest[0] - at[0], rest[1] - at[1], rest[2] - at[2]));
  }
  return far;
}

export async function createCity({ scene, buildings, library, debris, fields, sky, say }) {
  const pieces = createPieces();
  const signs = createSigns();
  const materials = {
    solid: createSolidMaterial(library, fields, pieces), glass: createGlassMaterial(fields, pieces, sky), clear: createGlassMaterial(fields, pieces, sky, { clear: true }),
    printed: createSignMaterial(signs, fields, pieces),
  };
  const nearOnly = [];
  const show = (writer, material, { shadow = true, reach = Infinity, order = 0 } = {}) => {
    if (!writer.corners) return null;
    const mesh = new Mesh(writer.geometry(), material);
    Object.assign(mesh, { castShadow: shadow, receiveShadow: true, renderOrder: order });
    scene.add(mesh);
    mesh.userData.casts = shadow;
    // Kept, because the sphere grows with the falling parts and trim would else be drawn from further off.
    if (reach < Infinity) nearOnly.push([mesh, reach, mesh.geometry.boundingSphere.radius]);
    return mesh;
  };
  const houseMeshes = [];

  const { made, work } = writeBuildings(pieces, buildings, signs);
  for (const [i, one] of work.entries()) {
    if (i % 5 === 0) await say(`Loading: building the town, ${Math.round((i / work.length) * 100)} %`);
    one();
    const { kit, detailed, from, to } = made.at(-1);
    const meshes = [
      show(kit.core, materials.solid), show(kit.trim, materials.solid, { reach: TRIM_REACH }), show(kit.glass, materials.glass, { shadow: false }),
      show(kit.clear, materials.clear, { shadow: false, order: 1, reach: TRIM_REACH }), show(kit.printed, materials.printed, { shadow: false }),
    ].filter(Boolean);
    if (detailed) for (let id = from; id < to; id++) pieces.list[id].group = meshes;
    houseMeshes.push({ meshes, from, to });
  }
  await say('Loading: heaping the rubble');
  const rubble = createRubbleMeshes(buildings, fields, library, debris);
  for (const mesh of rubble.meshes) scene.add(mesh);
  await say('Loading: breaking the houses');
  const paths = fallsOf(pieces.list, buildings, rubble.rubble);
  pieces.fall(paths);
  await say('Loading: pouring the rubble');
  rubble.settle(pieces.list, paths);
  for (const { meshes, from, to } of houseMeshes) {
    const thrown = farthestOf(paths, pieces.list, from, to);
    for (const mesh of meshes) mesh.geometry.boundingSphere.radius += thrown;
  }
  show(seaWall(pieces), materials.solid);
  const [lights, blocks, walls] = [[], [], []];
  // Their camera walls are marked, because a landmark that is gone must not stop the camera.
  const landmark = (made, meshes, struck = false) => {
    for (let id = made.from; id < made.to; id++) pieces.list[id].group = meshes;
    lights.push(...made.lights);
    blocks.push(...made.blocks);
    walls.push(...made.walls.map((box) => ({ ...box, struck })));
  };
  await say('Loading: building the church');
  const church = writeChurch(pieces);
  landmark(church, [show(church.writer, materials.solid)], true);
  const square = writeSquare(pieces);
  const water = createWaterMaterials(fields, pieces, FOUNTAIN, FALLS);
  landmark(square, [show(square.writer, materials.solid, { reach: 520 }), show(square.water, water.pool, { shadow: false }), show(square.jets, water.fall, { shadow: false, order: 1 })], true);

  const herds = [];
  const tools = {
    scene, pieces, materials, signs, library, fields, buildings, show,
    herd(options) {
      const herd = createHerd(pieces, { materials: [materials.solid], ...options });
      herds.push(herd);
      return herd;
    },
  };
  await say('Loading: parking the cars');
  const { cars } = createCars(tools, { sky, buildings });
  await say('Loading: furnishing the streets');
  const { places } = createStreet(tools);
  const plants = createPlants(tools, { sky, places });
  const pier = writePier(pieces, places.filter((p) => p.afloat !== undefined));
  const light = createBeaconMaterial(fields, pieces);
  landmark(pier, [show(pier.writer, materials.solid), show(pier.beacon, light.material, { shadow: false })]);
  await createFar(tools, say);
  for (const herd of herds) {
    if (!herd.ids.length) continue;
    herd.ready(pieceList);
    for (const mesh of herd.meshes) scene.add(mesh);
  }

  const forward = new Vector3();
  for (const id of struckPieces(pieces.list)) pieces.list[id].falls = 0;
  const falls = createFalls(pieces);
  return {
    pieces, herds, signs, materials, cars, places, plants, lights, blocks, walls, rubble, placeOf,
    update(camera, time) {
      fields.strike.update(time);
      falls.update(time - HIT_AT);
      rubble.update(time - HIT_AT, camera);
      camera.updateMatrixWorld();
      camera.getWorldDirection(forward);
      for (const [mesh, reach, radius] of nearOnly) {
        const { center } = mesh.geometry.boundingSphere;
        const away = center.distanceTo(camera.position) - radius;
        mesh.visible = away < reach;
        // Bars and slats throw shadows thinner than a shadow pixel from further off, and each caster is drawn three times.
        if (mesh.userData.casts && reach === TRIM_REACH) mesh.castShadow = away < SMALL_SHADOWS;
      }
      for (const herd of herds) if (herd.ids.length) herd.update(camera, forward);
      plants.update(time);
      water.update(time);
      light.update(time);
      pieces.show();
    },
    restart() {
      pieces.restart();
      falls.reset();
    },
  };
}
