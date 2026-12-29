import { PlaneGeometry } from 'three/webgpu';
import { label } from '../look/labels.js';
import { batch, box, boxAt, cylinder, extrude, polygon, roundedHole, roundedShape } from './kit.js';
import { BOARD, BOARD_SCREWS, FREE_SLOTS, LATCHES, ON_BOARD, SOCKET, SOCKET_FRAME } from './sizes.js';

const F = SOCKET[2];
const [LEFT, BOTTOM] = [BOARD.at[0] - BOARD.length / 2, BOARD.at[1] - BOARD.height / 2];

const block = ([x0, y0, x1, y1, top], r = 0.8) => boxAt(x0, y0, F, x1, y1, top, r);

function plate(points, from, to, bevel = 1) {
  return extrude(polygon(points), to - from, bevel).translate(0, 0, (from + to) / 2);
}

function chamfered([x0, y0, x1, y1], c) {
  return [[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]];
}

// The eye is our own slanted shape, not the maker's mark.
function eye(b, [x, y], z, size, look = 'eye') {
  const strokes = [
    [[-1, -0.28], [1.2, 0.74], [0.3, 0.24], [-0.6, -0.14]],
    [[-0.75, -0.5], [0.95, 0.28], [0.1, -0.2]],
    [[-0.45, -0.72], [0.45, -0.3], [-0.05, -0.56]],
  ];
  for (const stroke of strokes) b.add(look, extrude(polygon(stroke.map(([a, c]) => [a * size, c * size])), 0.6, 0), { at: [x, y, z] });
}

function ports(b) {
  const [x0, y0, , y1] = ON_BOARD.io;
  b.add('nickel', boxAt(x0 + 0.4, y0 + 2, F, x0 + 14, y1 - 6, -6, 0.6));
  const port = (y, z, wide, high) => {
    b.add('port', boxAt(x0 + 0.1, y - wide / 2 - 0.7, z - high / 2 - 0.7, x0 + 1.2, y + wide / 2 + 0.7, z + high / 2 + 0.7, 0.2));
    b.add('slot', boxAt(x0, y - wide / 2, z - high / 2, x0 + 0.6, y + wide / 2, z + high / 2, 0.1));
  };
  for (let k = 0; k < 4; k++) port(6 + k * 14, -28, 12, 5);
  for (let k = 0; k < 4; k++) port(6 + k * 14, -19, 12, 5);
  port(68, -24, 14, 11);
  port(84, -28, 8, 3);
  port(84, -20, 8, 3);
  port(100, -28, 16, 5);
  port(100, -18, 15, 5);
  for (const y of [114, 128]) b.add('gold', cylinder(3.6, 5, 20).rotateY(Math.PI / 2), { at: [x0 + 3, y, -20] });
}

function io(b) {
  const [x0, y0, x1, y1, top] = ON_BOARD.io;
  b.add('heatsink', plate([[x0 + 6, y0 + 8], [x1 - 6, y0], [x1, y0 + 10], [x1, y1 - 22], [x1 - 9, y1], [x0 + 6, y1]], -12, top - 0.6, 1.6));
  b.add('gloss', plate([[x0 + 10, y0 + 40], [x1 - 4, y0 + 30], [x1 - 4, y1 - 24], [x0 + 10, y1 - 8]], top - 1.2, top - 0.55, 0.2));
  for (let k = 0; k < 7; k++) b.add('slot', boxAt(x0 + 9, y0 + 10 + k * 3.4, top - 0.9, x1 - 6, y0 + 11.4 + k * 3.4, top - 0.4, 0.1));
  eye(b, [(x0 + x1) / 2 - 1, 108], top - 0.3, 14);
  b.add('label', label('strix', 6), { at: [(x0 + x1) / 2, 62, top - 0.4], turn: [0, 0, Math.PI / 2] });
  ports(b);
}

function finned(b, [x0, y0, x1, y1, top], along) {
  b.add('heatsink', boxAt(x0, y0, F + 2, x1, y1, F + 13, 1.2));
  b.add('slot', boxAt(x0 + 2, y0 + 2, F, x1 - 2, y1 - 2, F + 2.4, 0.4));
  if (along === 'x') {
    for (let y = y0 + 1; y <= y1 - 2; y += 2.9) b.add('heatsink', boxAt(x0, y, F + 12, x1, y + 1.1, top - 2, 0.3));
    b.add('matte', boxAt(x1 - 8, y0 + 3, top - 3.2, x1 - 0.2, y1 - 3, top, 1));
  } else {
    for (let x = x0 + 1; x <= x1 - 2; x += 2.9) b.add('heatsink', boxAt(x, y0, F + 12, x + 1.1, y1, top - 2, 0.3));
    b.add('matte', boxAt(x0 + 3, y1 - 8, top - 3.2, x1 - 3, y1 - 0.2, top, 1));
  }
}

