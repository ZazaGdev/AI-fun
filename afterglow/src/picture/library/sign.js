import { CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';

const AT = [0, 2.9, -3.4];
const WIDE = 1.75;
const HIGH = 0.3;

// The one place in the reading room with words on it.
export function createSign(kit, env) {
  const [x, y, z] = AT;
  kit.box('satin', x - WIDE / 2 - 0.02, x + WIDE / 2 + 0.02, y - HIGH / 2 - 0.02, y + HIGH / 2 + 0.02, z, z + 0.02, PALETTE.grey, 0.006);
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 176;
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#f4f3ef';
  pen.fillRect(0, 0, 1024, 176);
  pen.fillStyle = ROOM.tintDeep;
  pen.fillRect(0, 158, 1024, 18);
  pen.fillStyle = '#242a34';
  pen.font = '400 84px "Segoe UI", sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.letterSpacing = '18px';
  pen.fillText('READING ROOM', 521, 82);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 16;
  const mesh = new Mesh(new PlaneGeometry(WIDE, HIGH), new MeshStandardMaterial({ map, roughness: 0.6, envMap: env, envMapIntensity: 0.14 }));
  mesh.position.set(x, y, z + 0.022);
  mesh.receiveShadow = true;
  mesh.name = 'sign';
  return mesh;
}
