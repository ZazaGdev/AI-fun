import { CylinderGeometry } from 'three';
import { PALETTE } from '../colours.js';
import { hash } from '../hash.js';

// A bench is measured along itself (u) and across (v), so that the turned one is the same model.
function bench(kit, x, z, turned) {
  const box = (key, u0, u1, y0, y1, v0, v1, hex, bevel = 0.01) => {
    if (turned) kit.box(key, x + v0, x + v1, y0, y1, z + u0, z + u1, hex, bevel);
    else kit.box(key, x + u0, x + u1, y0, y1, z + v0, z + v1, hex, bevel);
  };
  for (const u of [-1.175, 0, 1.175]) box('metal', u - 0.025, u + 0.025, 0, 1.35, -0.055, 0.055, PALETTE.dark, 0.012);
  box('metal', -1.2, 1.2, 1.31, 1.35, -0.055, 0.055, PALETTE.grey, 0.018);
  box('paint', -1.15, 1.15, 0.5, 1.29, -0.028, 0.028, PALETTE.wall, 0.006);
  box('paint', -1.15, 1.15, 0.06, 0.4, -0.04, 0.04, PALETTE.cool, 0.006);
  for (const side of [-1, 1]) {
    const v = (a, b) => [Math.min(side * a, side * b), Math.max(side * a, side * b)];
    for (let y = 0.62; y < 1.25; y += 0.092) box('paint', -1.14, -0.03, y, y + 0.072, ...v(0.028, 0.05), PALETTE.white);
    box('satin', 0.12, 1.06, 0.66, 1.2, ...v(0.028, 0.044), PALETTE.tint, 0.012);
    for (let i = 0; i < 5; i++) {
      const u = 0.2 + hash(i, side + 5) * 0.3;
      box('paint', u, u + 0.2 + hash(i, side + 9) * 0.34, 0.74 + i * 0.082, 0.765 + i * 0.082, ...v(0.043, 0.048), i === 4 ? PALETTE.dark : PALETTE.white, 0.002);
    }
    box('paint', -1.17, 1.17, 0, 0.06, ...v(0.09, 0.4), PALETTE.dark, 0.008);
    box('paint', -1.17, 1.17, 0.06, 0.34, ...v(0.06, 0.4), PALETTE.grey, 0.012);
    for (let y = 0.09; y < 0.3; y += 0.07) box('paint', -1.19, 1.19, y, y + 0.052, ...v(0.4, 0.43), PALETTE.white, 0.012);
    for (let i = 0; i < 4; i++) {
      const near = 0.055 + i * 0.1;
      box('paint', -1.2, 1.2, 0.385, 0.45, ...v(near, near + 0.085), PALETTE.white, 0.022);
    }
    box('paint', -1.18, 1.18, 0.34, 0.386, ...v(0.07, 0.43), PALETTE.cool, 0.006);
    for (const u of [-1.17, -0.4, 0.4, 1.17]) {
      box('metal', u - 0.02, u + 0.02, 0.45, 0.62, ...v(0.34, 0.38), PALETTE.dark, 0.012);
      box('metal', u - 0.028, u + 0.028, 0.6, 0.645, ...v(0.05, 0.4), PALETTE.grey, 0.018);
    }
  }
}

function machine(kit, x, z, front) {
  const box = (key, u0, u1, y0, y1, d0, d1, hex, bevel = 0.008) => kit.box(key, x + u0, x + u1, y0, y1, z + Math.min(front * d0, front * d1), z + Math.max(front * d0, front * d1), hex, bevel);
  box('paint', -0.39, 0.39, 0, 0.12, -0.29, 0.29, PALETTE.dark, 0.02);
  box('satin', -0.4, 0.4, 0.12, 1.9, -0.3, 0.27, PALETTE.white, 0.055);
  box('satin', -0.41, 0.41, 1.62, 1.84, -0.31, 0.29, PALETTE.tintDeep, 0.02);
  for (let i = 0; i < 3; i++) box('paint', -0.2 + i * 0.12, -0.12 + i * 0.12, 1.71, 1.75, 0.29, 0.296, '#f4f3ef', 0.002);
  box('paint', 0.19, 0.23, 1.69, 1.77, 0.29, 0.296, '#f4f3ef', 0.002);
  box('metal', -0.34, 0.34, 0.66, 1.56, 0.262, 0.282, PALETTE.grey, 0.012);
  box('screen', -0.28, 0.1, 1.1, 1.46, 0.28, 0.288, '#24414a', 0.004);
  for (let i = 0; i < 4; i++) box('lamp', -0.25, -0.25 + 0.12 + hash(i, 31) * 0.18, 1.38 - i * 0.065, 1.405 - i * 0.065, 0.288, 0.29, i ? '#7fb8c4' : '#e8fbf8', 0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) box('paint', 0.155 + c * 0.055, 0.195 + c * 0.055, 1.36 - r * 0.06, 1.4 - r * 0.06, 0.282, 0.297, PALETTE.dark, 0.008);
  box('paint', 0.16, 0.3, 1.02, 1.045, 0.282, 0.296, PALETTE.black, 0.003);
  box('satin', -0.24, -0.02, 0.92, 0.99, 0.282, 0.296, PALETTE.dark, 0.008);
  box('paint', -0.24, 0.24, 0.72, 0.82, 0.282, 0.292, PALETTE.black, 0.004);
  box('metal', -0.25, 0.25, 0.7, 0.73, 0.27, 0.3, PALETTE.grey, 0.01);
  for (let y = 0.26; y < 0.55; y += 0.055) box('paint', -0.26, 0.26, y, y + 0.022, 0.265, 0.278, PALETTE.cool, 0.004);
}

