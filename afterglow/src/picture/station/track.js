import { Color, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Euler, Vector3, MeshStandardMaterial } from 'three';
import { PALETTE } from '../colours.js';
import { hash } from '../hash.js';

export const RAILS = [-4.92, -6.33];
const BED = -1.1;
export const RAIL_TOP = BED + 0.2;

export function buildTrack(kit) {
  kit.box('paint', -150, 150, -1.6, BED - 0.001, -7.7, -4, '#a5a7aa', 0.02);
  for (const z of RAILS) {
    kit.box('metal', -150, 150, BED + 0.07, BED + 0.1, z - 0.07, z + 0.07, '#565b62', 0.008);
    kit.box('metal', -150, 150, BED + 0.1, BED + 0.16, z - 0.014, z + 0.014, '#565b62', 0.004);
    kit.box('metal', -150, 150, BED + 0.155, RAIL_TOP, z - 0.035, z + 0.035, '#b9bfc6', 0.012);
  }
  for (let x = -60; x < 60; x += 0.62) {
    kit.box('paint', x, x + 0.24, BED - 0.02, BED + 0.072, -6.82, -4.43, '#8b8a87', 0.018);
    for (const z of RAILS) kit.box('metal', x + 0.04, x + 0.2, BED + 0.07, BED + 0.09, z - 0.13, z + 0.13, PALETTE.dark, 0.004);
  }

  kit.box('paint', -150, 150, BED, 0.22, -7.68, -7.42, PALETTE.wall, 0.02);
  kit.box('paint', -150, 150, 0.22, 0.3, -7.74, -7.37, PALETTE.white, 0.025);
  for (let x = -60; x <= 60; x += 2.5) kit.box('paint', x - 0.14, x + 0.14, BED, 0.215, -7.43, -7.39, PALETTE.cool, 0.012);
  for (const [from, to] of [[-150, -13.3], [13.3, 150]]) {
    kit.box('paint', from, to, -1.6, -0.75, -4, -3.82, PALETTE.wall, 0.03);
    kit.box('paint', from, to, -0.75, -0.66, -4.04, -3.78, PALETTE.white, 0.025);
  }
  for (let x = -140; x <= 140; x += 9) {
    if (Math.abs(x) < 16) continue;
    kit.box('paint', x - 0.6, x + 0.6, -10, -1.6, -7.2, -4.5, PALETTE.wall, 0.12);
    kit.box('paint', x - 0.8, x + 0.8, -2.1, -1.6, -7.9, -3.8, PALETTE.cool, 0.06);
  }

  for (let x = -40; x <= 44; x += 14) {
    kit.rod('metal', [x, -1.1, -7.92], [x, 4.6, -7.92], 0.065, PALETTE.grey, 10);
    kit.rod('metal', [x, 4.45, -7.92], [x, 4.45, -5.4], 0.035, PALETTE.grey, 6);
    kit.rod('metal', [x, 3.8, -7.92], [x, 4.45, -6.6], 0.02, PALETTE.grey, 6);
    for (const z of [-5.62, -6.9]) kit.box('paint', x - 0.04, x + 0.04, 4.3, 4.45, z - 0.04, z + 0.04, PALETTE.white, 0.02);
  }
  for (const z of [-5.62, -6.9]) kit.rod('paint', [-80, 4.3, z], [84, 4.3, z], 0.011, PALETTE.dark, 4);
  kit.rod('paint', [-80, 3.95, -7.92], [84, 3.95, -7.92], 0.014, PALETTE.dark, 4);

  for (const [x, top] of [[11.6, 2.5], [-15.5, 2.2]]) {
    kit.rod('metal', [x, -1.1, -7.2], [x, top, -7.2], 0.05, PALETTE.dark, 10);
    kit.box('satin', x - 0.13, x + 0.13, top, top + 0.55, -7.32, -7.08, PALETTE.dark, 0.05);
    kit.box('lamp', x - 0.06, x + 0.06, top + 0.32, top + 0.44, -7.078, -7.07, '#bff5ea', 0.02);
    kit.box('paint', x - 0.06, x + 0.06, top + 0.1, top + 0.22, -7.078, -7.07, '#39424a', 0.02);
  }
}

export function createBallast() {
  const COUNT = 7000;
  const material = new MeshStandardMaterial({ roughness: 1, flatShading: true });
  const stones = new InstancedMesh(new IcosahedronGeometry(1, 0), material, COUNT);
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const euler = new Euler();
  const size = new Vector3();
  const at = new Vector3();
  const shades = ['#b7b4ae', '#a19f9b', '#c4c2bd', '#8f8e8b'].map((hex) => new Color(hex));
  for (let i = 0; i < COUNT; i++) {
    const wide = 0.035 + hash(i, 1) * 0.04;
    at.set(-30 + hash(i, 2) * 60, BED + wide * 0.2, -7.4 + hash(i, 3) * 3.4);
    turn.setFromEuler(euler.set(hash(i, 4) * 6, hash(i, 5) * 6, hash(i, 6) * 6));
    stones.setMatrixAt(i, matrix.compose(at, turn, size.set(wide, wide * 0.6, wide * (0.7 + hash(i, 7) * 0.5))));
    stones.setColorAt(i, shades[Math.floor(hash(i, 8) * 4)]);
  }
  stones.receiveShadow = true;
  stones.name = 'ballast';
  return stones;
}
