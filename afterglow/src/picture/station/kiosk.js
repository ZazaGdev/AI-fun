import { CylinderGeometry } from 'three';
import { PALETTE } from '../colours.js';
import { hash } from '../hash.js';

const PAPER = ['#f2f1ec', '#dfe3e8', '#e8e4da', '#cfe3de'];

function sheet(kit, n, face, along, y, wide, high) {
  const at = (out, up, across) => face(along + across, y + up, out);
  const box = (out, u0, u1, v0, v1, hex) => {
    const a = at(out, v0, u0);
    const b = at(out + 0.006, v1, u1);
    kit.box('paint', Math.min(a[0], b[0]), Math.max(a[0], b[0]), a[1], b[1], Math.min(a[2], b[2]), Math.max(a[2], b[2]), hex, 0.002);
  };
  box(0.008, -wide / 2, wide / 2, 0, high, PAPER[Math.floor(hash(n, 3) * PAPER.length)]);
  box(0.014, -wide * 0.38, wide * 0.38, high * 0.74, high * 0.88, hash(n, 5) < 0.5 ? PALETTE.dark : PALETTE.tintDeep);
  for (let i = 0; i < 4; i++) box(0.014, -wide * 0.38, wide * (0.1 + hash(n, 9 + i) * 0.28), high * (0.14 + i * 0.13), high * (0.18 + i * 0.13), PALETTE.grey);
}

function cup(kit, x, y, z) {
  kit.turned('paint', x, z, [[0, y], [0.03, y], [0.041, y + 0.11], [0.036, y + 0.11], [0.028, y + 0.02], [0, y + 0.02]], '#f6f5f1', 14);
  kit.turned('satin', x, z, [[0.035, y + 0.042], [0.039, y + 0.08]], PALETTE.tintDeep, 14);
}

