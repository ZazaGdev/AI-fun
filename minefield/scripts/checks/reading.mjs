import { distanceTo } from '../../src/things/numerals.js';

export const gridOf = (wide, high) => Array.from({ length: 36 * 52 }, (_, i) => [((i % 36) / 35 - 0.5) * wide, (Math.floor(i / 36) / 51 - 0.5) * high]);

const shapeOf = (grid, sign) => grid.map(([x, y]) => Math.min(1, Math.max(0, 0.5 + distanceTo(sign, x, y) / 0.06)));

// Means taken out, because the sun and the shade must not decide which shape wins.
function likeness(a, b) {
  const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
  const [ma, mb] = [mean(a), mean(b)];
  let both = 0;
  let one = 0;
  let other = 0;
  for (let i = 0; i < a.length; i++) {
    both += (a[i] - ma) * (b[i] - mb);
    one += (a[i] - ma) ** 2;
    other += (b[i] - mb) ** 2;
  }
  return both / Math.sqrt(one * other || 1);
}

// Reads a picture whose ink is darker than its ground; give the light negated where the ink is the lighter one.
export function reader(grid, signs) {
  const shapes = signs.map((sign) => shapeOf(grid, sign));
  return (seen) => {
    const fits = shapes.map((shape) => likeness(seen, shape));
    return signs[fits.indexOf(Math.max(...fits))];
  };
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export function inkAndGround(seen, grid, sign, high) {
  const distance = grid.map(([x, y]) => distanceTo(sign, x, y));
  const ink = median(seen.filter((_, i) => distance[i] < -0.045));
  const ground = median(seen.filter((_, i) => distance[i] > 0.05 && Math.abs(grid[i][1]) < high));
  return { ink, ground };
}

export const lightAt = (page, hook, asks) => page.evaluate(async ({ hook, asks }) => {
  const t = window.__minefield;
  const data = await t.still(20);
  const image = await createImageBitmap(await (await fetch(data)).blob());
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, image.width, image.height).data;
  const linear = Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const light = (x, y) => {
    const at = (y * image.width + x) * 4;
    return 0.2126 * linear[pixels[at]] + 0.7152 * linear[pixels[at + 1]] + 0.0722 * linear[pixels[at + 2]];
  };
  const between = ([x, y]) => {
    const [ix, iy] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
    const [fx, fy] = [x - 0.5 - ix, y - 0.5 - iy];
    return (light(ix, iy) * (1 - fx) + light(ix + 1, iy) * fx) * (1 - fy) + (light(ix, iy + 1) * (1 - fx) + light(ix + 1, iy + 1) * fx) * fy;
  };
  return asks.map((args) => t[hook](...args).map(between));
}, { hook, asks });
