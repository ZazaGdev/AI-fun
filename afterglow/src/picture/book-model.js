import { createKit } from './build.js';
import { PALETTE } from './colours.js';

export const BOOK = { wide: 0.17, high: 0.055, long: 0.23 };

// Near black with white pages, as all that can be used. The glove counts on the spine lying toward -x.
export function bookGeometry() {
  const kit = createKit();
  const [x, y, z] = [BOOK.wide / 2, BOOK.high / 2, BOOK.long / 2];
  const page = '#f3efe4';
  const line = PALETTE.tintDeep;
  for (const [from, to] of [[y - 0.008, y], [-y, -y + 0.008]]) kit.box('book', -x, x, from, to, -z, z, PALETTE.black, 0.003);
  kit.box('book', -x, -x + 0.012, -y, y, -z, z, PALETTE.black, 0.005);
  kit.box('book', -x + 0.01, x - 0.006, -y + 0.007, y - 0.007, -z + 0.006, z - 0.006, page, 0.002);
  for (const at of [-0.006, 0.004]) kit.box('book', -x + 0.01, x - 0.0055, at, at + 0.0012, -z + 0.0055, z - 0.0055, '#c9c6bd', 0);
  for (const at of [-0.011, 0.006]) kit.box('book', -x - 0.0006, -x + 0.001, at, at + 0.005, -z + 0.012, z - 0.012, line, 0);
  kit.box('book', -x + 0.02, -x + 0.025, y, y + 0.0006, -z + 0.012, z - 0.012, line, 0);
  return kit.geometry('book');
}
