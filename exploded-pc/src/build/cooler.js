import { BufferGeometry, Float32BufferAttribute, Mesh, PlaneGeometry, TorusGeometry, TubeGeometry, Vector3 } from 'three/webgpu';
import { label } from '../look/labels.js';
import { batch, box, boxAt, circleHole, cylinder, extrude, lathe, polygon, roundedHole, roundedShape } from './kit.js';
import { bent, clipOf, curve } from './runs.js';
import { HOSE, HOSE_CLIP, HOSES, PUMP, RADIATOR } from './sizes.js';

const [CX, CY] = PUMP.at;
const HALF = PUMP.size / 2;

const square = (half, r, z0, z1, bevel = 0.6) => extrude(roundedShape(CX - half, CY - half, CX + half, CY + half, r), z1 - z0, bevel).translate(0, 0, (z0 + z1) / 2);
function frame(outer, inner, r, z0, z1, bevel = 0.5, corner = Math.max(1, r - (outer - inner))) {
  const shape = roundedShape(CX - outer, CY - outer, CX + outer, CY + outer, r);
  shape.holes.push(roundedHole(CX - inner, CY - inner, CX + inner, CY + inner, corner));
  return extrude(shape, z1 - z0, bevel).translate(0, 0, (z0 + z1) / 2);
}
const disc = (radius, z0, z1, segments = 48) => cylinder(radius, z1 - z0, segments).translate(CX, CY, (z0 + z1) / 2);
const around = (count, radius, turn = 0) => Array.from({ length: count }, (_, k) => {
  const a = turn + (k * Math.PI * 2) / count;
  return [CX + radius * Math.cos(a), CY + radius * Math.sin(a), a];
});

