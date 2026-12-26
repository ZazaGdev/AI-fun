import { CanvasTexture, LinearMipmapLinearFilter, MeshStandardNodeMaterial, SRGBColorSpace } from 'three/webgpu';
import { attribute, float, mix, normalize, positionWorld, smoothstep, texture, transformNormalToView, varying, vec2 } from 'three/tsl';
import { dusted } from '../materials/dusted.js';
import { shaken } from '../materials/shaken.js';

export const NAMES = [
  'MAREVA', 'CASA LUMO', 'BAR SOLENTO', 'PANETERIA ORLA', 'FERRO & FIL', 'OTTICA VISTA', 'HOTEL MIRADOR', 'PESCA NORDA', 'CAFE TERRAMAR', 'FARMACIA', 'GELATO NIVO', 'LIBRO AZUR',
  'MODA RIVA', 'TABACO 17', 'FRUTERIA SOL', 'TALLER BRUNO', 'SURF KARO', 'PIZZA ALBERO', 'BANCO COSTAL', 'LAVANDERIA', 'RISTORO PORTO', 'KIOSKO LUZ', 'ELETTRO VOLT', 'FLORA MINA',
];
const LOOKS = [['#8f2a22', '#f1e6cf'], ['#1f4a5c', '#f3efe2'], ['#e9e2cf', '#7a2a1d'], ['#2d5a3a', '#f0e8c8'], ['#d9a33a', '#2b2118'], ['#23262b', '#e4d9bd'], ['#f0eee6', '#1d4f7c'], ['#5a3a28', '#f2dfb4']];
const FACES = ['bold 74px Georgia', 'bold 70px Arial', 'italic bold 72px Georgia', '66px Trebuchet MS', 'bold 68px Verdana'];
const [WIDE, HIGH] = [2048, 2048];
const [CELL_W, CELL_H] = [512, 128];

