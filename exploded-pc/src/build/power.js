import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, TorusGeometry, TubeGeometry } from 'three/webgpu';
import { CABLE_DRAW } from '../motion/paths.js';
import { label } from '../look/labels.js';
import { bladeGeometry } from './fan.js';
import { batch, box, boxAt, circleHole, cylinder, extrude, lathe, polygon, roundedHole, roundedShape } from './kit.js';
import { curve, plugAt, sideAt, stubShare } from './runs.js';
import { CABLES, DISK, SUPPLY } from './sizes.js';

const sides = ({ at, size }) => [...at.map((v, k) => v - size[k] / 2), ...at.map((v, k) => v + size[k] / 2)];
const toRear = (geometry) => geometry.rotateY(Math.PI);

function fanSide(b, [cx, cy], z0) {
  const face = roundedShape(cx - 75, cy - 75, cx + 75, cy + 75, 4);
  face.holes.push(circleHole(cx, cy, 68));
  b.add('steel', extrude(face, 3, 0.8, 48).translate(0, 0, z0 + 1.5));
  for (let r = 22; r <= 64; r += 8.4) b.add('satin', new TorusGeometry(r, 0.9, 6, 72), { at: [cx, cy, z0 + 1] });
  for (let k = 0; k < 6; k++) b.add('satin', box(120, 2, 1.6, 0.4).translate(8 + 60, 0, 0).scale(0.5, 1, 1).rotateZ((k * Math.PI) / 3 + 0.3), { at: [cx, cy, z0 + 1.8] });
  b.add('gloss', lathe([[0, -1], [15, -1], [15.5, 1.5], [0, 2]]), { at: [cx, cy, z0 + 1.2] });
  b.add('satin', new TorusGeometry(12.5, 0.7, 6, 48), { at: [cx, cy, z0 + 0.4] });
  b.add('blade', bladeGeometry(20, 65, 9).scale(1, 1, 1.4).rotateY(Math.PI), { at: [cx, cy, z0 + 13] });
  b.add('plastic', cylinder(20, 14, 48), { at: [cx, cy, z0 + 13] });
  b.add('matte', lathe([[66.5, 3], [69, 3], [69, 24], [66.5, 24]], 64), { at: [cx, cy, z0] });
  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) b.screw([cx + sx * 68, cy + sy * 68, z0 + 1.7], [0, 0, -1], 2.8);
}

function insides(b, [x0, y0, , x1, y1, z1]) {
  const floor = z1 - 6;
  b.add('greenBoard', boxAt(x0 + 6, y0 + 6, floor, x1 - 6, y1 - 6, floor + 2, 0.4));
  for (let k = 0; k < 2; k++) b.add('gloss', cylinder(15, 46), { at: [x0 + 30, y0 + 38 + k * 34, floor - 23] });
  for (let k = 0; k < 2; k++) b.add('nickel', cylinder(14.6, 1), { at: [x0 + 30, y0 + 38 + k * 34, floor - 46.4] });
  b.add('copper', boxAt(x0 + 62, y0 + 56, floor - 36, x0 + 106, y0 + 96, floor, 4));
  b.add('choke', boxAt(x0 + 66, y0 + 52, floor - 40, x0 + 102, y0 + 100, floor - 30, 2));
  for (const x of [x0 + 52, x1 - 34]) for (let k = 0; k < 9; k++) b.add('satin', boxAt(x + k * 2.6, y1 - 50, floor - 34, x + k * 2.6 + 1, y1 - 12, floor, 0.3));
  for (let k = 0; k < 16; k++) b.add('tongue', cylinder(4.5, 18), { at: [x1 - 22 - (k % 4) * 11, y0 + 18 + Math.floor(k / 4) * 13, floor - 9] });
  for (let k = 0; k < 3; k++) b.add('copper', new TorusGeometry(11, 4, 8, 24).rotateY(Math.PI / 2), { at: [x0 + 62 + k * 22, y0 + 24, floor - 15] });
}

