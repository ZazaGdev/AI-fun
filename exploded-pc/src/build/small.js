import { Matrix4, PlaneGeometry, Vector3 } from 'three/webgpu';
import { label } from '../look/labels.js';
import { batch, box, boxAt, extrude, polygon } from './kit.js';
import { DRIVE, DRIVE_AT, MEMORY, SOCKET } from './sizes.js';

const F = SOCKET[2];
const axes = (x, y, z) => new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z));

function processor(materials) {
  const b = batch(materials);
  const [cx, cy] = SOCKET;
  b.add('cpuBoard', boxAt(cx - 20, cy - 20, F + 0.35, cx + 20, cy + 20, F + 1.5, 0.3));
  for (let x = -18; x <= 18; x += 0.95) {
    for (let y = -18; y <= 18; y += 0.95) {
      if (Math.abs(x) > 4 || Math.abs(y) > 4) b.add('gold', new PlaneGeometry(0.55, 0.55).rotateY(Math.PI), { at: [cx + x, cy + y, F + 0.3] });
    }
  }
  const half = 18.5;
  const side = [[-half, -half], [-10, -half], [-10, -half + 3], [-4.5, -half + 3], [-4.5, -half], [4.5, -half], [4.5, -half + 3], [10, -half + 3], [10, -half]];
  const outline = [0, 1, 2, 3].flatMap((k) => {
    const [c, s] = [Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)];
    return side.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
  });
  b.add('lid', extrude(polygon(outline), 2.6, 0.7).translate(0, 0, F + 2.7));
  b.add('lid', extrude(polygon([[cx - 14, cy - 14], [cx + 14, cy - 14], [cx + 14, cy + 14], [cx - 14, cy + 14]]), 0.9, 0.4).translate(0, 0, F + 4.2));
  for (const [name, y, high] of [['cpuMaker', 6, 4.6], ['cpuName', -0.5, 5.2], ['cpuMade', -7.5, 2.4]]) b.add('label', label(name, high), { at: [cx, cy + y, F + 4.72] });
  b.add('gold', extrude(polygon([[cx - 19.6, cy - 19.6], [cx - 15.6, cy - 19.6], [cx - 19.6, cy - 15.6]]), 0.2, 0).translate(0, 0, F + 1.6));
  for (const s of [-1, 1]) {
    for (let k = -1; k <= 1; k++) {
      b.add('choke', box(1.6, 1, 0.8, 0.15), { at: [cx + s * 19, cy + k * 2.4, F + 1.9] });
      b.add('choke', box(1, 1.6, 0.8, 0.15), { at: [cx + k * 2.4, cy + s * 19, F + 1.9] });
    }
  }
  return b.into();
}

// Built about the stick's own home, so that the two sticks can share their draws.
function memory(materials) {
  const b = batch(materials);
  const half = MEMORY.length / 2;
  const base = -MEMORY.height / 2;
  const top = MEMORY.height / 2;
  b.add('pcb', boxAt(-0.6, -half, base + 0.5, 0.6, half, base + 34, 0.2));
  for (const s of [-1, 1]) {
    for (let y = -half + 3; y < half - 3; y += 0.85) {
      if (Math.abs(y - 8) > 1.6) b.add('gold', box(0.12, 0.6, 3.4, 0.02), { at: [s * 0.66, y, base + 2.3] });
    }
    // Drawn flat with x along the stick and y up it, then stood with its thickness across the stick.
    const stand = (points, from, to) => extrude(polygon(points), to - from, 0.5).applyMatrix4(axes([0, 1, 0], [0, 0, 1], [1, 0, 0])).translate((s * (from + to)) / 2, 0, 0);
    const plate = [[-half, base + 8], [-half + 4, base + 4.6], [half - 4, base + 4.6], [half, base + 8], [half, top - 7], [half - 20, top - 7], [half - 26, top - 9.5], [-half + 26, top - 9.5], [-half + 20, top - 7], [-half, top - 7]];
    b.add('heatsink', stand(plate, 0.65, 3.6));
    b.add('alloy', stand([[-half + 8, base + 9], [-26, base + 9], [-8, top - 13], [-half + 8, top - 13]], 3.4, 3.98));
    b.add('alloy', stand([[18, base + 9], [half - 8, base + 9], [half - 8, top - 13], [36, top - 13]], 3.4, 3.98));
    const face = axes([0, s, 0], [0, 0, 1], [s, 0, 0]);
    b.add('label', label('ramName', 6).applyMatrix4(face), { at: [s * 4.02, s * 26, base + 17] });
    b.add('label', label('ramMaker', 4.6).applyMatrix4(face), { at: [s * 4.02, -s * 36, base + 17] });
  }
  b.add('whiteBar', boxAt(-3.3, -half + 0.6, top - 7.4, 3.3, half - 0.6, top, 2.4));
  for (const y of [-half, half - 0.6]) b.add('heatsink', boxAt(-3.6, y, top - 7.6, 3.6, y + 0.6, top - 2, 0.2));
  const group = b.into();
  group.name = 'memory';
  return group;
}

function drive(materials, index) {
  const b = batch(materials);
  const [x, y] = DRIVE_AT[index];
  const [x0, x1, h] = [x - DRIVE.length / 2, x + DRIVE.length / 2, DRIVE.width / 2];
  const notch = Array.from({ length: 9 }, (_, k) => {
    const a = Math.PI / 2 - (k * Math.PI) / 8;
    return [x0 + Math.cos(a) * 2.4, y + Math.sin(a) * 2.4];
  });
  const outline = [[x0, y - h], [x1, y - h], [x1, y + 3.4], [x1 - 4.5, y + 3.4], [x1 - 4.5, y + 5.2], [x1, y + 5.2], [x1, y + h], [x0, y + h], ...notch];
  b.add('pcb', extrude(polygon(outline), 0.8, 0.15).translate(0, 0, F + 0.8));
  for (let k = -12; k <= 12; k++) {
    const at = y + k * 0.8;
    if (at < y + 3 || at > y + 5.6) b.add('gold', box(3.4, 0.5, 0.12, 0.02), { at: [x1 - 2, at, F + 1.26] });
  }
  const chip = (from, wide, deep) => b.add('tongue', boxAt(from, y - deep / 2, F + 1.2, from + wide, y + deep / 2, F + 1.85, 0.25));
  chip(x1 - 22, 13, 13);
  chip(x1 - 34, 8, 11);
  chip(x0 + 5, 17, 16);
  chip(x0 + 25, 17, 16);
  for (let k = 0; k < 22; k++) b.add('nickel', box(0.9, 0.55, 0.5, 0.05), { at: [x0 + 46 + (k % 11) * 2.9, y + (k < 11 ? 9 : -9), F + 1.45] });
  b.add('gloss', boxAt(x0 + 3.5, y - h + 1, F + 1.86, x0 + 45, y + h - 1, F + 1.93, 0.02));
  b.add('label', label('ssdMaker', 5.4), { at: [x0 + 20, y + 3.6, F + 1.96] });
  b.add('label', label(index ? 'ssdEvo' : 'ssdPro', 4.6), { at: [x0 + 24, y - 2.4, F + 1.96] });
  b.add('label', label('ssdKind', 2.6), { at: [x0 + 24, y - 7.2, F + 1.96] });
  return b.into();
}

export function buildSmall(materials) {
  return { cpu: processor(materials), 'ssd-1': drive(materials, 0), 'ssd-2': drive(materials, 1), memory: memory(materials) };
}
