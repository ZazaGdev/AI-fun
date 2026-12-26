import { CylinderGeometry, Group } from 'three';
import { createKit } from '../build.js';
import { PALETTE } from '../colours.js';
import { HEAD, SILL, trainAt, trainLayout } from './train-layout.js';
import { RAIL_TOP } from './track.js';

const PAINT = '#eceeef';
const BAND = [0.6, 0.86];
const GLASS = '#c4e0e8';
const SEAT = '#86bdb4';

function skin(kit, key, car, layout, z0, z1, hex) {
  const { high, doorHigh } = layout;
  for (const [a, b] of car.walls) {
    kit.box(key, a, b, 0, SILL, z0, z1, hex, 0.004);
    kit.box(key, a, b, HEAD, doorHigh, z0, z1, hex, 0.004);
    const inside = car.windows.filter(([from, to]) => from >= a && to <= b);
    let start = a;
    for (const [from, to] of inside) {
      kit.box(key, start, from, SILL, HEAD, z0, z1, hex, 0.004);
      start = to;
    }
    kit.box(key, start, b, SILL, HEAD, z0, z1, hex, 0.004);
  }
  kit.box(key, car.from, car.to, doorHigh, high - 0.1, z0, z1, hex, 0.004);
}

function side(kit, car, layout) {
  const { front, far } = layout;
  skin(kit, 'satin', car, layout, front - 0.016, front, PAINT);
  skin(kit, 'inner', car, layout, front - 0.1, front - 0.084, PALETTE.wall);
  skin(kit, 'satin', car, layout, far, far + 0.016, PAINT);
  skin(kit, 'inner', car, layout, far + 0.084, far + 0.1, PALETTE.wall);

  for (const [a, b] of car.walls) {
    kit.box('satin', a, b, BAND[0], BAND[1], front - 0.004, front + 0.006, PALETTE.tint, 0.003);
    kit.box('satin', a, b, BAND[0] - 0.07, BAND[0] - 0.045, front - 0.004, front + 0.005, PALETTE.tintDeep, 0.002);
    kit.box('metal', a, b, 0.02, 0.1, front - 0.004, front + 0.012, '#6b727c', 0.006);
  }
  kit.box('satin', car.from, car.to, 2.44, 2.52, front - 0.004, front + 0.006, PALETTE.tintDeep, 0.003);
  kit.box('metal', car.from, car.to, 2.68, 2.72, front - 0.004, front + 0.016, '#6b727c', 0.006);

  for (const [a, b] of car.windows) {
    for (const [z, out] of [[front - 0.03, front + 0.008], [far + 0.03, far - 0.008]]) {
      kit.box(out > z ? 'pane' : 'glass', a, b, SILL, HEAD, z - 0.003, z + 0.003, GLASS, 0);
      const [z0, z1] = [Math.min(z, out), Math.max(z, out)];
      kit.box('metal', a - 0.035, b + 0.035, SILL - 0.045, SILL, z0, z1, PALETTE.dark, 0.008);
      kit.box('metal', a - 0.035, b + 0.035, HEAD, HEAD + 0.045, z0, z1, PALETTE.dark, 0.008);
      for (const x of [a - 0.035, b]) kit.box('metal', x, x + 0.035, SILL, HEAD, z0, z1, PALETTE.dark, 0.008);
    }
    kit.box('metal', a, b, HEAD - 0.3, HEAD - 0.275, front - 0.025, front - 0.005, '#6b727c', 0.004);
  }

  for (const x of car.doors) {
    const { half, doorHigh } = layout;
    for (const edge of [x - half - 0.045, x + half]) kit.box('metal', edge, edge + 0.045, 0, doorHigh + 0.04, front - 0.012, front + 0.014, PALETTE.dark, 0.008);
    kit.box('metal', x - half, x + half, doorHigh, doorHigh + 0.045, front - 0.012, front + 0.014, PALETTE.dark, 0.008);
    kit.box('lamp', x - 0.3, x + 0.3, doorHigh + 0.1, doorHigh + 0.14, front - 0.001, front + 0.004, '#d9f6f1', 0.002);
    kit.box('metal', x - half, x + half, -0.07, 0.004, front - 0.12, front + 0.03, '#8d949d', 0.008);
  }
}