function supply(materials) {
  const b = batch(materials);
  const outer = sides(SUPPLY);
  const [x0, y0, z0, x1, y1, z1] = outer;
  const [cx, cy, cz] = SUPPLY.at;
  fanSide(b, [cx, cy], z0);
  b.add('steel', boxAt(x0, y0, z1 - 2.5, x1, y1, z1, 1));
  for (const [a, c] of [[y1 - 2.5, y1], [y0, y0 + 2.5]]) b.add('steel', boxAt(x0, a, z0 + 2, x1, c, z1 - 2, 1));
  for (const [a, c] of [[x0, x0 + 2.5], [x1 - 2.5, x1]]) b.add('steel', boxAt(a, y0 + 2, z0 + 2, c, y1 - 2, z1 - 2, 1));
  insides(b, outer);

  b.add('matte', boxAt(x0 + 12, y1 - 0.4, z0 + 10, x1 - 12, y1 + 0.1, z1 - 10, 0.2));
  b.add('label', label('psuMaker', 13).rotateX(-Math.PI / 2), { at: [cx, y1 + 0.25, cz - 6] });
  b.add('label', label('psuName', 8).rotateX(-Math.PI / 2), { at: [cx, y1 + 0.25, cz + 14] });
  // Low on the face: higher up it shows white through the tray's cable slot.
  b.add('paper', boxAt(cx - 55, y0 + 6, z1 - 0.1, cx + 55, y0 + 40, z1 + 0.15, 0.1));
  b.add('label', label('psuRating', 5), { at: [cx, y0 + 23, z1 + 0.3] });
  b.add('label', toRear(label('psuMaker', 6)), { at: [cx, y0 + 5, z0 - 0.15] });

  b.add('plastic', boxAt(x0 - 0.2, cy + 22, cz - 24, x0 + 2, cy + 52, cz + 14, 0.5));
  b.add('slot', boxAt(x0 - 0.4, cy + 27, cz - 19, x0 + 0.4, cy + 47, cz + 9, 0.3));
  for (const dz of [-12, -5, 2]) b.add('nickel', box(0.6, 8, 2, 0.1), { at: [x0 - 0.1, cy + 37 - (dz === -5 ? 4 : 0), cz + dz] });
  b.add('gloss', boxAt(x0 - 0.45, cy + 28, cz + 19, x0 + 1, cy + 46, cz + 31, 1));
  for (let y = cy - 62; y <= cy + 6; y += 9) for (let z = z0 + 12; z <= z1 - 12; z += 9) b.add('slot', box(0.5, 6, 6, 0.1), { at: [x0 - 0.1, y + ((z / 9) % 2) * 2, z] });

  for (const [y, count] of [[cy + 53, 3], [cy + 19, 3], [cy - 11, 3], [cy - 43, 4]]) {
    const wide = (z1 - z0 - 14) / count;
    for (let k = 0; k < count; k++) {
      const z = z0 + 7 + wide * (k + 0.5);
      b.add('plastic', boxAt(x1 - 0.6, y - 7, z - wide / 2 + 1.4, x1 + 0.1, y + 7, z + wide / 2 - 1.4, 0.3));
      for (let j = 0; j < 8; j++) b.add('slot', box(0.3, 3.4, 3, 0.05), { at: [x1 + 0.2, y + (j < 4 ? 3 : -3), z - wide / 2 + 5 + (j % 4) * ((wide - 10) / 3)] });
    }
  }
  b.add('label', label('psuSockets', 5).rotateY(Math.PI / 2), { at: [x1 + 0.25, cy - 62, cz] });
  for (const sy of [y0 + 6, y1 - 6]) for (const sz of [z0 + 6, z1 - 6]) b.screw([x0 + 1.3, sy, sz], [-1, 0, 0], 2.6);
  return b.into();
}

