import { CanvasTexture, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, TorusGeometry, CubicBezierCurve3, TubeGeometry, Vector3 } from 'three';
import { colourOf, chamferBox } from '../build.js';
import { PALETTE } from '../colours.js';
import { hash } from '../hash.js';

function hang(kit, x, z, from, to, spread) {
  for (const dx of [-spread, spread]) kit.rod('metal', [x + dx, from, z], [x + dx, to, z], 0.011, PALETTE.dark, 6);
}

function lamps(kit) {
  for (const x of [-11, -6.4, -0.8, 4.4, 10.9]) {
    for (const z of [-2.2, 2.2]) {
      hang(kit, x, z, 3.86, 4.2, 0.45);
      kit.box('metal', x - 0.65, x + 0.65, 3.8, 3.87, z - 0.085, z + 0.085, PALETTE.grey, 0.025);
      kit.box('lamp', x - 0.61, x + 0.61, 3.775, 3.8, z - 0.065, z + 0.065, '#f3f1e8', 0.012);
    }
  }
}

function cables(kit) {
  const sag = (a, b, drop, radius = 0.012) => {
    const [from, to] = [new Vector3(...a), new Vector3(...b)];
    const down = new Vector3(0, -drop, 0);
    const curve = new CubicBezierCurve3(from, from.clone().lerp(to, 0.3).add(down), from.clone().lerp(to, 0.7).add(down), to);
    kit.put('paint', new TubeGeometry(curve, 18, radius, 5), PALETTE.dark);
  };
  for (const z of [-2.36, 2.36]) for (let x = -12.9; x < 12; x += 6) sag([x, 4.24, z], [x + 6, 4.24, z], 0.22);
  sag([-9, 4.2, -2.3], [-9, 4.2, 2.3], 0.28);
  sag([3, 4.2, -2.3], [3, 4.2, 2.3], 0.22);
}

function horns(kit) {
  for (const [x, z, side] of [[-9, -2.2, 1], [3, 2.2, -1], [9, -2.2, 1]]) {
    const at = z + side * 0.24;
    kit.box('metal', x - 0.05, x + 0.05, 3.28, 3.4, Math.min(z, at), Math.max(z, at), PALETTE.grey, 0.012);
    kit.put('satin', new CylinderGeometry(0.15, 0.06, 0.24, 20), PALETTE.white, { position: [x, 3.34, at + side * 0.08], rotation: [side * Math.PI / 2, 0, 0] });
    kit.put('paint', new CylinderGeometry(0.125, 0.125, 0.012, 20), PALETTE.dark, { position: [x, 3.34, at + side * 0.2], rotation: [Math.PI / 2, 0, 0] });
  }
}

function bins(kit) {
  for (const [x, z] of [[-12.76, 3.45], [12.76, -3.3], [12.76, 3.45]]) {
    kit.turned('satin', x, z, [[0, 0.04], [0.19, 0.04], [0.21, 0.1], [0.21, 0.78], [0.19, 0.82], [0, 0.82]], PALETTE.cool, 20);
    kit.turned('metal', x, z, [[0.215, 0.6], [0.228, 0.62], [0.228, 0.68], [0.215, 0.7]], PALETTE.tintDeep, 20);
    kit.turned('metal', x, z, [[0.12, 0.82], [0.12, 0.9], [0.23, 0.92], [0.23, 0.96], [0, 1.0]], PALETTE.dark, 20);
  }
}

function plant(kit, n, x, y, z, along) {
  kit.box('paint', x - along / 2, x + along / 2, y, y + 0.26, z - 0.14, z + 0.14, PALETTE.wall, 0.035);
  kit.box('paint', x - along / 2 + 0.03, x + along / 2 - 0.03, y + 0.25, y + 0.268, z - 0.11, z + 0.11, PALETTE.dark, 0.004);
  const greens = ['#7fa287', '#94b497', '#6b9379', '#a9c3a4'];
  for (let i = 0; i < along * 34; i++) {
    const size = 0.045 + hash(n, i) * 0.05;
    kit.put('leaf', new IcosahedronGeometry(1, 0), greens[i % 4], {
      position: [x + (hash(n, i + 90) - 0.5) * (along - 0.12), y + 0.3 + hash(n, i + 180) ** 2 * 0.24, z + (hash(n, i + 270) - 0.5) * 0.18],
      scale: [size, size * 0.62, size * 0.85],
      rotation: [hash(n, i + 1) * 6, hash(n, i + 2) * 6, hash(n, i + 3) * 6],
    });
  }
}

function planters(kit) {
  kit.box('paint', -13, 13, 0.55, 0.66, 4.25, 4.66, PALETTE.cool, 0.02);
  for (let i = 0; i < 11; i++) plant(kit, i, -11.8 + i * 2.36, 0.66, 4.46, 1.35);
  for (let i = 0; i < 6; i++) plant(kit, i + 20, -10 + i * 4.1, 0.34, -7.55, 1.5);
}

