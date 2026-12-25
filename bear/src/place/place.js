import { createCave } from './cave-rock.js';
import { createFar } from './far.js';
import { createGround } from './ground.js';
import { createLitter } from './litter.js';
import { headNear } from './foliage.js';
import { scatter, trees } from './layout.js';
import { PIECE, createMoss, growMoss, tuftsOn } from './moss.js';
import { randomFrom } from './noise.js';
import { createScatter } from './scatter.js';
import { createTrees } from './trees.js';

function onTheRock({ positions, normals }) {
  const random = randomFrom(79);
  const points = [];
  for (let i = 0; i < positions.length; i += 3) {
    if (normals[i + 1] < 0.75 || positions[i + 1] < 1.2 || positions[i + 2] > -1 || random() > 0.6) continue;
    points.push({ at: [positions[i] + (random() - 0.5) * 0.05, positions[i + 1], positions[i + 2] + (random() - 0.5) * 0.05], up: [normals[i], normals[i + 1], normals[i + 2]] });
  }
  return points;
}

export async function createPlace(mark, growingCave) {
  const caving = createCave(growingCave).then((made) => (mark('cave'), made));
  const wood = trees();
  const things = scatter(wood);
  const [ground, standing, strewn, cave] = await Promise.all([
    createGround(wood, things).then((made) => (mark('ground'), made)),
    createTrees(wood).then((made) => (mark('trees'), made)),
    createScatter(things).then((made) => (mark('scatter'), made)),
    caving,
  ]);
  const moss = createMoss([...growMoss(things, standing.feet), tuftsOn(onTheRock(cave.data), PIECE)]);
  const litter = createLitter();
  mark('moss');
  const far = createFar();
  return {
    wood, things,
    meshes: [ground, ...standing, ...strewn, ...litter, ...moss, ...far, ...cave.meshes],
    moss,
    // Strands finer than a pixel cost as much as near ones and show nothing.
    update(head, walkedTo, moving, time) {
      cave.update(time);
      for (const piece of moss) piece.visible = piece.userData.from < walkedTo + 9 && piece.userData.from + PIECE > walkedTo - 4;
      for (const mesh of strewn) {
        const { kind } = mesh.userData;
        if (kind === 'cone' || kind === 'pebble' || kind === 'grass' || kind === 'bark') {
          const { center, radius } = mesh.boundingSphere;
          mesh.visible = Math.hypot(center.x - head.x, center.z - head.z) - radius < 22;
        }
      }
      for (const mesh of litter) {
        const { center, radius } = mesh.boundingSphere;
        mesh.visible = Math.hypot(center.x - head.x, center.z - head.z) - radius < 9;
      }
      headNear.value.set(head.x, head.y, head.z - 0.2, moving);
    },
  };
}