function disk(materials) {
  const b = batch(materials);
  const [x0, y0, z0, x1, y1, z1] = sides(DISK);
  const [, cy] = DISK.at;
  const body = [[x0 + 5, y0], [x1 - 4, y0], [x1, y0 + 4], [x1, y1 - 4], [x1 - 4, y1], [x0 + 5, y1], [x0 + 5, y1 - 8], [x0 + 3, y1 - 12], [x0 + 3, y0 + 12], [x0 + 5, y0 + 8]];
  b.add('satin', extrude(polygon(body), z1 - 1.6 - (z0 + 3), 0.8).translate(0, 0, (z1 - 1.6 + z0 + 3) / 2));
  b.add('slot', extrude(roundedShape(x0 + 8, y0 + 2, x1 - 3, y1 - 2, 6), 0.8, 0.2).translate(0, 0, z0 + 3));
  b.add('castAlu', extrude(roundedShape(x0 + 9, y0 + 3, x1 - 4, y1 - 3, 6), 2.2, 0.7).translate(0, 0, z0 + 1.8));
  b.add('plated', new TorusGeometry(46, 0.8, 6, 80), { at: [x1 - 55, cy, z0 + 0.8] });
  for (const [x, y] of [[x0 + 16, y0 + 9], [x0 + 16, y1 - 9], [x1 - 11, y0 + 9], [x1 - 11, y1 - 9], [x1 - 55, cy + 40], [x1 - 55, cy - 40]]) b.screw([x, y, z0 + 1.6], [0, 0, -1], 2.8);

  const lx = x0 + 68;
  b.add('paper', boxAt(lx - 45, cy - 32, z0 + 0.35, lx + 45, cy + 32, z0 + 0.8, 0.1));
  b.add('label', toRear(label('diskMaker', 14)), { at: [lx, cy + 20, z0 + 0.2] });
  b.add('label', toRear(label('diskName', 9)), { at: [lx, cy + 3, z0 + 0.2] });
  b.add('label', toRear(label('diskKind', 3.8)), { at: [lx, cy - 10, z0 + 0.2] });
  for (let k = 0; k < 44; k++) b.add('slot', box(k % 3 ? 0.7 : 1.5, 9, 0.3, 0.05), { at: [lx - 30 + k * 1.4, cy - 22, z0 + 0.3] });

  b.add('greenBoard', boxAt(x0 + 8, y0 + 11, z1 - 1.8, x1 - 34, y1 - 11, z1 - 0.7, 0.3));
  for (const [x, y, w, h] of [[x0 + 36, cy + 8, 15, 15], [x0 + 62, cy - 14, 11, 9], [x0 + 68, cy + 20, 8, 12]]) b.add('tongue', boxAt(x - w / 2, y - h / 2, z1 - 0.8, x + w / 2, y + h / 2, z1, 0.3));
  for (let k = 0; k < 70; k++) b.add(k % 3 ? 'choke' : 'gold', box(2, 1.1, 0.5, 0.05), { at: [x0 + 14 + ((k * 23) % 96), y0 + 15 + ((k * 31) % 72), z1 - 0.5] });
  b.add('satin', lathe([[0, 0], [15, 0], [14, 1], [5, 1.2], [0, 1.2]], 48), { at: [x1 - 24, cy, z1 - 1.8] });
  for (let k = 0; k < 3; k++) b.screw([x1 - 24 + 9 * Math.cos(k * 2.1), cy + 9 * Math.sin(k * 2.1), z1 - 1.6], [0, 0, 1], 1.6);

  b.add('plastic', boxAt(x0, cy - 24, z1 - 8, x0 + 8, cy + 18, z1 - 1, 0.5));
  for (const [from, count] of [[cy - 21, 15], [cy + 3, 7]]) {
    b.add('slot', boxAt(x0 - 0.1, from - 1, z1 - 6, x0 + 1, from + count * 1.3, z1 - 3, 0.1));
    for (let k = 0; k < count; k++) b.add('gold', box(0.6, 0.7, 1, 0.05), { at: [x0 - 0.2, from + k * 1.3, z1 - 4.4] });
  }
  for (const s of [y0, y1]) for (const x of [x0 + 28, x0 + 70, x1 - 22]) b.add('slot', cylinder(2.4, 0.5, 16).rotateX(Math.PI / 2), { at: [x, s, z0 + 14] });
  return b.into();
}

const PIECES = 72;
const PIECE = 36;

