import { createCave } from './cave-rock.js';
import { createFalls } from './falls.js';
import { createFar } from './far.js';
import { createGround } from './ground.js';
import { groundHeight, riverCourse, riverHalf, underWater } from './ground-height.js';
import { createLitter } from './litter.js';
import { headNear } from './foliage.js';
import { scatter, trees } from './layout.js';
import { inRiver, riverDressing } from './river-dressing.js';
import { loadRock } from './rock-face.js';
import { PIECE, createMoss, growMossAside, tuftsOn } from './moss.js';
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

export async function createPlace(mark, growingCave, sunColor) {
  const caving = createCave(growingCave).then((made) => (mark('cave'), made));
  const wood = trees();
  const things = scatter(wood);
  // Sorted out only now, because a thing that was never placed would shift every later one.
  const lying = [...things.filter((thing) => !inRiver(thing)), ...riverDressing()];
  // Moved and not taken away, because the tall ones shade the way and the cave from far off.
  const ashore = (tree) => {
    if (!underWater(tree.x, tree.z)) return tree;
    const x = riverCourse(-tree.z) - riverHalf(-tree.z) - 1.8;
    return { ...tree, x, y: groundHeight(x, tree.z) - 0.2 };
  };
  const dry = { ...wood, far: wood.far.map(ashore), young: wood.young.filter((tree) => !underWater(tree.x, tree.z)), poles: wood.poles.map(ashore) };
  const rock = loadRock();
  const trunks = createTrees(dry).then((made) => (mark('trees'), made));
  const started = trunks.then((made) => ({ pieces: growMossAside(things, made.feet) }));
  const [ground, standing, strewn, cave, falls, grown] = await Promise.all([
    // After the trunks, because its long sum would otherwise hold back the start of the moss's own thread.
    Promise.all([rock, started]).then(([maps]) => createGround(dry, lying, maps)).then((made) => (mark('ground'), made)),
    trunks,
    createScatter(lying).then((made) => (mark('scatter'), made)),
    caving,
    rock.then((maps) => createFalls(maps, sunColor)).then((made) => (mark('falls'), made)),
    started.then(({ pieces }) => pieces),
  ]);
  const moss = createMoss([...grown, tuftsOn(onTheRock(cave.data), PIECE)]);
  const litter = createLitter();
  mark('moss');
  const far = createFar();
  return {
    wood, things,
    meshes: [ground, ...standing, ...strewn, ...litter, ...moss, ...far, ...cave.meshes, ...falls.meshes],
    falls,
    moss,
    // Strands finer than a pixel cost as much as near ones and show nothing.
    update(head, walkedTo, moving, time, pose) {
      cave.update(time);
      falls.update(pose.paws, pose.walkTime, time, pose.way);
      // On the way home ahead is where s is smaller.
      const [back, front] = pose.homeward ? [9, 4] : [4, 9];
      for (const piece of moss) piece.visible = piece.userData.from < walkedTo + front && piece.userData.from + PIECE > walkedTo - back;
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
      headNear.value.set(head.x, head.y, head.z + (pose.homeward ? 0.2 : -0.2), moving);
    },
  };
}