export function buildKiosk(kit) {
  kit.box('paint', -7, -4, 0, 0.16, -0.7, 1.1, PALETTE.dark, 0.012);
  kit.box('paint', -6.96, -4.04, 0.16, 2.34, -0.66, 1.06, PALETTE.wall, 0.02);
  for (const [x, z] of [[-6.95, -0.65], [-6.95, 1.05], [-4.05, -0.65], [-4.05, 1.05]]) kit.box('paint', x - 0.05, x + 0.05, 0.16, 2.34, z - 0.05, z + 0.05, PALETTE.white, 0.022);
  kit.box('paint', -7.02, -3.98, 2.34, 2.44, -0.72, 1.12, PALETTE.white, 0.02);
  kit.box('paint', -6.98, -4.02, 2.44, 2.5, -0.68, 1.08, PALETTE.cool, 0.02);
  kit.box('satin', -7.03, -3.97, 2.19, 2.3, -0.73, 1.13, PALETTE.tint, 0.008);

  kit.box('screen', -6.66, -4.34, 1.06, 2.1, 1.062, 1.068, '#2b333c', 0);
  for (const y of [1.34, 1.62]) kit.box('paint', -6.64, -4.36, y, y + 0.025, 1.066, 1.092, PALETTE.cool, 0.004);
  for (let i = 0; i < 15; i++) {
    const x = -6.57 + i * 0.152;
    const high = 0.13 + hash(i, 21) * 0.09;
    kit.box('paint', x, x + 0.11, 1.37, 1.37 + high, 1.07, 1.084, PAPER[i % PAPER.length], 0.006);
    kit.box('paint', x + 0.015, x + 0.095, 1.37 + high * 0.55, 1.37 + high * 0.7, 1.084, 1.088, i % 3 ? PALETTE.grey : PALETTE.tintDeep, 0.002);
  }
  for (let y = 1.76; y < 2.08; y += 0.055) kit.box('paint', -6.68, -4.32, y, y + 0.048, 1.07, 1.096, PALETTE.cool, 0.012);
  kit.box('metal', -6.68, -4.32, 1.735, 1.765, 1.07, 1.1, PALETTE.dark, 0.006);
  for (const x of [-6.71, -4.29]) kit.box('paint', x - 0.04, x + 0.04, 1.04, 2.14, 1.05, 1.1, PALETTE.white, 0.014);
  kit.box('paint', -6.75, -4.25, 2.1, 2.16, 1.05, 1.1, PALETTE.white, 0.014);

  kit.box('satin', -6.8, -4.2, 0.95, 1.05, 1.06, 1.35, PALETTE.grey, 0.018);
  for (const x of [-6.6, -5.5, -4.4]) kit.box('metal', x - 0.015, x + 0.015, 0.78, 0.95, 1.06, 1.2, PALETTE.dark, 0.006);
  for (const [x, z] of [[-4.42, 1.2], [-4.54, 1.27], [-4.64, 1.18], [-6.05, 1.24]]) cup(kit, x, 1.05, z);
  for (let i = 0; i < 6; i++) kit.slab('paint', [-6.52 + hash(i, 4) * 0.015, 1.058 + i * 0.012, 1.22], [0.25, 0.01, 0.17], PAPER[i % 3], [0, (hash(i, 8) - 0.5) * 0.14, 0], 0.002);
  for (let x = -6.78; x < -4.2; x += 0.3) kit.box('paint', x, x + 0.27, 0.22, 0.9, 1.06, 1.078, PALETTE.white, 0.008);

  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5; i++) {
      sheet(kit, row * 7 + i, (along, y, out) => [-6.96 - out, y, along], -0.4 + i * 0.3, 0.42 + row * 0.5, 0.24, 0.36);
    }
    kit.box('metal', -7.03, -6.96, 0.4 + row * 0.5, 0.43 + row * 0.5, -0.56, 0.96, PALETTE.grey, 0.006);
  }
  kit.box('metal', -4.06, -4.01, 0.62, 1.96, -0.34, 0.74, PALETTE.dark, 0.014);
  kit.box('paint', -4.02, -3.995, 0.68, 1.9, -0.28, 0.68, PALETTE.white, 0.006);
  for (let i = 0; i < 5; i++) kit.box('paint', -4, -3.99, 1.0 + i * 0.13, 1.06 + i * 0.13, -0.18 + i * 0.07, 0.56 - i * 0.02, i === 4 ? PALETTE.tintDeep : PALETTE.tint, 0.002);
  kit.turned('paint', -5.5, -0.685, [[0, 1.6], [0.02, 1.6]], PALETTE.grey, 8);
  kit.box('paint', -5.95, -5.05, 0.18, 2.06, -0.69, -0.655, PALETTE.white, 0.008);
  kit.box('metal', -5.22, -5.14, 1.0, 1.16, -0.715, -0.69, PALETTE.dark, 0.01);
  for (let y = 0.32; y < 0.62; y += 0.06) kit.box('paint', -5.75, -5.25, y, y + 0.025, -0.7, -0.68, PALETTE.grey, 0.006);

  for (let i = 0; i < 10; i++) {
    const x = -6.85 + i * 0.27;
    kit.slab(i % 2 ? 'satin' : 'paint', [x + 0.135, 2.2, 1.4], [0.268, 0.022, 0.64], i % 2 ? PALETTE.tintDeep : '#f4f3ef', [0.24, 0, 0], 0.006);
    kit.box(i % 2 ? 'satin' : 'paint', x + 0.008, x + 0.262, 2.03, 2.13, 1.695, 1.712, i % 2 ? PALETTE.tintDeep : '#f4f3ef', 0.007);
  }
  for (const x of [-6.82, -4.18]) kit.rod('metal', [x, 1.9, 1.08], [x, 2.12, 1.66], 0.012, PALETTE.grey, 6);

  kit.rod('metal', [-5.5, 2.5, 0.9], [-5.5, 2.66, 0.9], 0.025, PALETTE.grey, 8);
  kit.put('paint', new CylinderGeometry(0.24, 0.24, 0.05, 32), PALETTE.white, { position: [-5.5, 2.9, 0.9], rotation: [Math.PI / 2, 0, 0] });
  kit.box('paint', -5.6, -5.43, 2.8, 2.95, 0.925, 0.945, PALETTE.dark, 0.012);
  kit.box('paint', -5.43, -5.37, 2.84, 2.91, 0.925, 0.945, PALETTE.dark, 0.012);
  for (const x of [-5.55, -5.49]) kit.box('paint', x, x + 0.022, 2.975, 3.06, 0.925, 0.945, PALETTE.tintDeep, 0.008);
}