function interior(kit, car, layout) {
  const { front, far, high, half } = layout;
  kit.box('inner', car.from, car.to, -0.06, 0.002, far, front - 0.1, '#80868f', 0.004);
  kit.box('inner', car.from + 0.1, car.to - 0.1, high - 0.13, high - 0.1, far + 0.1, front - 0.1, PALETTE.white, 0.004);
  for (const z of [front - 0.75, far + 0.75]) kit.box('lamp', car.from + 0.4, car.to - 0.4, high - 0.142, high - 0.128, z - 0.07, z + 0.07, '#fbf8ee', 0.004);

  const clear = (x0, x1) => car.doors.every((x) => x1 < x - half - 0.12 || x0 > x + half + 0.12);
  for (let x = car.from + 0.22; x + 0.5 < car.to - 0.15; x += 0.54) {
    if (!clear(x, x + 0.5)) continue;
    kit.box('inner', x, x + 0.5, 0.36, 0.5, far + 0.1, far + 0.58, SEAT, 0.05);
    kit.box('inner', x + 0.02, x + 0.48, 0.5, 1.16, far + 0.1, far + 0.24, SEAT, 0.06);
    kit.box('inner', x + 0.02, x + 0.48, 0, 0.36, far + 0.12, far + 0.48, PALETTE.grey, 0.01);
    kit.box('inner', x + 0.1, x + 0.4, 1.16, 1.3, far + 0.1, far + 0.2, PALETTE.tintDeep, 0.05);
  }
  for (const [a, b] of car.walls) {
    if (b - a < 2) continue;
    for (let x = a + 0.35; x + 0.5 < b - 0.3; x += 0.62) {
      kit.box('inner', x, x + 0.48, 0.36, 0.48, front - 0.56, front - 0.12, SEAT, 0.045);
      kit.box('inner', x + 0.02, x + 0.46, 0.48, 0.98, front - 0.23, front - 0.12, SEAT, 0.045);
      kit.box('inner', x + 0.06, x + 0.42, 0, 0.36, front - 0.5, front - 0.14, PALETTE.grey, 0.01);
    }
  }
  for (const x of car.doors) {
    for (const s of [-1, 1]) {
      const at = x + s * (half + 0.1);
      for (const z of [front - 0.48, far + 0.68]) kit.rod('metal', [at, 0, z], [at, high - 0.12, z], 0.021, '#dfe3e6', 10);
      kit.box('inner', at - 0.018, at + 0.018, 0.42, 1.18, far + 0.1, far + 0.62, '#dbe8ea', 0.012);
    }
  }
  for (const z of [front - 0.85, far + 0.95]) {
    kit.rod('metal', [car.from + 0.3, 2.06, z], [car.to - 0.3, 2.06, z], 0.018, '#dfe3e6', 8);
    for (let x = car.from + 0.7; x < car.to - 0.5; x += 0.55) {
      kit.box('inner', x - 0.006, x + 0.006, 1.86, 2.06, z - 0.012, z + 0.012, PALETTE.dark, 0.002);
      kit.box('inner', x - 0.045, x + 0.045, 1.79, 1.86, z - 0.012, z + 0.012, PALETTE.white, 0.01);
    }
  }
}

function shell(kit, car, layout, index, count) {
  const { front, far, high } = layout;
  kit.box('satin', car.from, car.to, high - 0.1, high, far, front, PAINT, 0.045);
  for (let x = car.from + 0.9; x + 1.6 < car.to; x += 2.5) kit.box('paint', x, x + 1.6, high - 0.01, high + 0.07, far + 0.55, front - 0.55, PALETTE.cool, 0.04);
  for (const [a, b, outer] of [[car.from, car.from + 0.1, index === 0 ? -1 : 0], [car.to - 0.1, car.to, index === count - 1 ? 1 : 0]]) {
    kit.box('satin', a, b, 0, high - 0.1, far + 0.016, front - 0.016, PAINT, 0.02);
    if (outer) cab(kit, outer < 0 ? a : b, outer, layout);
    else {
      const [x0, x1] = a < (car.from + car.to) / 2 ? [a - 0.006, b + 0.004] : [a - 0.004, b + 0.006];
      kit.box('screen', x0, x1, 0.02, 2.12, far + 0.85, front - 0.85, '#4a5966', 0.004);
    }
  }
}

