import { label } from '../look/labels.js';
import { bladeGeometry } from './fan.js';
import { batch, box, boxAt, circleHole, cylinder, extrude, lathe, polygon, ribbon } from './kit.js';
import { CARD } from './sizes.js';

const { from: X0, to: X1, top: TOP, back: Z0, front: Z1, fans: FAN_X, fanZ: FZ } = CARD;
const UNDER = TOP - CARD.thick;
const BOARD_END = X0 + CARD.board;

const lying = (points) => points.map(([x, z]) => [x, -z]);
const flat = (shape, y0, y1, bevel = 0.4) => extrude(shape, y1 - y0, bevel).rotateX(-Math.PI / 2).translate(0, (y0 + y1) / 2, 0);
const slab = (points, y0, y1, bevel) => flat(polygon(lying(points)), y0, y1, bevel);
const upright = (shape, z0, z1, bevel = 0.4) => extrude(shape, z1 - z0, bevel).translate(0, 0, (z0 + z1) / 2);
const across = (shape, x0, x1, bevel = 0.3) => extrude(shape, x1 - x0, bevel).rotateY(-Math.PI / 2).translate((x0 + x1) / 2, 0, 0);
const onTop = (name, high) => label(name, high).rotateX(-Math.PI / 2);
const hole = (points) => polygon(points);

function crescent([cx, cz], radius, a0, a1, wide) {
  const at = (r, t) => [cx + r * Math.cos(a0 + (a1 - a0) * t), cz + r * Math.sin(a0 + (a1 - a0) * t)];
  const steps = Array.from({ length: 15 }, (_, k) => k / 14);
  const half = (t) => (wide / 2) * Math.sin(Math.PI * Math.min(0.96, Math.max(0.04, t ** 0.7)));
  return [...steps.map((t) => at(radius + half(t), t)), ...steps.reverse().map((t) => at(radius - half(t), t))];
}

function backPlate(materials) {
  const b = batch(materials);
  const split = -13;
  const rear = polygon(lying([[X0, Z0 + 8], [X0 + 8, Z0], [split - 14, Z0], [split, Z0 + 14], [split, Z1], [X0 + 6, Z1], [X0, Z1 - 6]]));
  for (let k = 0; k < 6; k++) {
    const x = -232 + k * 11;
    rear.holes.push(hole(lying([[x, -12], [x + 4.5, -12], [x + 18, 40], [x + 13.5, 40]])));
  }
  b.add('cardPlate', flat(rear, TOP - 2, TOP - 0.5, 0.5));

  const nose = polygon(lying([[split + 0.8, Z0 + 14], [split + 12, Z0], [X1 - 6, Z0], [X1, Z0 + 6], [X1, Z1 - 12], [X1 - 12, Z1], [split + 0.8, Z1]]));
  nose.holes.push(
    hole(lying([[-5, -8], [18, -14], [30, 0], [30, 78], [14, 90], [-5, 84]])),
    hole(lying([[40, -22], [88, -22], [92, -14], [84, -6], [40, -6]])),
  );
  b.add('cardPlate', flat(nose, TOP - 2, TOP - 0.7, 0.5));

  b.add('slot', slab([[36, 8], [94, 4], [95, 90], [50, 96], [36, 80]], TOP - 0.9, TOP - 0.45, 0));
  const swept = [[30, 17], [21, 12], [13, 9], [41, 8], [52, 7], [62, 5]];
  swept.forEach(([radius, wide], k) => {
    const [a0, a1] = [Math.PI * (1.04 + 0.02 * k), Math.PI * (1.42 + 0.012 * k)];
    b.add('iridescent', slab(crescent([95, 92], radius + 4, a0, a1, wide * 0.55), TOP - 0.5, TOP - 0.05, 0));
  });
  for (let k = 0; k < 6; k++) b.add('iridescent', slab([[42 + k * 8.4, 14 + k * 2], [46 + k * 8.4, 13 + k * 2], [58 + k * 6.4, 34 - k * 2.6]], TOP - 0.5, TOP - 0.1, 0));

  for (const [x, z, wide, turn] of [[-118, 24, 96, 0.5], [-108, 20, 96, 0.5], [-60, 40, 60, -0.62]]) b.add('satin', box(wide, 0.5, 1.6, 0.2).rotateY(turn), { at: [x, TOP - 0.45, z] });
  b.add('satin', box(150, 0.4, 1.2, 0.15), { at: [-128, TOP - 0.45, 76] });
  b.add('slot', box(1.4, 0.3, Z1 - Z0 - 18, 0.1), { at: [-52, TOP - 0.45, (Z0 + Z1) / 2] });
  for (const [x, z] of [[X0 + 10, Z0 + 10], [X0 + 10, Z1 - 10], [-183, 8], [-117, 8], [-183, 66], [-117, 66], [-20, Z1 - 8], [X1 - 9, Z0 + 10]]) b.screw([x, TOP - 1.4, z], [0, 1, 0], 2.6);
  b.add('label', onTop('geforce', 10), { at: [CARD.text.x, TOP - 0.05, 90] });
  return b.into();
}

