import { Path } from 'three/webgpu';
import { batch, boxAt, box, cylinder, extrude, lathe, polygon, ribbon, roundedHole, roundedShape, sheet } from './kit.js';
import { CASE, PILLAR, PORTS, RIGHT_VENTS, TOP_MESH, TRAY, TRAY_SLOTS, FANS } from './sizes.js';

const { x: X, y: Y, z: Z, glass, glassBottom: low, roof, floor } = CASE;
const UP = -Math.PI / 2;

// A plate of the rear panel is drawn in (z, y) and stood across the case.
const across = (geometry, x) => geometry.rotateY(UP).translate(x, 0, 0);

const hexagon = (x, y, r) => polygon(Array.from({ length: 6 }, (_, k) => {
  const a = (-k * Math.PI) / 3;
  return [x + r * Math.cos(a), y + r * Math.sin(a)];
}), Path);

function hexField(z0, z1, y0, y1, keep = () => true, r = 5.4, gap = 1.7) {
  const holes = [];
  const stepZ = 1.5 * r + gap;
  const stepY = Math.sqrt(3) * r + gap;
  for (let i = 0, z = z0 + r; z <= z1 - r; i++, z += stepZ) {
    for (let y = y0 + r + (i % 2) * (stepY / 2); y <= y1 - r; y += stepY) if (keep(z, y)) holes.push(hexagon(z, y, r));
  }
  return holes;
}

function rearPanel(b) {
  const plate = roundedShape(-Z + 3, low, Z - 7, roof, 1);
  const [, fanY, fanZ] = FANS.rear;
  plate.holes.push(
    ...hexField(-34, 138, 188, 234),
    ...hexField(fanZ - 56, fanZ + 56, fanY - 56, fanY + 56, (z, y) => Math.hypot(z - fanZ, y - fanY) < 54),
    ...hexField(24, 120, 8, 30),
    ...hexField(114, 139, -208, -4),
    ...[[-36, 150], [142.5, 150], [-36, 36], [142.5, 36]].map(([z, y]) => roundedHole(z - 2.2, y - 9, z + 2.2, y + 9, 2)),
    roundedHole(-34, 34, 6, 182, 2),
    roundedHole(-147, -230, -63, -86, 3),
  );
  for (let k = 0; k < 7; k++) plate.holes.push(roundedHole(-24, -24 - k * 20.3, 100, -10 - k * 20.3, 1));
  b.add('steel', across(extrude(plate, 2.5, 0.4, 4), -X + 1.25));
  for (let k = 0; k < 7; k++) {
    const y = -17 - k * 20.3;
    const bracket = roundedShape(-23.2, y - 6.4, 99, y + 6.4, 1);
    for (let i = 0; i < 9; i++) bracket.holes.push(roundedHole(-12 + i * 12, y - 3, -5 + i * 12, y + 3, 2));
    b.add('nickel', across(extrude(bracket, 1.2, 0.2, 3), -X + 1.6));
    b.screw([-X + 3.4, y, 103.5], [1, 0, 0], 2.8);
  }
  for (const [y, z] of [[232, -142], [232, 140], [-60, -142], [-228, 140], [0, -142], [182, 40]]) b.screw([-X, y, z], [-1, 0, 0], 3.4);
}

function tray(b) {
  const plate = roundedShape(-X + 2.5, floor, TRAY.to, roof - 1, 1);
  for (const [a, c, d, e] of Object.values(TRAY_SLOTS)) {
    plate.holes.push(roundedHole(a, c, d, e, 7));
    const grommet = roundedShape(a - 3, c - 3, d + 3, e + 3, 10);
    grommet.holes.push(roundedHole(a + 1.5, c + 1.5, d - 1.5, e - 1.5, 6));
    b.add('rubber', extrude(grommet, 2.6, 0.9, 6), { at: [0, 0, TRAY.z + 0.6] });
  }
  for (let y = -200; y <= 220; y += 60) for (const x of [-244, 74]) b.screw([x, y, TRAY.z], [0, 0, 1], 2.6);
  b.add('steel', extrude(plate, 1, 0.2, 6), { at: [0, 0, TRAY.z - 0.5] });
}