// The driver's end. Everything on it stays within 4 cm of the fight's box, except the coupler under the floor.
function cab(kit, face, way, layout) {
  const { front, far, high } = layout;
  const middle = (front + far) / 2;
  const half = (front - far) / 2;
  const on = (key, out0, out1, y0, y1, z0, z1, hex, bevel = 0.006) => kit.box(key, Math.min(face + way * out0, face + way * out1), Math.max(face + way * out0, face + way * out1), y0, y1, z0, z1, hex, bevel);

  on('paint', -0.01, 0.012, 1.0, 2.42, middle - half + 0.1, middle + half - 0.1, PALETTE.dark, 0.008);
  for (const s of [-1, 1]) {
    const [z0, z1] = [middle + s * 0.05, middle + s * (half - 0.2)].sort((a, b) => a - b);
    on('screen', 0, 0.022, 1.12, 2.3, z0, z1, '#3d6173', 0.01);
    on('metal', 0.022, 0.028, 1.18, 1.21, z0 + 0.12, z1 - 0.3, PALETTE.black, 0.002);
    kit.rod('metal', [face + way * 0.03, 1.2, middle + s * 0.42], [face + way * 0.03, 1.66, middle + s * 0.82], 0.011, PALETTE.black, 5);
    on('satin', 0, 0.02, 0.24, 0.5, middle + s * (half - 0.62) - 0.24, middle + s * (half - 0.62) + 0.24, PALETTE.dark, 0.05);
    for (const dz of [-0.1, 0.1]) {
      const z = middle + s * (half - 0.62) + dz;
      kit.put('lamp', new CylinderGeometry(0.068, 0.068, 0.012, 18), '#fff6df', { position: [face + way * 0.026, 0.37, z], rotation: [0, 0, Math.PI / 2] });
      kit.put('metal', new CylinderGeometry(0.085, 0.085, 0.01, 18), '#aab1ba', { position: [face + way * 0.02, 0.37, z], rotation: [0, 0, Math.PI / 2] });
    }
    kit.rod('metal', [face + way * 0.035, 0.95, middle + s * (half - 0.08)], [face + way * 0.035, 2.2, middle + s * (half - 0.08)], 0.018, '#dfe3e6', 8);
  }
  on('satin', -0.01, 0.01, BAND[0], BAND[1], far + 0.02, front - 0.02, PALETTE.tint, 0.004);
  on('satin', -0.01, 0.009, BAND[0] - 0.07, BAND[0] - 0.045, far + 0.02, front - 0.02, PALETTE.tintDeep, 0.002);
  on('paint', -0.01, 0.022, 2.47, 2.66, middle - 0.55, middle + 0.55, PALETTE.black, 0.012);
  on('lamp', 0.022, 0.026, 2.54, 2.59, middle - 0.42, middle + 0.14, '#d9f6f1', 0.001);
  for (let k = 0; k < 3; k++) on('lamp', 0.022, 0.026, 2.515 + k * 0.035, 2.55 + k * 0.035, middle + 0.24 + k * 0.05, middle + 0.29 + k * 0.05, '#d9f6f1', 0.001);
  on('satin', -0.06, 0.035, high - 0.18, high - 0.02, far - 0.004, front + 0.004, PALETTE.cool, 0.07);
  on('metal', -0.02, 0.035, -0.14, 0.14, far + 0.05, front - 0.05, '#565d67', 0.03);
  on('metal', 0, 0.3, -0.5, -0.32, middle - 0.14, middle + 0.14, PALETTE.dark, 0.04);
  on('metal', 0.28, 0.38, -0.56, -0.26, middle - 0.22, middle + 0.22, '#565d67', 0.03);
}