function zigzag(x0, x1, y0, y1, za, zb, step) {
  const position = [];
  const normal = [];
  const count = Math.floor((x1 - x0) / step);
  for (let k = 0; k < count; k++) {
    const [a, c] = [x0 + k * step, x0 + (k + 1) * step];
    const [p, q] = k % 2 ? [zb, za] : [za, zb];
    const n = new Vector3(q - p, 0, -step).normalize();
    for (const s of [1, -1]) {
      const quad = [[a, y0, p], [c, y0, q], [c, y1, q], [a, y1, p]];
      if (s < 0) quad.reverse();
      for (const i of [0, 1, 2, 0, 2, 3]) {
        position.push(...quad[i]);
        normal.push(n.x * s, 0, n.z * s);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  return geometry;
}

function radiator(materials) {
  const b = batch(materials);
  const [x, y, z] = RADIATOR.at;
  const [x0, x1] = [x - RADIATOR.length / 2, x + RADIATOR.length / 2];
  const [y0, y1] = [y - RADIATOR.thick / 2, y + RADIATOR.thick / 2];
  const [z0, z1] = [z - RADIATOR.wide / 2, z + RADIATOR.wide / 2];
  const tank = 20;
  for (const [a, c] of [[x0, x0 + tank], [x1 - tank, x1]]) {
    b.add('plastic', boxAt(a, y0, z0, c, y1, z1, 4));
    for (const s of [z0 + 9, z1 - 9]) b.screw([(a + c) / 2, y0 + 1.4, s], [0, -1, 0], 2.4);
  }
  for (const [a, c] of [[z0, z0 + 3], [z1 - 3, z1]]) {
    b.add('matte', boxAt(x0 + tank, y0, a, x1 - tank, y0 + 5, c, 1));
    b.add('matte', boxAt(x0 + tank, y1 - 5, a, x1 - tank, y1, c, 1));
    b.add('matte', boxAt(x0 + tank, y0 + 4, a + 0.8, x1 - tank, y1 - 4, c - 0.8, 0.3));
    for (let k = 0; k < 4; k++) b.add('slot', box(5, 2.6, c - a + 0.1, 0.3), { at: [x0 + 60 + k * 112, y0 + 2.6, (a + c) / 2] });
  }
  const pitch = (RADIATOR.wide - 6) / 13;
  const tubes = Array.from({ length: 12 }, (_, k) => z0 + 3 + pitch * (k + 1));
  for (const at of tubes) b.add('radFin', boxAt(x0 + tank - 1, y0 + 2, at - 1, x1 - tank + 1, y1 - 2, at + 1, 0.8));
  const walls = [z0 + 3, ...tubes.flatMap((at) => [at - 1, at + 1]), z1 - 3];
  for (let k = 0; k < walls.length; k += 2) b.add('satin', zigzag(x0 + tank, x1 - tank, y0 + 2.6, y1 - 2.6, walls[k], walls[k + 1], 2));
  b.add('label', label('radiator', 12), { at: [x - 20, y, z1 + 0.1] });
  return b.into();
}

function coldPlate(materials) {
  const b = batch(materials);
  const eight = [[-27, -17], [-17, -27], [17, -27], [27, -17], [27, 17], [17, 27], [-17, 27], [-27, 17]].map(([x, y]) => [CX + x, CY + y]);
  b.add('copper', extrude(polygon(eight), 1.9, 0.5).translate(0, 0, -25.05));
  for (let x = -20; x <= 20; x += 1.3) b.add('copper', boxAt(CX + x - 0.3, CY - 20, -24.2, CX + x + 0.3, CY + 20, -23, 0.15));
  for (const [x, y] of around(4, 29, Math.PI / 4)) b.screw([x, y, -24.6], [0, 0, 1], 2.4);
  return b.into();
}

function jetPlate(materials) {
  const b = batch(materials);
  b.add('rubber', frame(30, 26.5, 8, -23, -21.4));
  const plate = roundedShape(CX - 28, CY - 28, CX + 28, CY + 28, 7);
  plate.holes.push(roundedHole(CX - 17, CY - 2.2, CX + 17, CY + 2.2, 2));
  b.add('plastic', extrude(plate, 2.4, 0.5).translate(0, 0, -20.3));
  const lip = roundedShape(CX - 21, CY - 6, CX + 21, CY + 6, 5);
  lip.holes.push(roundedHole(CX - 17, CY - 2.2, CX + 17, CY + 2.2, 2));
  b.add('satin', extrude(lip, 1.1, 0.3).translate(0, 0, -18.55));
  for (const [x, y] of around(4, 31, Math.PI / 4)) b.screw([x, y, -20], [0, 0, 1], 2.2);
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) b.add('slot', box(30, 1.4, 0.4, 0.1), { at: [CX, CY + s * (10 + k * 3.4), -19] });
  return b.into();
}

function impeller(materials) {
  const b = batch(materials);
  b.add('plastic', disc(22, -16.6, -15));
  for (const [, , a] of around(7, 0)) {
    const at = (r, lag) => [r * Math.cos(a + lag), r * Math.sin(a + lag)];
    const vane = polygon([at(5, 0), at(12, 0.16), at(18, 0.42), at(23, 0.82), at(23, 0.95), at(17, 0.6), at(11, 0.36), at(5, 0.3)]);
    b.add('tongue', extrude(vane, 5, 0.3).translate(CX, CY, -12.6));
  }
  b.add('gloss', lathe([[0, -15], [6.4, -15], [6, -10], [4, -9], [0, -9]]), { at: [CX, CY, 0] });
  b.add('satin', lathe([[9, -10], [16, -10], [16, -7], [15, -6.2], [10, -6.2], [9, -7]], 64), { at: [CX, CY, 0] });
  b.add('nickel', disc(1.8, -18, -6, 16));
  return b.into();
}

function cover(materials) {
  const b = batch(materials);
  b.add('gloss', disc(30, -5.6, -3.6));
  b.add('plastic', lathe([[24, -3.7], [31, -3.7], [31, -2.6], [29, -2], [24, -2.6]], 72), { at: [CX, CY, 0] });
  b.add('rubber', new TorusGeometry(26, 0.9, 8, 72), { at: [CX, CY, -5.1] });
  b.add('plastic', lathe([[0, -3.7], [12, -3.7], [10, -2.2], [0, -2]], 40), { at: [CX, CY, 0] });
  for (const [x, y] of around(6, 27.5)) b.screw([x, y, -3.6], [0, 0, 1], 1.9);
  return b.into();
}

function coil(materials) {
  const b = batch(materials);
  b.add('plastic', frame(HALF, 30, 10, -2, 14, 0.9));
  b.add('matte', frame(HALF, 31.8, 10, -18, -2.1, 0.5, 1.5));
  for (let k = -3; k <= 3; k++) {
    for (const s of [-1, 1]) b.add('slot', box(3, 0.4, 9, 0.1), { at: [CX + k * 5.6, CY + s * (HALF + 0.05), -9] });
  }
  b.add('greenBoard', square(29.5, 7, 6, 7.6, 0.2));
  for (const [x, y] of around(6, 17)) {
    b.add('choke', disc(2, 1, 6, 12).translate(x - CX, y - CY, 0));
    for (let k = 0; k < 3; k++) b.add('copper', new TorusGeometry(4.6, 1, 8, 24), { at: [x, y, 1.9 + k * 1.5] });
  }
  b.add('satin', lathe([[0, -1], [6, -1], [6, 2], [2, 3], [0, 3]], 32), { at: [CX, CY, 0] });
  b.add('tongue', boxAt(CX - 6, CY - 6, 7.6, CX + 6, CY + 6, 9, 0.3));
  b.add('plastic', boxAt(CX - 10, CY + 18, 7.6, CX + 10, CY + 25, 12, 0.5));
  for (let k = 0; k < 8; k++) b.add('gold', box(1, 1, 1.4, 0.1), { at: [CX - 8 + k * 2.3, CY + 21.5, 12.4] });
  for (let k = 0; k < 40; k++) {
    const [x, y] = [((k * 17) % 50) - 25, ((k * 29) % 40) - 26];
    if (Math.abs(x) > 8 || Math.abs(y) > 8) b.add(k % 4 ? 'choke' : 'gold', box(2.4, 1.3, 0.9, 0.1), { at: [CX + x, CY + y, 8] });
  }
  return b.into();
}

function screenCap(materials, screens) {
  const b = batch(materials);
  b.add('plastic', square(HALF, 11, 14.4, 29.6, 2.2));
  b.add('satin', frame(HALF - 1.6, HALF - 3.4, 9, 29.2, 30.6, 0.4));
  b.add('gloss', square(HALF - 3.6, 7, 29.4, 31, 0.5));
  const bezel = roundedShape(CX - 27, CY - 21, CX + 27, CY + 21, 3);
  bezel.holes.push(roundedHole(CX - 24.4, CY - 18.3, CX + 24.4, CY + 18.3, 0.6));
  b.add('gloss', extrude(bezel, 1.2, 0.3).translate(0, 0, 31.4));
  b.add('slot', boxAt(CX - 12, CY - 8, 14, CX + 12, CY + 8, 14.6, 0.2));
  for (let k = -3; k <= 3; k++) b.add('gold', cylinder(0.9, 1, 12), { at: [CX + k * 3, CY, 14.1] });
  const group = b.into();
  const face = new Mesh(new PlaneGeometry(48.8, 36.6), screens.pump);
  face.position.set(CX, CY, 31.7);
  face.castShadow = false;
  group.add(face);
  return group;
}

function sleeved(points) {
  const course = curve(points);
  const long = course.getLength();
  const tube = new TubeGeometry(course, 110, HOSE.radius, 16);
  const at = tube.getAttribute('uv');
  for (let i = 0; i < at.count; i++) at.setX(i, at.getX(i) * long);
  return tube;
}

// The end at the block, the clip and the tubes are meshes of their own, so that they can follow the block.
function hoses(materials) {
  const still = batch(materials);
  const starts = batch(materials);
  const clip = batch(materials);
  const tubes = HOSES.map((points) => {
    const tube = new Mesh(sleeved(points), materials.sleeve);
    tube.castShadow = tube.receiveShadow = true;
    // The bound would be that of the course at home.
    tube.frustumCulled = false;
    const course = curve(points);
    const [start, end] = [course.getPointAt(0), course.getPointAt(1)];
    starts.add('satin', cylinder(7.6, 10, 24).rotateY(Math.PI / 2), { at: [start.x + 5.1, start.y, start.z] });
    starts.add('nickel', cylinder(7.8, 3, 24).rotateY(Math.PI / 2), { at: [start.x + 11, start.y, start.z] });
    still.add('satin', cylinder(7.6, 9, 24).rotateX(Math.PI / 2), { at: [end.x, end.y - 4.6, end.z] });
    still.add('nickel', cylinder(7.8, 3, 24).rotateX(Math.PI / 2), { at: [end.x, end.y - 10.5, end.z] });
    return tube;
  });
  const home = clipOf(HOSES);
  clip.add('plastic', box(HOSE_CLIP.wide, home.long, HOSE_CLIP.deep, 2.5));
  const startGroup = starts.into();
  const clipGroup = clip.into();
  const hold = ({ at, lean }) => {
    clipGroup.position.set(...at);
    clipGroup.rotation.set(lean[1], 0, lean[0], 'XYZ');
  };
  hold(home);
  const group = still.into();
  group.add(startGroup, clipGroup, ...tubes);
  let last = '';
  group.userData.bend = (shift) => {
    const key = shift.map((v) => v.toFixed(2)).join();
    if (key === last || (!last && shift.every((v) => !v))) return;
    last = key;
    const courses = HOSES.map((points) => bent(points, shift));
    courses.forEach((points, i) => {
      const fresh = sleeved(points);
      for (const name of ['position', 'normal', 'uv']) {
        tubes[i].geometry.getAttribute(name).array.set(fresh.getAttribute(name).array);
        tubes[i].geometry.getAttribute(name).needsUpdate = true;
      }
      fresh.dispose();
    });
    startGroup.position.set(...shift);
    hold(clipOf(courses));
  };
  return group;
}

export function buildCooler(materials, screens) {
  return {
    radiator: radiator(materials), 'pump-plate': coldPlate(materials), 'pump-jet': jetPlate(materials), 'pump-impeller': impeller(materials),
    'pump-cover': cover(materials), 'pump-coil': coil(materials), 'pump-screen': screenCap(materials, screens), hoses: hoses(materials),
  };
}
