import { CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, TorusGeometry, Vector3 } from 'three';
import { createKit } from '../build.js';
import { PALETTE } from '../colours.js';
import { booksMesh, createShelving } from './books.js';
import { ROOM } from './colours.js';
import { labelHolder } from './labels.js';

const TIERS = [0.1, 0.46, 0.82, 1.18, 1.54, 1.9];
const DEPTH = 0.23;
const PANEL = 0.04;
// Metres a block rolls for one radian of its hand wheel, as if geared down to its rollers.
const PER_RADIAN = 0.16;
const WHEEL = { y: 1.12, radius: 0.2 };
const RIM = '#6e7886';
const KICK = '#9aa2ae';
const Z = new Vector3(0, 0, 1);

export const wheelAngle = (shift) => -shift / PER_RADIAN;

// Where each block is and how its wheel stands, from world time alone.
export function stackPose(level, turnAt, time) {
  const since = turnAt !== null && time >= turnAt ? time - turnAt : 0;
  const closed = level.moving(0);
  return level.moving(since).map((box, i) => {
    const shift = box.min[0] - closed[i].min[0];
    return { shift, angle: wheelAngle(shift) };
  });
}

// The side of a block, which makes the wall of an aisle. `face` is its x and `out` the way it looks.
function side(kit, shelving, { min, max }, face, out) {
  const [z0, z1] = [min[2] + PANEL, max[2] - PANEL];
  const inner = face - out * DEPTH;
  const span = (a, b) => [Math.min(a, b), Math.max(a, b)];
  kit.box('paint', ...span(inner, inner - out * 0.02), 0.1, 2.46, z0, z1, ROOM.cool, 0);
  kit.box('paint', ...span(face - out * 0.03, inner), 0, 0.1, z0, z1, ROOM.shade, 0.006);
  for (const y of TIERS) {
    kit.box('satin', ...span(face, inner), y, y + 0.025, z0, z1, ROOM.lacquer, 0.005);
    shelving.row({ axis: 'z', from: z0 + 0.03, to: z1 - 0.03, y: y + 0.025, front: face - out * 0.012, out, most: 0.29 });
  }
  for (let i = 0; i <= 3; i++) {
    const z = z0 + ((z1 - z0 - 0.04) * i) / 3;
    kit.box('satin', ...span(face, inner), 0.1, 2.46, z, z + 0.04, ROOM.lacquer, 0.006);
  }
}

// The end of a block that one sees from the room. Nothing of it stands more than 4 cm before the box of the fight.
function front(kit, x0, x1, face) {
  const middle = (x0 + x1) / 2;
  kit.box('satin', x0 + 0.004, x1 - 0.004, 0.03, 2.47, face - PANEL, face, ROOM.lacquer, 0.012);
  kit.box('paint', x0 + 0.13, x1 - 0.13, 0.27, 2.32, face - 0.002, face + 0.005, ROOM.shade, 0.003);
  kit.box('satin', x0 + 0.165, x1 - 0.165, 0.305, 2.285, face, face + 0.009, ROOM.lacquer, 0.004);
  kit.box('satin', x0 + 0.165, x1 - 0.165, 2.02, 2.07, face + 0.008, face + 0.013, ROOM.tintDeep, 0.002);
  kit.box('paint', x0 + 0.02, x1 - 0.02, 0.03, 0.19, face, face + 0.011, KICK, 0.004);
  for (let i = -3; i <= 3; i++) kit.box('paint', middle + i * 0.07 - 0.018, middle + i * 0.07 + 0.018, 0.07, 0.15, face + 0.009, face + 0.013, PALETTE.dark, 0);
  labelHolder(kit, 'z', face + 0.009, 1, middle, 1.65, 0.38, 0.2);
  kit.put('metal', new CylinderGeometry(0.085, 0.085, 0.008, 28), PALETTE.grey, { position: [middle, WHEEL.y, face + 0.012], rotation: [Math.PI / 2, 0, 0] });
  // The black rubber lips, where one block meets the next.
  for (const [a, b] of [[x0, x0 + 0.018], [x1 - 0.018, x1]]) kit.box('paint', a, b, 0.01, 2.475, face - 0.004, face + 0.02, PALETTE.black, 0.003);
}