export function createSigns() {
  const canvas = document.createElement('canvas');
  canvas.width = WIDE;
  canvas.height = HIGH;
  const c = canvas.getContext('2d');
  c.fillStyle = '#d8d4c8';
  c.fillRect(0, 0, WIDE, HIGH);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const cells = [];
  const cell = (x, y, w, h, draw) => {
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.translate(x, y);
    draw(w, h);
    c.restore();
    cells.push([(x + 2) / WIDE, 1 - (y + h - 2) / HIGH, (x + w - 2) / WIDE, 1 - (y + 2) / HIGH]);
    return cells.length - 1;
  };
  const names = NAMES.map((name, i) => cell((i % 4) * CELL_W, Math.floor(i / 4) * CELL_H, CELL_W, CELL_H, (w, h) => {
    const [ground, ink] = LOOKS[(i * 5) % LOOKS.length];
    c.fillStyle = ground;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = ink;
    c.lineWidth = 3;
    if (i % 3 === 0) c.strokeRect(10, 10, w - 20, h - 20);
    c.fillStyle = ink;
    c.font = FACES[i % FACES.length];
    c.fillText(name, w / 2, h / 2 + 4, w - 50);
  }));
  const top = 6 * CELL_H;
  const plates = Array.from({ length: 24 }, (_, i) => cell((i % 8) * 256, top + Math.floor(i / 8) * 64, 256, 64, (w, h) => {
    c.fillStyle = '#e9e8e0';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#2a4a86';
    c.fillRect(0, 0, 22, h);
    c.strokeStyle = '#22252a';
    c.lineWidth = 4;
    c.strokeRect(3, 3, w - 6, h - 6);
    c.fillStyle = '#17191c';
    c.font = 'bold 50px Arial';
    const letter = (k) => 'ABCDFGHKLMPRSTVX'[(i * 7 + k * 5) % 16];
    c.fillText(`${letter(1)}${letter(2)} ${String((i * 397 + 113) % 1000).padStart(3, '0')} ${letter(3)}`, w / 2 + 10, h / 2 + 3, w - 50);
  }));
  const board = top + 3 * 64;
  const posters = Array.from({ length: 8 }, (_, i) => cell(i * 256, board, 256, 384, (w, h) => {
    const [ground, ink] = LOOKS[(i * 3 + 1) % LOOKS.length];
    c.fillStyle = ground;
    c.fillRect(0, 0, w, h);
    c.fillStyle = ink;
    c.font = 'bold 40px Georgia';
    c.fillText(['MENU', 'OFERTA', 'FESTA', 'REGATA', 'MENU', 'NUOVO', 'MERCATO', 'CIRCO'][i], w / 2, 46, w - 30);
    if (i % 2) {
      c.beginPath();
      c.arc(w / 2, h * 0.5, 66, 0, 7);
      c.fill();
      c.fillRect(30, h * 0.76, w - 60, 10);
      c.fillRect(56, h * 0.83, w - 112, 8);
    } else for (let k = 0; k < 9; k++) c.fillRect(28, 96 + k * 30, 90 + ((k * 53) % 100), 7);
  }));
  const road = board + 384;
  const round = (i, ground, rim, draw) => cell(i * 256, road, 256, 256, (w, h) => {
    c.fillStyle = rim;
    c.fillRect(0, 0, w, h);
    c.fillStyle = ground;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.39, 0, 7);
    c.fill();
    draw(w, h);
  });
  const signs = {
    stop: round(0, '#e9e6dd', '#a3201c', (w, h) => { c.fillStyle = '#a3201c'; c.fillRect(w * 0.2, h * 0.42, w * 0.6, h * 0.16); }),
    limit: round(1, '#ece9e0', '#a3201c', (w, h) => { c.fillStyle = '#17191c'; c.font = 'bold 120px Arial'; c.fillText('30', w / 2, h / 2 + 8); }),
    parking: round(2, '#27508c', '#27508c', (w, h) => { c.fillStyle = '#eceae2'; c.font = 'bold 190px Arial'; c.fillText('P', w / 2, h / 2 + 12); }),
    none: round(3, '#27508c', '#a3201c', (w, h) => { c.strokeStyle = '#a3201c'; c.lineWidth = 26; c.beginPath(); c.moveTo(w * 0.2, h * 0.2); c.lineTo(w * 0.8, h * 0.8); c.stroke(); }),
  };
  const picture = new CanvasTexture(canvas);
  Object.assign(picture, { colorSpace: SRGBColorSpace, anisotropy: 8, minFilter: LinearMipmapLinearFilter, generateMipmaps: true });
  return { picture, cells, names, plates, posters, signs, corners: (i) => { const [a, b, d, e] = cells[i]; return [[d, b, 0, 0], [a, b, 0, 0], [a, e, 0, 0], [d, e, 0, 0]]; } };
}

export function createSignMaterial(signs, fields, pieces) {
  const material = new MeshStandardNodeMaterial();
  const nodes = pieces.nodes(fields.strike, { glass: true });
  material.positionNode = nodes.position(shaken(fields, nodes));
  const n = normalize(nodes.normal);
  const p = positionWorld;
  const uv = varying(attribute('extra', 'vec4')).xy;
  const old = texture(fields.chop, vec2(p.x.add(p.z), p.y).div(3.1).add(nodes.seed)).a.mul(0.5).add(0.5).toVar();
  const seen = texture(signs.picture, uv).rgb;
  const faded = mix(seen, seen.mul(0.55).add(0.16), smoothstep(0.35, 0.9, old).mul(0.5)).mul(mix(1, 0.7, smoothstep(0.75, 0.9, old)));
  const got = dusted(fields, { p, n, color: faded, rough: float(0.45).add(old.mul(0.25)) });
  material.colorNode = got.color;
  material.roughnessNode = got.rough;
  material.normalNode = transformNormalToView(n);
  return material;
}