function words(text, width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  draw(pen, text);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

// The one place in the station with words on it.
function sign(kit, group) {
  const [x, y, z] = [-1.3, 3.3, -2.2];
  hang(kit, x, z, y + 0.2, 4.2, 0.55);
  kit.box('satin', x - 0.82, x + 0.82, y - 0.2, y + 0.2, z - 0.045, z + 0.045, PALETTE.dark, 0.025);
  const texture = words('FIRST TRAIN', 1024, 224, (pen, text) => {
    pen.fillStyle = '#f4f3ef';
    pen.fillRect(0, 0, 1024, 224);
    pen.fillStyle = '#6fa9a2';
    pen.fillRect(0, 196, 1024, 28);
    pen.fillStyle = '#2a2f37';
    pen.font = '600 104px "Segoe UI", system-ui, sans-serif';
    pen.textBaseline = 'middle';
    pen.textAlign = 'left';
    pen.letterSpacing = '10px';
    pen.fillText(text, 56, 102);
    pen.lineWidth = 20;
    pen.strokeStyle = '#2a2f37';
    pen.beginPath();
    pen.moveTo(840, 102);
    pen.lineTo(968, 102);
    pen.moveTo(920, 58);
    pen.lineTo(968, 102);
    pen.lineTo(920, 146);
    pen.stroke();
  });
  const material = new MeshStandardMaterial({ map: texture, roughness: 0.6, emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: 0.16 });
  for (const side of [1, -1]) {
    const face = new Mesh(new PlaneGeometry(1.56, 0.34), material);
    face.position.set(x, y, z + side * 0.048);
    face.rotation.y = side > 0 ? 0 : Math.PI;
    group.add(face);
  }
}

function board(kit) {
  const [x, y, z] = [1.6, 3.42, 2.2];
  hang(kit, x, z, y + 0.3, 4.2, 0.75);
  kit.box('satin', x - 1.05, x + 1.05, y - 0.3, y + 0.3, z - 0.06, z + 0.06, PALETTE.dark, 0.025);
  for (const side of [1, -1]) {
    const face = (u0, u1, v0, v1, hex) => kit.box('lamp', x + u0, x + u1, y + v0, y + v1, z + side * 0.06 - 0.003, z + side * 0.06 + 0.003, hex, 0);
    for (let row = 0; row < 4; row++) {
      const v = 0.17 - row * 0.125;
      face(-0.96, -0.72, v, v + 0.065, '#b9d9d3');
      face(-0.62, -0.62 + 0.5 + hash(row, 41) * 0.6, v, v + 0.065, '#8d98a5');
      face(0.72, 0.96, v, v + 0.065, row ? '#57606c' : '#d8ece8');
    }
  }
}

// Its hands run with world time, so they stand nearly still when the bullets do.
function clock(kit, group) {
  const [x, y, z] = [6.2, 3.38, -2.2];
  hang(kit, x, z, y + 0.33, 4.2, 0.1);
  const turned = [Math.PI / 2, 0, 0];
  kit.put('satin', new CylinderGeometry(0.36, 0.36, 0.13, 40), PALETTE.dark, { position: [x, y, z], rotation: turned });
  kit.put('metal', new TorusGeometry(0.345, 0.022, 10, 48), PALETTE.grey, { position: [x, y, z + 0.066] });
  kit.put('metal', new TorusGeometry(0.345, 0.022, 10, 48), PALETTE.grey, { position: [x, y, z - 0.066] });
  const hands = [];
  for (const side of [1, -1]) {
    kit.put('paint', new CylinderGeometry(0.325, 0.325, 0.006, 40), '#f6f5f1', { position: [x, y, z + side * 0.067], rotation: turned });
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const long = i % 3 ? 0.035 : 0.07;
      const radius = 0.3 - long / 2;
      kit.slab('paint', [x + Math.sin(angle) * radius, y + Math.cos(angle) * radius, z + side * 0.072], [i % 3 ? 0.012 : 0.022, long, 0.004], PALETTE.dark, [0, 0, -angle], 0);
    }
    const hand = (wide, long, hex, depth) => {
      const geometry = chamferBox(wide, long, 0.006, 0.002);
      geometry.translate(0, long * 0.38, 0);
      const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: colourOf(hex), roughness: 0.5 }));
      mesh.position.set(x, y, z + side * depth);
      group.add(mesh);
      return mesh;
    };
    hands.push({ side, hour: hand(0.026, 0.19, PALETTE.black, 0.078), minute: hand(0.018, 0.28, PALETTE.black, 0.085), second: hand(0.007, 0.31, PALETTE.tintDeep, 0.092) });
  }
  return (time) => {
    const seconds = (7 * 60 + 4) * 60 + 38 + time;
    for (const each of hands) {
      each.hour.rotation.z = (-each.side * seconds * Math.PI * 2) / 43200;
      each.minute.rotation.z = (-each.side * seconds * Math.PI * 2) / 3600;
      each.second.rotation.z = (-each.side * seconds * Math.PI * 2) / 60;
    }
  };
}

export function buildFittings(kit) {
  const group = new Group();
  lamps(kit);
  cables(kit);
  horns(kit);
  bins(kit);
  planters(kit);
  sign(kit, group);
  board(kit);
  return { group, tick: clock(kit, group) };
}
