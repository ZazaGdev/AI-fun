import { Mesh, Vector3 } from 'three/webgpu';
import { MOUTH, STREET_STEP, WALL_TOP, WALL_X } from '../ground/height.js';
import { createGlassMaterial } from '../materials/glass.js';
import { KIND, createSolidMaterial } from '../materials/solid.js';
import { addBuilding } from './buildings.js';
import { createHerd, createPieces } from './pieces.js';
import { createCars } from '../cars/cars.js';
import { createFar } from './far.js';
import { createPlants } from './plants.js';
import { createStreet } from './street.js';
import { createIndoor } from './indoor.js';
import { addHeaps, createLoose } from './rubble.js';
import { createSignMaterial, createSigns } from './signs.js';
import { createWriter, pieceList } from './writer.js';

const TRIM_REACH = 140;
const SMALL_SHADOWS = 45;

export function writeBuildings(pieces, buildings, signs, onGroup = () => {}) {
  const groups = new Map();
  for (const b of buildings) {
    const key = `${Math.floor((b.x0 + b.x1) / 2 / (b.detailed ? 62 : 130))} ${Math.floor(((b.z0 + b.z1) / 2 + STREET_STEP / 2) / (b.detailed ? 60 : 120))} ${b.detailed}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  const made = [];
  const work = [...groups.values()].map((members) => () => {
    const kit = { pieces, signs, core: createWriter(), trim: createWriter(), glass: createWriter({ extra: 4 }), clear: createWriter({ extra: 4 }), printed: createWriter({ extra: 4 }) };
    const from = pieces.list.length;
    for (const b of members) addBuilding(kit, b);
    made.push({ kit, detailed: members[0].detailed, from, to: pieces.list.length });
    onGroup(made.length, groups.size);
  });
  return { made, work };
}

function seaWall(pieces) {
  const writer = createWriter();
  const long = (STREET_STEP - 2 * MOUTH.half) / 8;
  for (let k = -5; k < 5; k++) for (let i = 0; i < 8; i++) {
    const z = k * STREET_STEP + MOUTH.half + i * long;
    const middle = [WALL_X + 0.17, 1.7, z + long / 2];
    writer.set({ piece: pieces.add({ kind: 'sea wall', at: middle, size: [0.5, 2.2, long], mass: 9000 }), middle, color: [0.36, 0.35, 0.32], kind: KIND.concrete, shade: 1 });
    writer.box([WALL_X - 0.02, 0.6, z + 0.01], [WALL_X + 0.36, WALL_TOP + 0.02, z + long - 0.01]);
    writer.set({ color: [0.45, 0.44, 0.4] });
    writer.box([WALL_X - 0.09, WALL_TOP + 0.02, z + 0.01], [WALL_X + 0.42, WALL_TOP + 0.17, z + long - 0.01]);
  }
  for (let k = -4; k < 5; k++) for (const side of [-1, 1]) {
    const [x0, z0] = [WALL_X + 0.42, k * STREET_STEP + side * MOUTH.half];
    const middle = [66, 2, z0];
    writer.set({ piece: pieces.add({ kind: 'ramp wall', at: middle, size: [12, 1.6, 0.3] }), middle, color: [0.38, 0.37, 0.34], kind: KIND.concrete, shade: 1 });
    writer.box([x0, 0.9, Math.min(z0, z0 + side * 0.3)], [MOUTH.to - 0.6, WALL_TOP + 0.09, Math.max(z0, z0 + side * 0.3)]);
  }
  return writer;
}

export async function createCity({ scene, buildings, library, fields, sky, say }) {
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
    if (reach < Infinity) nearOnly.push([mesh, reach]);
    return mesh;
  };

  const { made, work } = writeBuildings(pieces, buildings, signs);
  for (const [i, one] of work.entries()) {
    if (i % 4 === 0) await say(`Loading: building the city, ${Math.round((i / work.length) * 100)} %`);
    one();
    const { kit, detailed, from, to } = made.at(-1);
    const meshes = [
      show(kit.core, materials.solid), show(kit.trim, materials.solid, { reach: TRIM_REACH }), show(kit.glass, materials.glass, { shadow: false }),
      show(kit.clear, materials.clear, { shadow: false, order: 1, reach: TRIM_REACH }), show(kit.printed, materials.printed, { shadow: false }),
    ].filter(Boolean);
    if (detailed) for (let id = from; id < to; id++) pieces.list[id].group = meshes;
  }
  show(seaWall(pieces), materials.solid);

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
  const loose = createLoose(tools);
  show(addHeaps(pieces, buildings), materials.solid);
  const indoor = createIndoor(tools);
  await createFar(tools, say);
  for (const herd of herds) {
    if (!herd.ids.length) continue;
    herd.ready(pieceList);
    for (const mesh of herd.meshes) scene.add(mesh);
  }

  const forward = new Vector3();
  return {
    pieces, herds, signs, materials, cars, loose, indoor, plants,
    update(camera, time) {
      camera.updateMatrixWorld();
      camera.getWorldDirection(forward);
      for (const [mesh, reach] of nearOnly) {
        const { center, radius } = mesh.geometry.boundingSphere;
        const away = center.distanceTo(camera.position) - radius;
        mesh.visible = away < reach;
        // Bars and slats throw shadows thinner than a shadow pixel from further off, and each caster is drawn three times.
        if (mesh.userData.casts) mesh.castShadow = away < SMALL_SHADOWS;
      }
      for (const herd of herds) if (herd.ids.length) herd.update(camera, forward);
      plants.update(time);
      indoor.update(time);
      pieces.show();
    },
    restart: () => pieces.restart(),
  };
}