// The wires of a bundle in one geometry, piece by piece from the supply's end, so that drawing fewer points draws the
// cable back from its far end.
function wiresOf({ wires: [across, rows], gap, spread, course }) {
  const middle = curve(course);
  const points = middle.getSpacedPoints(36);
  const sides = points.map((_, i) => sideAt(spread, i / 36));
  const normals = points.map((_, i) => middle.getTangentAt(i / 36).cross(sides[i]).normalize());
  const long = middle.getLength();
  const tubes = [];
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < rows; j++) {
      const wire = curve(points.map((p, k) => p.clone().addScaledVector(sides[k], (i - (across - 1) / 2) * gap).addScaledVector(normals[k], (j - (rows - 1) / 2) * 2.8).toArray()));
      const tube = new TubeGeometry(wire, PIECES, 1.35, 6);
      const at = tube.getAttribute('uv');
      for (let v = 0; v < at.count; v++) at.setX(v, at.getX(v) * long);
      tubes.push(tube.toNonIndexed());
    }
  }
  const whole = new BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const array = new Float32Array(tubes.length * PIECES * PIECE * size);
    let to = 0;
    for (let k = PIECES - 1; k >= 0; k--) {
      for (const tube of tubes) {
        array.set(tube.getAttribute(name).array.subarray(k * PIECE * size, (k + 1) * PIECE * size), to);
        to += PIECE * size;
      }
    }
    whole.setAttribute(name, new BufferAttribute(array, size));
  }
  return { geometry: whole, piece: tubes.length * PIECE };
}

function bundle(materials, cable) {
  const { wires: [across, rows], gap, spread, course, plug, end, half, halfAtEnd = half } = cable;
  const middle = curve(course);
  const stub = stubShare(cable, CABLE_DRAW.stub);
  const { geometry, piece } = wiresOf(cable);
  const wires = new Mesh(geometry, materials.sleeve);
  wires.castShadow = wires.receiveShadow = true;

  const combs = [0.2, 0.66].map((share) => {
    const b = batch(materials);
    b.add('plastic', box((across - 1) * gap + 4.6, 3.2, rows * 2.8 + 2, 0.8));
    return { share, group: b.into() };
  });
  const holdComb = (comb, share) => {
    const s = sideAt(spread, share);
    const n = middle.getTangentAt(share).cross(s).normalize();
    comb.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(s, n.clone().cross(s), n));
    comb.position.copy(middle.getPointAt(share));
  };

  const lead = batch(materials);
  const [a, c, d, e, f, g] = plug;
  lead.add('plastic', boxAt(a + 0.6, c + 0.6, d, e - 0.6, f - 0.6, g - 0.6, 1));
  lead.add('gloss', boxAt(a + 1.6, (c + f) / 2 - 3, g - 1.4, e - 1.6, (c + f) / 2 + 3, g, 0.4));
  const leading = lead.into();

  const tail = batch(materials);
  tail.add('plastic', boxAt(end[0] + 0.3, end[1] - halfAtEnd[1] + 0.6, end[2] - halfAtEnd[2] + 0.6, end[0] + 10, end[1] + halfAtEnd[1] - 0.6, end[2] + halfAtEnd[2] - 0.6, 1));

  const group = tail.into();
  group.add(wires, leading, ...combs.map((comb) => comb.group));
  const draw = (drawn) => {
    const cut = stub * drawn;
    wires.geometry.setDrawRange(0, (PIECES - Math.floor(cut * PIECES)) * piece);
    const { position, quaternion } = plugAt(cable, cut);
    leading.position.set(...position);
    leading.quaternion.copy(quaternion);
    for (const comb of combs) holdComb(comb.group, Math.min(0.97, Math.max(comb.share, cut)));
  };
  draw(0);
  return { group, draw };
}

function cables(materials) {
  const all = new Group();
  const runs = Object.values(CABLES).map((cable) => bundle(materials, cable));
  all.add(...runs.map((run) => run.group));
  let last = 0;
  all.userData.draw = (drawn) => {
    if (drawn === last) return;
    last = drawn;
    for (const run of runs) run.draw(drawn);
  };
  return all;
}

export function buildPower(materials) {
  return { 'power-supply': supply(materials), disk: disk(materials), cables: cables(materials) };
}