function frame(materials) {
  const b = batch(materials);
  b.add('matte', boxAt(-X + 6, low, -Z + 3, X - 14, floor, Z - glass, 1));
  // Slots in the floor under the bottom fans and the shelf beside them.
  for (let i = 0; i < 9; i++) {
    b.add('slot', box(5, 0.6, 30, 0.2), { at: [-228 + i * 13, floor + 0.1, -92] });
    b.add('slot', box(14, 0.6, 3.4, 0.2), { at: [232, floor + 0.1, -70 + i * 22] });
  }
  for (const s of [1, -1]) {
    b.add('steel', boxAt(-X, low - 10, s > 0 ? Z - 12 : -Z, X, low - 0.2, s > 0 ? Z : -Z + 12, 4));
    b.add('steel', boxAt(s > 0 ? X - 12 : -X, low - 10, -Z + 12, s > 0 ? X : -X + 12, low - 0.2, Z - 12, 2.5));
  }
  b.add('matte', boxAt(-X + 12, low - 7, -Z + 12, X - 26, low - 1, Z - 12, 1));
  // The lip that holds the glass, a thin bright line along the foot of each pane.
  b.add('gloss', boxAt(-X, low - 1.4, Z - 3, X, low, Z + 0.2, 0.5));
  b.add('gloss', boxAt(X - 3, low - 1.4, PILLAR.to, X + 0.2, low, Z, 0.5));

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = polygon([[-27, 9], [27, 9], [21, -9], [-21, -9]]);
      b.add('plastic', extrude(foot, 40, 2.5), { at: [sx * 228, -Y + 9.5, sz * 130] });
      b.add('rubber', box(34, 1.6, 30, 0.6), { at: [sx * 228, -Y + 0.9, sz * 130] });
    }
  }

  rearPanel(b);
  tray(b);

  for (const [y0, y1] of [[214, 222], [floor, -219]]) b.add('steel', boxAt(TRAY.to, y0, -104, 228, y1, -101, 0.8));
  b.add('steel', boxAt(TRAY.to, floor, -101, 228, floor + 3, TRAY.z - 1, 0.8));
  for (let i = 0; i < 6; i++) b.add('slot', boxAt(94 + i * 22, floor + 2.6, -66, 106 + i * 22, floor + 3.3, -61, 0.2));
  for (const x of [88, 220]) for (const y of [218, -225]) b.screw([x, y, -101], [0, 0, 1], 3);

  for (const s of [1, -1]) b.add('steel', boxAt(-X, low, s > 0 ? Z - 7 : -Z, -X + 6, roof, s > 0 ? Z : -Z + 3, 2.4));
  // Black on black: the studio's cards miss an edge from some side, so every outer edge carries its own fine line.
  for (const z of [-Z, Z]) {
    edge(b, [-X, low - 10, z], [X, low - 10, z]);
    edge(b, [-X, low, z], [-X, roof, z]);
  }
  for (const x of [-X, X]) edge(b, [x, low - 10, -Z], [x, low - 10, Z]);
  return b.into();
}

// Set just inside the corner, so that it sits on the bevel and stays in the part's box.
function edge(b, from, to) {
  const inset = (v, limit) => Math.sign(v) * Math.min(Math.abs(v), limit - 1.1);
  const a = [inset(from[0], X), from[1], inset(from[2], Z)];
  const c = [inset(to[0], X), to[1], inset(to[2], Z)];
  const lo = a.map((v, k) => Math.min(v, c[k]) - 0.8);
  const hi = a.map((v, k) => Math.max(v, c[k]) + 0.8);
  b.add('edge', boxAt(...lo, ...hi, 0.6));
}

function topPanel(materials) {
  const b = batch(materials);
  const [x0, x1] = TOP_MESH.x;
  const [z0, z1] = TOP_MESH.z;
  const rim = roundedShape(-X, -Z, X, Z, 5);
  rim.holes.push(roundedHole(x0, -z1, x1, -z0, 5));
  b.add('plastic', extrude(rim, Y - roof, 4, 8).rotateX(UP).translate(0, (Y + roof) / 2, 0));
  b.add('mesh', sheet(x1 - x0 + 2, z1 - z0 + 2).rotateX(UP).translate((x0 + x1) / 2, Y - 2.2, (z0 + z1) / 2));
  b.add('slot', boxAt(-X + 2, Y - 0.3, TOP_MESH.seam - 0.7, X - 2, Y + 0.06, TOP_MESH.seam + 0.7, 0.1));
  for (const z of [-Z, Z]) edge(b, [-X, Y - 1.9, z], [X, Y - 1.9, z]);
  for (const x of [-X, X]) edge(b, [x, Y - 1.9, -Z], [x, Y - 1.9, Z]);
  for (const z of [z0, z1]) b.add('edge', boxAt(x0, Y - 0.6, z - 0.6, x1, Y - 0.1, z + 0.6, 0.2));
  for (const x of [x0, x1]) b.add('edge', boxAt(x - 0.6, Y - 0.6, z0, x + 0.6, Y - 0.1, z1, 0.2));
  return b.into();
}

