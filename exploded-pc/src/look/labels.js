import { MeshStandardNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { texture, uv } from 'three/tsl';
import { canvasTexture } from '../build/kit.js';

const LIGHT = '#c9cdd6';
const DARK = '#24262b';
// Every printed name on the small parts, in one picture: a picture each would be a draw each.
const TEXTS = {
  cpuMaker: ['AMD Ryzen', DARK, 800],
  cpuName: ['7 9800X3D', DARK, 700],
  cpuMade: ['100-000001084', DARK, 400],
  ramName: ['TRIDENT Z5 RGB', LIGHT, 800],
  ramMaker: ['G.SKILL', LIGHT, 700],
  ssdMaker: ['SAMSUNG', LIGHT, 800],
  ssdPro: ['9100 PRO  1TB', LIGHT, 600],
  ssdEvo: ['990 EVO  2TB', LIGHT, 600],
  ssdKind: ['NVMe  M.2  PCIe', LIGHT, 400],
  board: ['ROG STRIX', LIGHT, 800],
  m2: ['M.2  PCIe 5.0', LIGHT, 600],
  strix: ['STRIX', LIGHT, 800],
  geforce: ['GEFORCE RTX', LIGHT, 800],
  msi: ['msi', LIGHT, 'italic 800'],
  radiator: ['THERMALRIGHT', LIGHT, 600],
  diskMaker: ['SEAGATE', DARK, 800],
  diskName: ['EXOS X18   18TB', DARK, 700],
  diskKind: ['7200 RPM   SATA 6Gb/s   HELIUM', DARK, 400],
  psuMaker: ['ASUS  TUF GAMING', LIGHT, 800],
  psuName: ['1200W   80 PLUS GOLD', LIGHT, 600],
  psuRating: ['AC 100-240V  50/60Hz  DC 12V 100A', DARK, 600],
  psuSockets: ['CPU    PCIe    16 PIN    SATA', LIGHT, 600],
};
const WIDE = 1024;
const ROW = 80;
const widths = {};
let map = null;

export function createLabels() {
  const names = Object.keys(TEXTS);
  map ??= canvasTexture(WIDE, ROW * names.length, (pen) => {
    pen.textBaseline = 'middle';
    names.forEach((name, i) => {
      const [text, colour, weight] = TEXTS[name];
      pen.font = `${weight} ${ROW * 0.72}px Arial, Helvetica, sans-serif`;
      pen.fillStyle = colour;
      pen.fillText(text, 4, ROW * (i + 0.5));
      widths[name] = Math.ceil(pen.measureText(text).width) + 8;
    });
  });
  const material = new MeshStandardNodeMaterial({ metalness: 0.2, roughness: 0.45 });
  const print = texture(map, uv());
  material.colorNode = print.rgb;
  material.opacityNode = print.a;
  material.emissiveNode = print.rgb.mul(0.1);
  material.alphaTest = 0.45;
  material.userData = { cast: false };
  return { material };
}

export function label(name, high) {
  const i = Object.keys(TEXTS).indexOf(name);
  const rows = Object.keys(TEXTS).length;
  const geometry = new PlaneGeometry((high * widths[name]) / ROW, high);
  const at = geometry.getAttribute('uv');
  for (let k = 0; k < at.count; k++) at.setXY(k, (at.getX(k) * widths[name]) / WIDE, 1 - (i + 1 - at.getY(k)) / rows);
  return geometry;
}