function chips(b) {
  const bottom = TOP - 5;
  const [cx, cz] = [-150, 36];
  b.add('greenBoard', boxAt(cx - 22.5, bottom - 1.2, cz - 22.5, cx + 22.5, bottom, cz + 22.5, 0.3));
  b.add('lid', boxAt(cx - 9.75, bottom - 2.4, cz - 9.75, cx + 9.75, bottom - 1.1, cz + 9.75, 0.4));
  for (let k = -18; k <= 18; k += 3) {
    for (const off of [-16.5, 16.5]) {
      b.add('choke', box(1.6, 0.8, 1, 0.15), { at: [cx + k, bottom - 1.6, cz + off] });
      b.add('gold', box(1, 0.8, 1.6, 0.15), { at: [cx + off, bottom - 1.6, cz + k] });
    }
  }
  const memory = [[-185, 16], [-185, 36], [-185, 56], [-115, 16], [-115, 36], [-115, 56], [-162, 70], [-138, 70]];
  for (const [x, z] of memory) {
    b.add('tongue', boxAt(x - 7, bottom - 2.4, z - 6, x + 7, bottom, z + 6, 0.3));
    b.add('nickel', cylinder(0.8, 0.3, 12).rotateX(Math.PI / 2), { at: [x - 4.5, bottom - 2.45, z - 3.5] });
    for (let k = -6; k <= 6; k += 2) for (const off of [-7.6, 7.6]) b.add('gold', box(0.9, 0.4, 0.9, 0.05), { at: [x + k, bottom - 0.2, z + off] });
  }
  for (const [x, from, to] of [[-99, -14, 80], [-84, -14, 92], [-214, -2, 84]]) {
    for (let z = from; z <= to; z += 13) {
      b.add('choke', boxAt(x - 5, bottom - 2.6, z - 5.4, x + 5, bottom, z + 5.4, 1.2));
      b.add('slot', box(5, 0.3, 1.4, 0.1), { at: [x, bottom - 2.65, z] });
      b.add('gloss', cylinder(2.2, 2.2, 14).rotateX(Math.PI / 2), { at: [x - 9, bottom - 1.1, z] });
      b.add('nickel', cylinder(2, 0.3, 14).rotateX(Math.PI / 2), { at: [x - 9, bottom - 2.3, z] });
    }
  }
  for (let x = -200; x <= -108; x += 4.2) {
    for (const z of [-8, -3, 86, 93]) b.add(Math.round(x + z) % 3 ? 'choke' : 'gold', box(2.2, 0.8, 1.2, 0.1), { at: [x, bottom - 0.4, z] });
  }
}

