import { MeshStandardNodeMaterial } from 'three/webgpu';
import { texture, uv } from 'three/tsl';
import { canvasTexture } from '../build/kit.js';
import { BOARD, ON_BOARD, SOCKET, SOCKET_FRAME } from '../build/sizes.js';

const PER_MM = 8;

// A fixed sequence, so that the board is the same board at every load.
function dice(seed) {
  let n = seed;
  return () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
}

function draw(pen) {
  const [left, top] = [BOARD.at[0] - BOARD.length / 2, BOARD.at[1] + BOARD.height / 2];
  const X = (x) => (x - left) * PER_MM;
  const Y = (y) => (top - y) * PER_MM;
  const area = (x0, y0, x1, y1, colour) => {
    pen.fillStyle = colour;
    pen.fillRect(X(x0), Y(y1), (x1 - x0) * PER_MM, (y1 - y0) * PER_MM);
  };
  const random = dice(7);
  area(left, top - BOARD.height, left + BOARD.length, top, '#0a0b10');

  pen.lineWidth = 0.35 * PER_MM;
  for (let k = 0; k < 90; k++) {
    let x = left + random() * BOARD.length;
    let y = top - random() * BOARD.height;
    const lanes = 2 + Math.floor(random() * 6);
    const turns = [random() * 40 + 8, random() * 24 + 6, random() * 40 + 8];
    const [sx, sy] = [random() < 0.5 ? -1 : 1, random() < 0.5 ? -1 : 1];
    const flat = random() < 0.5;
    pen.strokeStyle = random() < 0.3 ? '#1d2230' : '#151924';
    for (let lane = 0; lane < lanes; lane++) {
      const off = lane * 0.9;
      const points = flat
        ? [[x, y + off], [x + sx * turns[0] - off * 0.4, y + off], [x + sx * (turns[0] + turns[1]) - off * 0.4, y + off + sy * turns[1]], [x + sx * (turns[0] + turns[1] + turns[2]), y + off + sy * turns[1]]]
        : [[x + off, y], [x + off, y + sy * turns[0] - off * 0.4], [x + off + sx * turns[1], y + sy * (turns[0] + turns[1]) - off * 0.4], [x + off + sx * turns[1], y + sy * (turns[0] + turns[1] + turns[2])]];
      pen.beginPath();
      points.forEach(([a, b], i) => pen[i ? 'lineTo' : 'moveTo'](X(a), Y(b)));
      pen.stroke();
    }
  }
  for (let k = 0; k < 1500; k++) {
    const [x, y] = [left + random() * BOARD.length, top - random() * BOARD.height];
    pen.fillStyle = '#262b38';
    pen.beginPath();
    pen.arc(X(x), Y(y), 0.45 * PER_MM, 0, Math.PI * 2);
    pen.fill();
  }
  for (let k = 0; k < 520; k++) {
    const [x, y] = [left + 4 + random() * (BOARD.length - 8), top - 4 - random() * (BOARD.height - 8)];
    const [w, h] = random() < 0.5 ? [2, 1] : [1, 2];
    area(x, y, x + w, y + h, '#6d7078');
    area(x + w * 0.25, y + h * 0.25, x + w * 0.75, y + h * 0.75, random() < 0.5 ? '#111216' : '#4a3424');
  }

  const [ix0, iy0, ix1, iy1] = SOCKET_FRAME.inner;
  area(ix0, iy0, ix1, iy1, '#101116');
  for (let x = SOCKET[0] - 17.5; x <= SOCKET[0] + 17.5; x += 0.95) {
    for (let y = SOCKET[1] - 17.5; y <= SOCKET[1] + 17.5; y += 0.95) {
      if (Math.abs(x - SOCKET[0]) > 5 || Math.abs(y - SOCKET[1]) > 5) area(x, y, x + 0.45, y + 0.55, '#b9904a');
    }
  }

  pen.strokeStyle = '#3d424e';
  pen.lineWidth = 0.3 * PER_MM;
  for (const [x0, y0, x1, y1] of Object.values(ON_BOARD)) pen.strokeRect(X(x0 - 1), Y(y1 + 1), (x1 - x0 + 2) * PER_MM, (y1 - y0 + 2) * PER_MM);

  pen.textBaseline = 'middle';
  const write = (text, x, y, size, colour = '#aeb3be', weight = 600) => {
    pen.font = `${weight} ${size * PER_MM}px Arial, Helvetica, sans-serif`;
    pen.fillStyle = colour;
    pen.fillText(text, X(x), Y(y));
  };
  write('ROG STRIX', -140, -140, 7, '#d8dbe2', 800);
  write('B850-F GAMING WIFI', -140, -147, 3.6);
  write('ASUS', -28, -140, 6, '#c3c7d0', 800);
  write('PCIEX16(G5)', -162, -20, 2.4);
  write('PCIEX16(G4)', -162, -133, 2.4);
  write('DDR5  A1  A2  B1  B2', -60, -13, 2.2);
  write('CPU_FAN', -96, 16, 2.2);
  write('AIO_PUMP', -30, 141, 2.2);
  write('CHA_FAN1', -140, -112, 2.2);
  write('M.2_1', -148, -10, 2.2);
  write('M.2_2', -148, -38, 2.2);
  write('SATA6G', 8, -84, 2.2);
  write('USB 3.2', 10, -10, 2.2);
  write('AUDIO', -203, -68, 2.6);
}

export function createBoardFace() {
  const map = canvasTexture(BOARD.length * PER_MM, BOARD.height * PER_MM, draw);
  const material = new MeshStandardNodeMaterial({ metalness: 0.15, roughness: 0.56 });
  material.colorNode = texture(map, uv()).rgb;
  material.userData = { cast: false };
  return material;
}
