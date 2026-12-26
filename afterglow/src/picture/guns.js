import { DynamicDrawUsage, Euler, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { PLAYER } from '../sim/feel.js';
import { hash } from './hash.js';
import { BOOK, bookGeometry } from './book-model.js';
import { gunGeometry } from './gun-model.js';

const MOST = 32;
// Larger than a real one, so that a gun on the floor or in the air is found at a glance.
const SIZE = 1.35;

export function createGunMaterial(env) {
  return new MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.35, envMap: env, envMapIntensity: 0.7 });
}

export function createGuns(env) {
  const shapes = { gun: gunGeometry(), book: bookGeometry() };
  const material = createGunMaterial(env);
  const instanced = (geometry) => {
    const made = new InstancedMesh(geometry, material, MOST);
    made.instanceMatrix.setUsage(DynamicDrawUsage);
    made.castShadow = true;
    made.receiveShadow = true;
    made.frustumCulled = false;
    made.count = 0;
    return made;
  };
  const mesh = instanced(shapes.gun);
  const books = instanced(shapes.book);

  const matrix = new Matrix4();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const tumble = new Quaternion();
  const axis = new Vector3();
  const euler = new Euler();
  const size = new Vector3(SIZE, SIZE, SIZE);
  const grown = new Matrix4().makeScale(1.2, 1.2, 1.2);

  return {
    shapes,
    meshes: [mesh, books],
    update(shown, history, held) {
      let count = 0;
      let read = 0;
      for (const hand of held) if (count < MOST) mesh.setMatrixAt(count++, matrix.multiplyMatrices(hand, grown));
      const { fight, time } = shown;
      for (const gun of fight.guns) {
        const from = history.guns.get(gun.id);
        const book = gun.kind === 'book';
        if ((from && time < from.since) || (book ? read : count) >= MOST) continue;
        const at = shown.guns.find((each) => each.id === gun.id)?.at ?? gun.at;
        const flat = euler.set(0, hash(gun.id, 5) * Math.PI * 2, book ? 0 : Math.PI / 2, 'YXZ');
        quaternion.setFromEuler(flat);
        position.set(...at);
        let grow = SIZE;
        if (gun.state === 'lie') position.y = at[1] - 0.05 + (book ? BOOK.high / 2 : 0.024) * SIZE;
        else {
          const age = time - (from?.since ?? 0);
          axis.set(0.3 + hash(gun.id, 1), hash(gun.id, 2) - 0.5, hash(gun.id, 3) - 0.5).normalize();
          quaternion.premultiply(tumble.setFromAxisAngle(axis, age * (8 + hash(gun.id, 4) * 4)));
          // Just out of the hand or about to be caught it would cover the picture.
          const near = Math.hypot(at[0] - shown.x, at[1] - (shown.eye ?? PLAYER.eye), at[2] - shown.z);
          grow *= Math.min(1, Math.max(0.3, (near - 0.2) / 2));
        }
        matrix.compose(position, quaternion, size.setScalar(grow));
        if (book) books.setMatrixAt(read++, matrix);
        else mesh.setMatrixAt(count++, matrix);
      }
      mesh.count = count;
      books.count = read;
      mesh.instanceMatrix.needsUpdate = true;
      books.instanceMatrix.needsUpdate = true;
    },
  };
}
