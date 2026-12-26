import { PALETTE } from '../colours.js';
import { ROOM } from './colours.js';
import { prism } from './shapes.js';

const CARD = '#f6f1e2';
const INK = '#8a93a2';

// A small metal frame with a card in it, on a face that looks along +z, or along x for `axis` x. `face` is that face and
// `out` which way it looks. The two bars stand for writing.
export function labelHolder(kit, axis, face, out, along, y, wide, high) {
  const box = (key, d0, d1, a0, a1, y0, y1, hex, bevel = 0.002) => {
    const [a, b] = [face + out * d0, face + out * d1].sort((p, q) => p - q);
    if (axis === 'z') kit.box(key, a0, a1, y0, y1, a, b, hex, bevel);
    else kit.box(key, a, b, y0, y1, a0, a1, hex, bevel);
  };
  const [a, b] = [along - wide / 2, along + wide / 2];
  box('metal', 0, 0.012, a, b, y - high / 2, y + high / 2, PALETTE.grey, 0.004);
  box('paint', 0.012, 0.014, a + 0.014, b - 0.014, y - high / 2 + 0.014, y + high / 2 - 0.014, CARD, 0);
  box('paint', 0.014, 0.0148, a + 0.035, a + wide * 0.72, y + high * 0.08, y + high * 0.08 + 0.012, INK, 0);
  box('paint', 0.014, 0.0148, a + 0.035, a + wide * 0.52, y - high * 0.2, y - high * 0.2 + 0.009, INK, 0);
}

// A shape and no word, so that rows can be told apart: a triangle, a square or a disc, on a face that looks along x.
export function shapeSign(kit, kind, face, out, z, y, size) {
  const h = size / 2;
  const corners = [
    () => [[face, y - h, z - h], [face, y - h, z + h], [face, y + h, z]],
    () => [[face, y - h, z - h], [face, y - h, z + h], [face, y + h, z + h], [face, y + h, z - h]],
    () => Array.from({ length: 16 }, (_, i) => [face, y + Math.sin((i / 8) * Math.PI) * h, z + Math.cos((i / 8) * Math.PI) * h]),
  ][kind % 3]();
  kit.put('satin', prism(corners, [out * 0.008, 0, 0]), ROOM.tintDeep);
}
