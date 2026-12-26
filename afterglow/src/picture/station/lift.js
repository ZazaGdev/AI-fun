import { PALETTE } from '../colours.js';

// The shaft is glass in a frame, but its core is closed: the fight lets nobody see through it.
export function buildLift(kit) {
  const [x0, x1, z0, z1] = [4.8, 6.8, -0.6, 1.4];
  const sides = [
    { at: (u, out) => [u, z1 - out], alongX: true },
    { at: (u, out) => [u, z0 + out], alongX: true },
    { at: (u, out) => [x0 + out, u], alongX: false },
    { at: (u, out) => [x1 - out, u], alongX: false },
  ];
  const onSide = (side, key, u0, u1, y0, y1, outFrom, outTo, hex, bevel = 0.006) => {
    const a = side.at(u0, outFrom);
    const b = side.at(u1, outTo);
    kit.box(key, Math.min(a[0], b[0]), Math.max(a[0], b[0]), y0, y1, Math.min(a[1], b[1]), Math.max(a[1], b[1]), hex, bevel);
  };

  kit.box('paint', x0, x1, 0, 0.14, z0, z1, PALETTE.dark, 0.015);
  for (const x of [x0 + 0.07, x1 - 0.07]) {
    for (const z of [z0 + 0.07, z1 - 0.07]) kit.box('satin', x - 0.07, x + 0.07, 0.14, 4.2, z - 0.07, z + 0.07, PALETTE.white, 0.022);
  }
  for (const [y0, y1, hex] of [[2.34, 2.58, PALETTE.white], [3.98, 4.2, PALETTE.white]]) kit.box('paint', x0 + 0.005, x1 - 0.005, y0, y1, z0 + 0.005, z1 - 0.005, hex, 0.015);
  kit.box('paint', x0 + 0.22, x1 - 0.22, 0.14, 2.34, z0 + 0.22, z1 - 0.22, '#69727e', 0.008);
  kit.box('paint', x0 + 0.34, x1 - 0.34, 2.58, 3.98, z0 + 0.34, z1 - 0.34, '#59626e', 0.008);
  for (let y = 0.5; y < 2.2; y += 0.56) kit.box('metal', x0 + 0.2, x1 - 0.2, y, y + 0.025, z0 + 0.2, z1 - 0.2, PALETTE.grey, 0.006);
  kit.box('lamp', x0 + 0.3, x1 - 0.3, 2.22, 2.25, z0 + 0.205, z1 - 0.205, '#eef7f4', 0.004);

  sides.forEach((side, n) => {
    const [from, to] = side.alongX ? [x0 + 0.14, x1 - 0.14] : [z0 + 0.14, z1 - 0.14];
    const middle = (from + to) / 2;
    onSide(side, 'glass', from, to, 0.16, 2.33, 0.032, 0.04, '#c8e2ea', 0);
    onSide(side, 'glass', from, to, 2.6, 3.96, 0.032, 0.04, '#c8e2ea', 0);
    for (const y of [3.25, 3.3]) onSide(side, 'metal', from, to, y, y + 0.02, 0.02, 0.05, PALETTE.grey);
    for (const u of [middle - 0.32, middle + 0.32]) onSide(side, 'metal', u - 0.012, u + 0.012, 2.58, 3.98, 0.24, 0.28, PALETTE.dark);
    onSide(side, 'paint', middle - 0.3, middle + 0.3, 2.9 + n * 0.1, 3.3 + n * 0.1, 0.24, 0.3, PALETTE.grey, 0.02);

    if (n === 0) {
      for (const u of [from, middle, to]) onSide(side, 'metal', u - 0.028, u + 0.028, 0.14, 2.34, 0, 0.05, PALETTE.grey, 0.01);
      onSide(side, 'metal', from, to, 0.14, 0.24, 0, 0.05, PALETTE.grey);
      onSide(side, 'metal', from, to, 2.24, 2.34, 0, 0.05, PALETTE.grey);
      for (const u of [middle - 0.1, middle + 0.06]) onSide(side, 'metal', u, u + 0.04, 0.85, 1.45, 0.004, 0.03, PALETTE.dark);
      onSide(side, 'satin', from + 0.02, from + 0.14, 1.0, 1.32, 0, 0.022, PALETTE.dark, 0.008);
      for (const y of [1.1, 1.21]) onSide(side, 'lamp', from + 0.055, from + 0.105, y, y + 0.05, -0.004, 0.004, '#dff4ef');
    } else {
      for (const u of [middle - 0.4, middle + 0.4]) onSide(side, 'metal', u - 0.018, u + 0.018, 0.14, 2.34, 0.01, 0.05, PALETTE.grey);
      onSide(side, 'metal', from, to, 1.02, 1.07, 0.06, 0.1, PALETTE.grey, 0.02);
    }
  });

  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 4; k++) {
      const wide = 0.04 + k * 0.05;
      kit.box('paint', 5.62 - wide / 2, 5.62 + wide / 2, 2.52 - (k + 1) * 0.027, 2.52 - k * 0.027, z1 - 0.004, z1 + 0.004, PALETTE.dark, 0);
      kit.box('paint', 5.98 - wide / 2, 5.98 + wide / 2, 2.4 + k * 0.027, 2.4 + (k + 1) * 0.027, z1 - 0.004, z1 + 0.004, PALETTE.dark, 0);
    }
  }
  kit.box('satin', x0 - 0.015, x1 + 0.015, 2.34, 2.38, z0 - 0.015, z1 + 0.015, PALETTE.tintDeep, 0.008);
}