function socket(b) {
  const [a, c, d, e] = SOCKET_FRAME.outer;
  const [f, g, h, i] = SOCKET_FRAME.inner;
  const ring = (inset, from, to, look) => {
    const shape = roundedShape(a + inset, c + inset, d - inset, e - inset, 4);
    shape.holes.push(roundedHole(f, g, h, i, 1.5));
    b.add(look, extrude(shape, to - from, 0.6, 4), { at: [0, 0, (from + to) / 2] });
  };
  ring(0, F, F + 3, 'plastic');
  ring(2.5, F + 2.8, -29, 'bracket');
  for (const y of [c + 6, e - 6]) for (const x of [a + 6, d - 6]) b.screw([x, y, -30.4], [0, 0, 1], 2.6);
  b.add('nickel', cylinder(1.1, 92).rotateX(Math.PI / 2), { at: [d - 1.4, (c + e) / 2, -30.3] });
  b.add('nickel', boxAt(d - 6, c + 9, -31.2, d - 0.4, c + 12, -29.4, 0.5));
}

function power(b) {
  const [x0, y0, x1, y1, top] = ON_BOARD.chokes;
  for (let y = y0; y + 8 <= y1; y += 10) {
    b.add('choke', boxAt(x0, y, F, x1, y + 8.6, top, 1.4));
    b.add('slot', boxAt(x0 + 2, y + 3.4, top - 0.3, x1 - 2, y + 4.8, top, 0.1));
  }
  const [cx0, cy0, cx1, cy1, ctop] = ON_BOARD.caps;
  const can = (x, y, r, high, cap) => {
    b.add('gloss', cylinder(r, high - 0.6, 20), { at: [x, y, F + (high - 0.6) / 2] });
    b.add(cap, cylinder(r - 0.2, 0.6, 20), { at: [x, y, F + high - 0.3] });
  };
  for (let y = cy0 + 3; y <= cy1 - 2; y += 6.4) can((cx0 + cx1) / 2, y, 2.4, ctop - F, 'nickel');
  const [ax0, ay0, ax1, ay1, atop] = ON_BOARD.audio;
  b.add('alloy', boxAt(ax0, ay0 + 30, F, ax0 + 18, ay1, F + 4, 1));
  for (let k = 0; k < 8; k++) can(ax1 - 5 - (k % 2) * 9, ay0 + 6 + Math.floor(k / 2) * 8, 3, atop - F - (k % 3), 'gold');
}

function memorySlots(b) {
  for (const [x0, y0, x1, y1, top] of FREE_SLOTS) {
    b.add('slot', boxAt(x0 + 1.4, y0 + 4, F, x1 - 1.4, y1 - 4, F + 2, 0.2));
    b.add('plastic', boxAt(x0, y0 + 4, F, x0 + 1.6, y1 - 4, top, 0.5));
    b.add('plastic', boxAt(x1 - 1.6, y0 + 4, F, x1, y1 - 4, top, 0.5));
    for (const y of [y0, y1 - 5]) b.add('nickel', boxAt(x0, y, F, x1, y + 5, top + 1 > -28 ? -28 : top + 1, 1));
    for (let y = y0 + 7; y < y1 - 7; y += 1.7) b.add('gold', box(2.2, 0.6, 0.3, 0.05), { at: [(x0 + x1) / 2, y, F + 2.1] });
  }
  for (const [x0, y0, x1, y1, top] of LATCHES) b.add('plastic', boxAt(x0, y0, F, x1, y1, top, 1.2));
}

function expansion(b) {
  {
    const [x0, y0, x1, y1, top] = ON_BOARD.pcie1;
    b.add('plastic', boxAt(x0, y0, F, x1, y1, top - 0.8, 0.6));
    b.add('slot', boxAt(x0 + 3, y0 + 3, top - 1.2, x1 - 3, y1 - 3, top, 0.2));
    b.add('nickel', boxAt(x0, y0, F, x1, y0 + 1, top, 0.3));
    b.add('nickel', boxAt(x0, y1 - 1, F, x1, y1, top, 0.3));
  }
  const [x0, y0, x1, y1, top] = ON_BOARD.pcie2;
  b.add('slot', boxAt(x0 + 1, y0 + 2, F, x1 - 1, y1 - 2, F + 3, 0.2));
  for (const y of [y0, y1 - 2.6]) b.add('plastic', boxAt(x0, y, F, x1, y + 2.6, top, 0.8));
  for (const x of [x0, x1 - 3, x0 + 16]) b.add('plastic', boxAt(x, y0, F, x + 3, y1, x === x0 + 16 ? F + 6 : top, 0.6));
  for (let x = x0 + 5; x < x1 - 5; x += 1.6) b.add('gold', box(0.6, 2, 0.3, 0.05), { at: [x, (y0 + y1) / 2, F + 3.1] });
}

function chipset(b) {
  const [x0, y0, x1, y1, top] = ON_BOARD.chipset;
  b.add('heatsink', plate(chamfered([x0, y0, x1, y1], 9), F, top - 0.6, 1));
  b.add('alloy', plate([[x0 + 8, y0 + 4], [x1 - 4, y0 + 4], [x1 - 4, y1 - 16], [x0 + 24, y1 - 4], [x0 + 8, y1 - 4]], top - 1.2, top - 0.3, 0.3));
  for (let k = 0; k < 6; k++) b.add('slot', box(26, 0.8, 0.4, 0.1), { at: [x0 + 22 + k * 2, y0 + 12 + k * 3.4, top - 0.25], turn: [0, 0, 0.6] });
  b.add('label', label('strix', 5.6), { at: [(x0 + x1) / 2 + 3, y1 - 24, top - 0.2], turn: [0, 0, -Math.PI / 2] });
}