function pane(materials, wide, high) {
  const b = batch(materials);
  b.add('tint', sheet(wide, high), { at: [0, 0, -glass / 2 + 0.3] });
  b.add('mirror', sheet(wide, high), { at: [0, 0, glass / 2 - 0.1] });
  for (const s of [1, -1]) {
    b.add('glassEdge', box(wide, 1.3, glass - 0.4, 0.5), { at: [0, s * (high / 2 - 0.65), 0] });
    b.add('glassEdge', box(1.3, high - 2.6, glass - 0.4, 0.5), { at: [s * (wide / 2 - 0.65), 0, 0] });
  }
  return b.into();
}

function rightPanel(materials) {
  const b = batch(materials);
  const plate = roundedShape(-X + 6, low, X - 14, roof, 2);
  for (const { x: [a, c], y: [d, e] } of RIGHT_VENTS) {
    plate.holes.push(roundedHole(a, d, c, e, 8));
    b.add('vent', sheet(c - a + 1, e - d + 1).rotateY(Math.PI), { at: [(a + c) / 2, (d + e) / 2, -Z + 1.6] });
  }
  b.add('steel', extrude(plate, 3, 0.8, 6), { at: [0, 0, -Z + 1.5] });
  return b.into();
}

function frontPillar(materials) {
  const b = batch(materials);
  const [z0, z1] = [PILLAR.from, PILLAR.to];
  b.add('pillar', boxAt(X - 14, low, z0, X, roof, z1, 4));
  edge(b, [X, low, -Z], [X, roof, -Z]);
  b.add('slot', boxAt(X - 0.3, low + 2, PILLAR.line - 3, X + 0.15, roof - 1, PILLAR.line + 3, 0.1));
  const half = (roof - low) / 2 - 2;
  const middle = (roof + low) / 2;
  b.add('whiteLine', ribbon([[X + 0.35, middle - half, PILLAR.line], [X + 0.35, middle + half, PILLAR.line]], PILLAR.lineWidth, [1, 0, 0]));
  const { y, z } = PILLAR.button;
  b.add('gloss', boxAt(X - 1, y - 7, z - 11, X + 1.2, y + 7, z + 11, 2));
  b.add('nickel', boxAt(X + 0.6, y - 4.6, z - 8.6, X + 1.8, y + 4.6, z + 8.6, 1.2));
  b.add('whiteDot', boxAt(X + 1.5, y - 1.2, z - 4.5, X + 2, y + 1.2, z + 4.5, 0.2));
  return b.into();
}

function portBar(materials) {
  const b = batch(materials);
  const { y, usbC, usbA, audio, bar } = PORTS;
  b.add('plastic', boxAt(X - 26, y - 9, bar.from, X - 0.4, y + 7, bar.to, 2.5));
  const socket = (z, wide, high, r, tongue) => {
    const rim = roundedShape(-wide / 2 - 0.8, -high / 2 - 0.8, wide / 2 + 0.8, high / 2 + 0.8, r + 0.6);
    rim.holes.push(roundedHole(-wide / 2, -high / 2, wide / 2, high / 2, r));
    b.add('port', across(extrude(rim, 1.6, 0.3, 6), 0), { at: [X, y, z] });
    b.add('slot', boxAt(X - 1.2, y - high / 2, z - wide / 2, X - 0.3, y + high / 2, z + wide / 2, 0.1));
    if (tongue) b.add('tongue', boxAt(X - 1, y - 0.2, z - wide / 2 + 1.6, X + 0.4, y + 1.5, z + wide / 2 - 1.6, 0.2));
  };
  socket(usbC, 8.4, 2.8, 1.3, true);
  usbA.forEach((z) => socket(z, 12.4, 4.8, 0.5, true));
  b.add('port', lathe([[2, 0], [4.2, 0], [4.2, 0.8], [3.4, 1.2], [2, 0.6]], 32), { at: [X - 0.4, y, audio], facing: [1, 0, 0] });
  b.add('slot', cylinder(2.2, 0.6), { at: [X - 0.2, y, audio], facing: [1, 0, 0] });
  return b.into();
}

export function buildCase(materials) {
  return {
    case: frame(materials),
    'top-panel': topPanel(materials),
    'left-glass': placed(pane(materials, X * 2 - 10, roof - low), [(-X + 6 + X - glass) / 2, (roof + low) / 2, Z - glass / 2]),
    'front-glass': placed(pane(materials, Z - PILLAR.to - 0.5, roof - low).rotateY(Math.PI / 2), [X - glass / 2, (roof + low) / 2, (PILLAR.to + Z) / 2]),
    'right-panel': rightPanel(materials),
    'front-pillar': frontPillar(materials),
    'port-bar': portBar(materials),
  };
}

function placed(group, at) {
  group.position.set(...at);
  return group;
}
