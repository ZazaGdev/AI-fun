import { createFar } from './far.js';
import { createGround } from './ground.js';
import { createLitter } from './litter.js';
import { headNear } from './foliage.js';
import { scatter, trees } from './layout.js';
import { PIECE, createMoss, growMoss } from './moss.js';
import { createScatter } from './scatter.js';
import { createTrees } from './trees.js';

export async function createPlace(mark) {
  const wood = trees();
  const things = scatter(wood);
  const [ground, standing, strewn] = await Promise.all([
    createGround(wood, things).then((made) => (mark('ground'), made)),
    createTrees(wood).then((made) => (mark('trees'), made)),
    createScatter(things).then((made) => (mark('scatter'), made)),
  ]);
  const moss = createMoss(growMoss(things, standing.feet));
  const litter = createLitter();
  mark('moss');
  const far = createFar();
  return {
    wood, things,
    meshes: [ground, ...standing, ...strewn, ...litter, ...moss, ...far],
    moss,
    // Strands finer than a pixel cost as much as near ones and show nothing.
    update(head, walkedTo, moving) {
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