function connectors(b) {
  const socketRow = (name, cols, rows) => {
    const [x0, y0, x1, y1, top] = ON_BOARD[name];
    b.add('plastic', block(ON_BOARD[name], 1));
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = x0 + ((i + 0.5) * (x1 - x0)) / cols;
        const y = y0 + ((j + 0.5) * (y1 - y0)) / rows;
        b.add('slot', box(((x1 - x0) / cols) * 0.7, ((y1 - y0) / rows) * 0.7, 0.3, 0.05), { at: [x, y, top] });
        b.add('gold', box(1, 1, 0.3, 0.05), { at: [x, y, top + 0.1] });
      }
    }
  };
  socketRow('atx', 2, 12);
  socketRow('eps', 6, 2);
  const [sx0, sy0, sx1, sy1, stop] = ON_BOARD.sata;
  for (let y = sy0; y + 10 <= sy1; y += 13) {
    b.add('plastic', boxAt(sx0, y, F, sx1, y + 11, stop, 1));
    b.add('slot', boxAt(sx1 - 6, y + 2, stop - 0.2, sx1 - 2, y + 9, stop + 0.05, 0.05));
  }
  const [hx0, hy0, hx1, hy1, htop] = ON_BOARD.headers;
  for (let x = hx0; x + 14 <= hx1; x += 22) {
    b.add('plastic', boxAt(x, hy0, F, x + 14, hy1, F + 2.6, 0.4));
    for (let k = 0; k < 10; k++) b.add('gold', box(0.7, 0.7, htop - F, 0.1), { at: [x + 1.6 + (k % 5) * 2.7, hy0 + 2 + Math.floor(k / 5) * 2.8, (F + htop) / 2] });
  }
  for (const name of ['m2a', 'm2b']) b.add('plastic', block(ON_BOARD[name], 0.5));
  for (const name of ['standA', 'standB']) {
    const [x0, y0, x1, y1, top] = ON_BOARD[name];
    b.add('nickel', cylinder((x1 - x0) / 2, top - F, 20), { at: [(x0 + x1) / 2, (y0 + y1) / 2, (top + F) / 2] });
  }
}

function motherboard(materials) {
  const b = batch(materials);
  b.add('pcb', boxAt(LEFT, BOTTOM, F - 1.6, LEFT + BOARD.length, BOTTOM + BOARD.height, F - 0.02, 0.6));
  b.add('boardFace', new PlaneGeometry(BOARD.length - 1, BOARD.height - 1), { at: [BOARD.at[0], BOARD.at[1], F] });
  io(b);
  finned(b, ON_BOARD.vrmLeft, 'x');
  finned(b, ON_BOARD.vrmTop, 'y');
  socket(b);
  power(b);
  memorySlots(b);
  expansion(b);
  chipset(b);
  connectors(b);
  for (const [x, y] of BOARD_SCREWS) b.screw([x, y, F], [0, 0, 1], 3);
  return b.into();
}

function firstCover(materials) {
  const b = batch(materials);
  b.add('heatsink', plate(chamfered([-170, -6, -60, 24], 6), -32.4, -25, 1.4));
  b.add('alloy', plate([[-164, -2], [-112, -2], [-92, 20], [-164, 20]], -25.6, -24.4, 0.4));
  for (let k = 0; k < 9; k++) b.add('slot', box(1.3, 25, 0.5, 0.1), { at: [-90 + k * 2.8, 9, -24.9], turn: [0, 0, -0.45] });
  b.add('nickel', boxAt(-66, 2, -26, -60.4, 16, -24.2, 1.2));
  b.add('label', label('m2', 5), { at: [-136, 9, -24.3] });
  for (const x of [-166, -70]) b.screw([x, x < -100 ? 9 : -1, -25.6], [0, 0, 1], 2.4);
  return b.into();
}

function secondCover(materials) {
  const b = batch(materials);
  b.add('heatsink', plate(chamfered([-185, -113, -35, -43], 10), -32.4, -31.2, 0.4));
  b.add('alloy', plate([[-176, -106], [-96, -106], [-60, -50], [-176, -50]], -31.4, -30.8, 0.2));
  for (let k = 0; k < 11; k++) b.add('slot', box(1.2, 46, 0.3, 0.1), { at: [-82 + k * 2.9, -78, -31.1], turn: [0, 0, -0.55] });
  b.add('label', label('board', 9), { at: [-130, -88, -30.7] });
  eye(b, [-152, -66], -30.8, 11, 'bracket');
  for (const [x, y] of [[-181, -78], [-40, -78]]) b.screw([x, y, -31.8], [0, 0, 1], 2.4);
  return b.into();
}

export function buildBoard(materials) {
  return { motherboard: motherboard(materials), 'm2-cover-1': firstCover(materials), 'm2-cover-2': secondCover(materials) };
}