function circuit(materials) {
  const b = batch(materials);
  const [low, high] = [TOP - 5, TOP - 3.8];
  b.add('pcb', boxAt(X0 + 1.5, low, Z0, BOARD_END, high, Z1, 0.3));
  for (let x = -200; x < -112; x += 1.4) {
    if (Math.abs(x + 178) < 1.5) continue;
    for (const y of [low - 0.08, high + 0.08]) b.add('gold', box(0.8, 0.16, 7, 0.02), { at: [x, y, Z0 + 3.8] });
  }
  chips(b);
  for (let k = 0; k < 130; k++) {
    const x = X0 + 8 + ((k * 37) % (CARD.board - 14));
    const z = Z0 + 14 + ((k * 53) % (Z1 - Z0 - 18));
    b.add(k % 5 ? 'choke' : 'gold', box(k % 3 ? 2 : 3.4, 0.4, 1.2, 0.05), { at: [x, high + 0.2, z] });
  }
  for (const [x, z] of [[-182, 4], [-118, 4], [-182, 68], [-118, 68]]) b.add('gold', lathe([[1.6, 0], [3.4, 0], [3.4, 0.35], [1.6, 0.35]], 20).rotateX(-Math.PI / 2), { at: [x, high, z] });

  b.add('plastic', boxAt(-112, TOP - 11, Z1 - 12, -88, low, Z1 - 0.2, 0.8));
  for (let k = 0; k < 12; k++) b.add('slot', box(2.6, 2, 0.3, 0.1), { at: [-108.5 + (k % 6) * 3.4, TOP - 7 - Math.floor(k / 6) * 2.6, Z1 - 0.15] });
  for (let k = 0; k < 4; k++) b.add('gold', box(0.8, 0.8, 0.3, 0.05), { at: [-105 + k * 3.4, TOP - 10.2, Z1 - 0.15] });

  const plate = polygon([[Z0, UNDER + 14], [Z1, UNDER + 14], [Z1, TOP - 5], [Z0, TOP - 5]]);
  const ports = [-10, 14, 38, 62];
  for (const z of ports) plate.holes.push(hole([[z - 8.6, TOP - 10.6], [z + 8.6, TOP - 10.6], [z + 8.6, TOP - 5.6], [z - 8.6, TOP - 5.6]]));
  for (let k = 0; k < 9; k++) {
    const z = Z0 + 8 + k * 13;
    plate.holes.push(hole([[z, UNDER + 18], [z + 5, UNDER + 18], [z + 11, TOP - 16], [z + 6, TOP - 16]]));
  }
  b.add('satin', across(plate, X0, X0 + 1.5, 0.25));
  ports.forEach((z, i) => {
    b.add('port', boxAt(X0 + 1.5, TOP - 10.8, z - 8.2, X0 + 15, TOP - 5.1, z + 8.2, 0.8));
    b.add('slot', boxAt(X0 + 0.4, TOP - 10, z - (i === 3 ? 7.4 : 8), X0 + 1.6, TOP - 6.4, z + (i === 3 ? 7.4 : 8), i === 3 ? 1 : 0.3));
  });
  return b.into();
}

function strip(points, width) {
  const sides = [1, -1].map((s) => points.map((p, i) => {
    const [a, c] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
    const [dx, dz] = [c[0] - a[0], c[1] - a[1]];
    const d = Math.hypot(dx, dz);
    return [p[0] - (s * dz * width) / (2 * d), p[1] + (s * dx * width) / (2 * d)];
  }));
  return [...sides[0], ...sides[1].reverse()];
}