function running(kit, car, layout) {
  const { front, far } = layout;
  kit.box('paint', car.from, car.to, -0.16, -0.06, far + 0.03, front - 0.03, PALETTE.grey, 0.02);
  kit.box('paint', car.from + 0.05, car.to - 0.05, -0.42, -0.16, front - 0.17, front - 0.05, '#565d67', 0.03);
  for (const x of [car.from + 1.35, car.to - 1.35]) {
    kit.box('metal', x - 1.0, x + 1.0, -0.72, -0.56, front - 0.34, front - 0.2, PALETTE.dark, 0.03);
    kit.box('metal', x - 0.3, x + 0.3, -0.56, -0.4, front - 0.4, front - 0.2, '#565d67', 0.03);
    for (const dx of [-0.66, 0.66]) {
      for (const z of [front - 0.62, far + 0.62]) {
        kit.put('metal', new CylinderGeometry(0.36, 0.36, 0.11, 24), '#474d56', { position: [x + dx, RAIL_TOP + 0.36, z], rotation: [Math.PI / 2, 0, 0] });
        kit.put('metal', new CylinderGeometry(0.14, 0.14, 0.14, 14), '#9aa0a8', { position: [x + dx, RAIL_TOP + 0.36, z], rotation: [Math.PI / 2, 0, 0] });
      }
    }
  }
  const [a, b] = [car.from + 2.8, car.to - 2.8];
  if (b - a > 1) {
    const third = (b - a) / 3;
    for (let i = 0; i < 3; i++) kit.box('paint', a + i * third + 0.06, a + (i + 1) * third - 0.06, -0.78 + (i % 2) * 0.08, -0.42, front - 0.55, front - 0.14, i % 2 ? '#6b727c' : '#565d67', 0.05);
  }
}

function leaf(kit, x, side_, layout) {
  const { front, doorHigh, half } = layout;
  const [a, b] = [Math.min(x, x + side_ * half), Math.max(x, x + side_ * half)];
  const [z0, z1] = [front - 0.075, front - 0.025];
  kit.box('satin', a, b, 0.02, SILL, z0, z1, PAINT, 0.012);
  kit.box('satin', a, b, HEAD - 0.02, doorHigh, z0, z1, PAINT, 0.012);
  for (const edge of [a, b - 0.085]) kit.box('satin', edge, edge + 0.085, SILL, HEAD - 0.02, z0, z1, PAINT, 0.012);
  kit.box('pane', a + 0.085, b - 0.085, SILL, HEAD - 0.02, z0 + 0.022, z0 + 0.028, GLASS, 0);
  kit.box('satin', a + 0.01, b - 0.01, BAND[0], BAND[1], z1 - 0.004, z1 + 0.004, PALETTE.tint, 0.003);
  const meet = side_ < 0 ? b : a;
  kit.box('paint', meet - 0.018, meet + 0.018, 0.02, doorHigh, z0 - 0.004, z1 + 0.006, PALETTE.dark, 0.008);
  const knob = meet + side_ * 0.1;
  kit.box('metal', knob - 0.018, knob + 0.018, 1.0, 1.32, z1, z1 + 0.02, PALETTE.dark, 0.008);
}

export function createTrain(level, materials) {
  const layout = trainLayout(level);
  const group = new Group();
  const body = createKit();
  layout.cars.forEach((car, i) => {
    side(body, car, layout);
    interior(body, car, layout);
    shell(body, car, layout, i, layout.cars.length);
    running(body, car, layout);
  });
  for (let i = 1; i < layout.cars.length; i++) {
    const [a, b] = [layout.cars[i - 1].to, layout.cars[i].from];
    for (let k = 0; k < 4; k++) body.box('paint', a + (k * (b - a)) / 4, a + ((k + 0.7) * (b - a)) / 4, 0.05, layout.high - 0.12, layout.far + 0.14, layout.front - 0.1, PALETTE.dark, 0.02);
  }
  group.add(...body.meshes(materials));

  const leaves = layout.doors.flatMap((x, door) => [-1, 1].map((way) => {
    const kit = createKit();
    leaf(kit, x, way, layout);
    const holder = new Group();
    holder.add(...kit.meshes(materials));
    Object.assign(holder.userData, { way, door });
    group.add(holder);
    return holder;
  }));
  // Only the meshes: a leaf's holder has to go on taking its place as the doors slide.
  for (const each of [group, ...leaves].flatMap((holder) => holder.children)) if (each.isMesh) each.matrixAutoUpdate = false;
  group.visible = false;

  return {
    group,
    layout,
    update(fight, time) {
      group.visible = fight.trainAt !== null && time >= fight.trainAt;
      if (!group.visible) return;
      const { along, open } = trainAt(level, time - fight.trainAt, fight.opened);
      group.position.x = along;
      for (const holder of leaves) holder.position.x = holder.userData.way * open[holder.userData.door];
    },
  };
}