function wheelGeometry() {
  const kit = createKit();
  const { radius } = WHEEL;
  const flat = [Math.PI / 2, 0, 0];
  kit.put('satin', new TorusGeometry(radius, 0.017, 8, 40), RIM, { position: [0, 0, 0.019] });
  kit.put('satin', new CylinderGeometry(0.047, 0.052, 0.028, 20), ROOM.tintDeep, { position: [0, 0, 0.022], rotation: flat });
  kit.put('satin', new CylinderGeometry(0.016, 0.016, 0.008, 10), ROOM.lacquer, { position: [0, 0, 0.036], rotation: flat });
  for (let i = 0; i < 3; i++) {
    const angle = Math.PI / 2 + (i * Math.PI * 2) / 3;
    const end = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    kit.rod('satin', [0, 0, 0.019], [...end, 0.019], 0.014, RIM, 10);
    kit.put('satin', new CylinderGeometry(0.028, 0.028, 0.026, 14), ROOM.tintDeep, { position: [...end, 0.027], rotation: flat });
  }
  return kit.geometry('satin');
}

function block(box, i, count, materials) {
  const { min, max } = box;
  const kit = createKit();
  const shelving = createShelving(700 + i);
  const [x0, x1] = [min[0], max[0]];
  const [z0, z1] = [min[2], max[2]];
  if (i > 0) side(kit, shelving, box, x0, -1);
  if (i < count - 1) side(kit, shelving, box, x1, 1);
  const core = [i > 0 ? x0 + DEPTH + 0.02 : x0, i < count - 1 ? x1 - DEPTH - 0.02 : x1];
  kit.box('paint', ...core, 0.02, 2.44, z0 + PANEL, z1 - PANEL, ROOM.cool, 0);
  kit.box('satin', x0, x1, 2.46, max[1], z0, z1, ROOM.lacquer, 0.008);
  front(kit, x0, x1, z1);
  // The back looks into the corridor and has no wheel.
  kit.box('satin', x0 + 0.004, x1 - 0.004, 0.03, 2.47, z0, z0 + PANEL, ROOM.lacquer, 0.012);
  for (const x of [x0, x1 - 0.012]) kit.box('paint', x, x + 0.012, 0.01, 2.47, z0 - 0.004, z0 + 0.002, PALETTE.black, 0.002);
  const group = new Group();
  group.add(...kit.meshes(materials));
  group.add(booksMesh(shelving.list));
  return group;
}

export function createStacks(level, materials) {
  const closed = level.moving(0);
  const group = new Group();
  const blocks = closed.map((box, i) => block(box, i, closed.length, materials));
  const wheels = new InstancedMesh(wheelGeometry(), materials.satin, closed.length);
  wheels.instanceMatrix.setUsage(DynamicDrawUsage);
  wheels.frustumCulled = false;
  wheels.castShadow = true;
  wheels.receiveShadow = true;
  wheels.name = 'wheels';
  group.add(...blocks, wheels);
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const at = new Vector3();
  const one = new Vector3(1, 1, 1);
  const place = (poses) => {
    poses.forEach(({ shift, angle }, i) => {
      blocks[i].position.x = shift;
      at.set((closed[i].min[0] + closed[i].max[0]) / 2 + shift, WHEEL.y, closed[i].max[2]);
      wheels.setMatrixAt(i, matrix.compose(at, quaternion.setFromAxisAngle(Z, angle), one));
    });
    wheels.instanceMatrix.needsUpdate = true;
  };
  place(stackPose(level, null, 0));
  return {
    group,
    update(fight, time) {
      place(stackPose(level, fight.turnAt, time));
    },
  };
}

export function buildRails(kit) {
  for (const z of [-6.2, -4]) {
    for (const off of [-0.07, 0.07]) kit.box('metal', -9, 9, 0, 0.012, z + off - 0.018, z + off + 0.018, '#8d949e', 0.004);
    kit.box('paint', -9, 9, -0.004, 0.003, z - 0.052, z + 0.052, PALETTE.dark, 0);
  }
}