function base(materials) {
  const b = batch(materials);
  const under = TOP - 7.6;
  b.add('copper', slab([[-186, 12], [-178, 8], [-122, 8], [-114, 12], [-114, 60], [-122, 66], [-178, 66], [-186, 60]], under - 2.6, under - 0.6, 0.5));
  b.add('plated', boxAt(-162, under - 0.7, 24, -138, under, 48, 0.3));
  for (const [x, z] of [[-185, 16], [-185, 36], [-185, 56], [-115, 16], [-115, 36], [-115, 56], [-162, 70], [-138, 70]]) b.add('pad', boxAt(x - 6.4, under - 0.8, z - 5.4, x + 6.4, under, z + 5.4, 0.15));

  const frame = polygon(lying([[-222, -24], [-96, -24], [-90, -14], [-90, 86], [-98, 90], [-222, 90]]));
  frame.holes.push(hole(lying([[-194, 2], [-106, 2], [-106, 80], [-194, 80]])));
  b.add('satin', flat(frame, under - 2.8, under - 1.4, 0.4));
  b.add('satin', slab([[-90, -28], [X1 - 2, -28], [X1 - 2, -22], [-90, -22]], under - 2.6, under - 0.8));
  b.add('satin', slab([[-90, 84], [X1 - 2, 84], [X1 - 2, 90], [-90, 90]], under - 2.6, under - 0.8));
  for (const x of [-44, 24, 92]) b.add('satin', slab([[x, -24], [x + 4, -24], [x + 4, 86], [x, 86]], under - 1.8, under - 0.2));

  const low = TOP - 14;
  const rear = [-20, 2, 30, 60, 82];
  const front = [-16, 6, 32, 60, 80];
  [18, 27, 36, 45, 54].forEach((z, i) => {
    const course = [[-219, rear[i]], [-206, rear[i]], [-184, z], [-112, z], [-84, front[i]], [X1 - 8 - Math.abs(2 - i) * 7, front[i]]];
    b.add('plated', slab(strip(course, 6.6), low, under - 2.6, 1));
  });

  for (const x of [-188, -112]) for (const z of [4, 70]) b.screw([x, under - 1.6, z], [0, -1, 0], 2.8);
  return b.into();
}

function finStack(materials) {
  const b = batch(materials);
  const [low, high, z0, z1] = [TOP - 36, TOP - 14, Z0 + 2, Z1 - 2];
  const profile = polygon([[z0, high], [z1, high], [z1, low + 4], [z1 - 4, low], [46, low], [37, low + 4], [28, low], [z0 + 4, low], [z0, low + 4]]);
  const plate = across(profile, -0.22, 0.22, 0);
  for (let x = X0 + 7.5; x < X1 - 5; x += 3) b.add('fin', plate.clone().translate(x, 0, 0));
  for (const x of [X0 + 6.8, X1 - 4.8]) b.add('satin', across(profile, x - 0.8, x + 0.8));
  return b.into();
}

