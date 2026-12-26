import { BufferAttribute, DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, TorusGeometry, CylinderGeometry, Vector3 } from 'three';
import { chamferBox, colourOf } from '../build.js';
import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';

// On the wall above the stacks, which faces the room.
export const CLOCK = { at: [0, 3.85, -3.4], radius: 0.55 };
// Seconds after twelve when a fight begins: two minutes short of noon.
const START = -118;
const FACE = '#f8f7f2';
const Z = new Vector3(0, 0, 1);

// Angles clockwise from twelve. The second hand and with it the others jump once in each second of world time.
export function clockHands(time) {
  const seconds = START + Math.floor(time);
  const turn = (period) => ((((seconds % period) + period) % period) / period) * Math.PI * 2;
  return { hour: turn(43200), minute: turn(3600), second: turn(60) };
}

export function buildClock(kit) {
  const [x, y, z] = CLOCK.at;
  const r = CLOCK.radius;
  const flat = [Math.PI / 2, 0, 0];
  kit.put('satin', new CylinderGeometry(r, r, 0.016, 64), FACE, { position: [x, y, z + 0.008], rotation: flat });
  kit.put('metal', new TorusGeometry(r, 0.022, 10, 64), PALETTE.grey, { position: [x, y, z + 0.018] });
  for (let i = 0; i < 60; i++) {
    const angle = (i / 60) * Math.PI * 2;
    const hour = i % 5 === 0;
    const out = r - (hour ? 0.09 : 0.06);
    kit.slab('paint', [x + Math.sin(angle) * out, y + Math.cos(angle) * out, z + 0.017], [hour ? 0.022 : 0.008, hour ? 0.085 : 0.028, 0.002], '#4c5563', [0, 0, -angle], 0);
  }
}

const HANDS = [
  { name: 'hour', long: 0.29, tail: 0.06, wide: 0.042, out: 0.022, colour: '#4c5563' },
  { name: 'minute', long: 0.44, tail: 0.07, wide: 0.028, out: 0.026, colour: '#4c5563' },
  { name: 'second', long: 0.47, tail: 0.12, wide: 0.009, out: 0.03, colour: ROOM.tintDeep },
];

export function createHands(materials) {
  const geometry = chamferBox(1, 1, 1, 0);
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3));
  const mesh = new InstancedMesh(geometry, materials.satin, HANDS.length);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.name = 'hands';
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const at = new Vector3();
  const size = new Vector3();
  HANDS.forEach((hand, i) => mesh.setColorAt(i, colourOf(hand.colour)));
  const update = (time) => {
    const angles = clockHands(time);
    HANDS.forEach(({ name, long, tail, wide, out }, i) => {
      const angle = angles[name];
      const middle = (long - tail) / 2;
      at.set(CLOCK.at[0] + Math.sin(angle) * middle, CLOCK.at[1] + Math.cos(angle) * middle, CLOCK.at[2] + out);
      mesh.setMatrixAt(i, matrix.compose(at, quaternion.setFromAxisAngle(Z, -angle), size.set(wide, long + tail, 0.004)));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { mesh, update };
}