const PARCELS = ['#d9d5cb', '#cfc9bd', '#e6e4de', '#bfc8cc', '#c9d8d4'];

function parcel(kit, n, x0, x1, y0, y1, z0, z1) {
  kit.box('paint', x0 + 0.008, x1 - 0.008, y0, y1 - 0.008, z0 + 0.008, z1 - 0.008, PARCELS[n % PARCELS.length], 0.018);
  const middle = (x0 + x1) / 2 + (hash(n, 2) - 0.5) * 0.1;
  kit.box('satin', middle - 0.035, middle + 0.035, y1 - 0.01, y1 - 0.004, z0 + 0.005, z1 - 0.005, PALETTE.grey, 0.002);
  kit.box('satin', middle - 0.035, middle + 0.035, y0 + (y1 - y0) * 0.55, y1 - 0.006, z1 - 0.01, z1 - 0.004, PALETTE.grey, 0.002);
  const label = x0 + 0.07 + hash(n, 4) * (x1 - x0 - 0.3);
  kit.box('paint', label, label + 0.16, y0 + 0.07, y0 + 0.17, z1 - 0.01, z1 - 0.004, '#f6f5f1', 0.002);
  for (let i = 0; i < 3; i++) kit.box('paint', label + 0.02, label + 0.09 + hash(n, 6 + i) * 0.05, y0 + 0.09 + i * 0.024, y0 + 0.098 + i * 0.024, z1 - 0.005, z1 - 0.002, PALETTE.dark, 0);
}

function trolley(kit) {
  const [x0, x1, z0, z1] = [-11.1, -9.7, -1.8, -1];
  kit.box('metal', x0, x1, 0.19, 0.27, z0, z1, PALETTE.dark, 0.018);
  for (const x of [x0 + 0.17, x1 - 0.17]) {
    for (const z of [z0 + 0.05, z1 - 0.05]) {
      kit.put('paint', new CylinderGeometry(0.095, 0.095, 0.06, 18), PALETTE.black, { position: [x, 0.095, z], rotation: [Math.PI / 2, 0, 0] });
      kit.put('metal', new CylinderGeometry(0.035, 0.035, 0.07, 10), PALETTE.grey, { position: [x, 0.095, z], rotation: [Math.PI / 2, 0, 0] });
      kit.box('metal', x - 0.04, x + 0.04, 0.1, 0.2, z - 0.045, z + 0.045, PALETTE.grey, 0.008);
    }
  }
  for (const z of [z0 + 0.03, z1 - 0.03]) kit.rod('metal', [x0 + 0.03, 0.27, z], [x0 + 0.03, 1.08, z], 0.022, PALETTE.grey);
  kit.rod('metal', [x0 + 0.03, 1.08, z0 + 0.03], [x0 + 0.03, 1.08, z1 - 0.03], 0.022, PALETTE.grey);
  parcel(kit, 1, x0 + 0.07, x0 + 0.72, 0.27, 0.74, z0, z1);
  parcel(kit, 2, x0 + 0.73, x1, 0.27, 0.62, z0, z0 + 0.42);
  parcel(kit, 3, x0 + 0.73, x1, 0.27, 0.66, z0 + 0.43, z1);
  parcel(kit, 4, x0 + 0.09, x0 + 0.58, 0.74, 1.1, z0 + 0.02, z0 + 0.47);
  parcel(kit, 5, x0 + 0.6, x1 - 0.06, 0.66, 1.02, z0 + 0.3, z1);
  parcel(kit, 6, x0 + 0.1, x0 + 0.58, 0.74, 0.98, z0 + 0.48, z1);
}

export function buildFurniture(kit) {
  bench(kit, 0, -1.4, false);
  bench(kit, 1.2, 1.8, true);
  machine(kit, -12.4, -2.4, 1);
  machine(kit, 7.6, 3.7, -1);
  trolley(kit);
}