function shroud(materials) {
  const b = batch(materials);
  const face = polygon(lying([[X0, Z0 + 10], [X0 + 10, Z0], [X1 - 8, Z0], [X1, Z0 + 8], [X1, Z1 - 8], [X1 - 8, Z1], [X0 + 10, Z1], [X0, Z1 - 10]]));
  for (const x of FAN_X) face.holes.push(circleHole(x, -FZ, 48));
  b.add('cardPlate', flat(face, UNDER + 0.4, UNDER + 2, 0.5));
  for (const x of FAN_X) b.add('satin', lathe([[48, 0], [49.2, 0], [49.2, 0.5], [48, 0.5]], 64).rotateX(-Math.PI / 2), { at: [x, UNDER, FZ] });
  for (const x of [-123, -15]) {
    for (const [z, s] of [[-14, 1], [86, -1]]) {
      b.add('satin', slab([[x - 14, z], [x, z + s * 12], [x + 14, z], [x + 9, z], [x, z + s * 7], [x - 9, z]], UNDER, UNDER + 0.5, 0));
    }
    b.add('slot', slab([[x - 2, 14], [x + 2, 18], [x + 2, 58], [x - 2, 54]], UNDER, UNDER + 0.5, 0));
  }

  const low = UNDER + 1.6;
  const notch = TOP - 11;
  const side = polygon([[X0 + 2, low], [X1, low], [X1, TOP - 2], [BOARD_END, TOP - 2], [BOARD_END, TOP - 7.6], [-88, TOP - 7.6], [-88, notch], [-112, notch], [-112, TOP - 7.6], [X0 + 2, TOP - 7.6]]);
  side.holes.push(hole([[-224, -42], [-150, -42], [-140, -24], [-214, -24]]));
  side.holes.push(hole([[62, -44], [86, -44], [94, -18], [70, -18]]));
  b.add('cardPlate', upright(side, Z1 - 2, Z1 - 0.2, 0.3));
  for (let k = 0; k < 6; k++) b.add('slot', box(2, 16, 0.3, 0.1).rotateZ(-0.55), { at: [-62 + k * 4.4, -30, Z1 - 0.1] });
  b.add('satin', upright(polygon([[-140, -55], [-52, -55], [-46, -48], [-50, -46.5], [-55, -53], [-140, -53]]), Z1 - 0.4, Z1 + 0.3, 0.15));
  b.add('satin', upright(polygon([[46, -52], [96, -52], [96, -50], [48, -50]]), Z1 - 0.4, Z1 + 0.3, 0.15));
  b.add('label', label('geforce', 11), { at: [6, -27, Z1 + 0.1] });
  b.add('label', label('msi', 11), { at: [-150, -48, Z1 + 0.1] });
  for (let k = 0; k < 6; k++) {
    const x = -36 + k * 12;
    const short = k % 3 === 2 ? 2.5 : 0;
    b.add('pinkBar', upright(polygon([[x, -51], [x + 7, -51], [x + 12 - short, -44.5 - short], [x + 5 - short, -44.5 - short]]), Z1 - 0.3, Z1 + 0.4, 0));
  }

  b.add('matte', boxAt(X0, low, Z0, X1 - 2, UNDER + 14, Z0 + 1.8, 0.5));
  b.add('matte', boxAt(X0, low, Z0 + 2, X0 + 2, UNDER + 14, Z1 - 2, 0.5));
  b.add('cardPlate', across(polygon([[Z0 + 2, low], [Z1 - 2, low], [Z1 - 2, TOP - 2], [Z0 + 2, TOP - 2]]), X1 - 2, X1 - 0.4));
  const [sz, sy] = [82, -33];
  const shield = [[-12, 12], [0, 16], [12, 12], [10.5, -5], [0, -16], [-10.5, -5], [-12, 12]].map(([z, y]) => [X1 + 0.15, sy + y, sz - z]);
  b.add('gloss', ribbon(shield.map(([x, y, z]) => [x - 0.1, y, z]), 6, [1, 0, 0]));
  b.add('redLine', ribbon(shield, 3, [1, 0, 0]));
  for (const z of [0, 30]) b.add('slot', box(0.3, 30, 4, 0.1).rotateX(0.5), { at: [X1 - 0.35, -33, z] });
  return b.into();
}

// Built about the fan's own home, its face downward, so that the three share their draws.
function cardFan(materials) {
  const b = batch(materials);
  const down = (geometry) => geometry.rotateX(Math.PI / 2);
  b.add('cardBlade', down(bladeGeometry(13.5, 45.6, 7).scale(1, 1, 0.92)));
  b.add('gloss', down(lathe([[45.3, -2.6], [46.8, -2.2], [47.2, 1.8], [46.2, 2.8], [45.2, 2]], 72)));
  b.add('plastic', down(lathe([[0, -3.5], [14.5, -3.5], [14.8, 3.4], [13.6, 5], [0, 5.4]], 40)));
  b.add('satin', down(lathe([[0, 5.3], [10, 5.2], [10.6, 5.45], [0, 5.5]], 40)));
  b.add('matte', down(lathe([[0, -5.5], [17, -5.5], [17, -4], [0, -4]], 40)));
  for (let k = 0; k < 4; k++) b.add('matte', down(box(33, 3, 1.4, 0.4).translate(31, 0, -4.8).rotateZ((k * Math.PI) / 2 + 0.5)));
  const group = b.into();
  group.name = 'card-fan';
  return group;
}

export function buildCard(materials) {
  return {
    'card-back': backPlate(materials), 'card-board': circuit(materials), 'card-base': base(materials),
    'card-fins': finStack(materials), 'card-shroud': shroud(materials), cardFan: cardFan(materials),
  };
}
