import { describe, expect, it } from 'vitest';
import { BOX, SIGNS, SPAN, TEXELS, bakeSigns, distanceTo } from '../src/things/numerals.js';

const STEP = 0.01;
const [WIDE, HIGH] = BOX;

function area(sign) {
  const inside = new Set();
  for (let x = -WIDE / 2; x <= WIDE / 2; x += STEP) {
    for (let y = -HIGH / 2; y <= HIGH / 2; y += STEP) if (distanceTo(sign, x, y) < 0) inside.add(`${x.toFixed(3)},${y.toFixed(3)}`);
  }
  return inside;
}

function reachesEdge(sign, fromX, fromY) {
  const seen = new Set();
  const stack = [[Math.round(fromX / STEP), Math.round(fromY / STEP)]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const key = `${i},${j}`;
    if (seen.has(key) || distanceTo(sign, i * STEP, j * STEP) <= 0) continue;
    seen.add(key);
    if (Math.abs(i * STEP) > WIDE / 2 + 0.05 || Math.abs(j * STEP) > HIGH / 2 + 0.05) return true;
    stack.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  return false;
}

describe('the numerals', () => {
  it('have every sign fitting its box, and no sign empty', () => {
    for (const sign of SIGNS.keys()) {
      for (let t = -0.62; t <= 0.62; t += STEP) {
        for (const [x, y] of [[WIDE / 2 + 0.006, t], [-WIDE / 2 - 0.006, t], [t, HIGH / 2 + 0.006], [t, -HIGH / 2 - 0.006]]) {
          expect(distanceTo(sign, x, y), `${SIGNS[sign]} at ${x}, ${y}`).toBeGreaterThan(0);
        }
      }
      expect(area(sign).size, SIGNS[sign]).toBeGreaterThan(100);
    }
  });

  it('are about as bold as enamel street signs', () => {
    let wide = 0;
    for (let x = -WIDE / 2; x < 0; x += 0.002) if (distanceTo(0, x, 0) < 0) wide += 0.002;
    expect(wide).toBeGreaterThan(0.15);
    expect(wide).toBeLessThan(0.19);
  });

  it('never jump from one point to the next', () => {
    const near = 0.004;
    for (const sign of SIGNS.keys()) {
      for (let y = -HIGH / 2; y <= HIGH / 2; y += near) {
        for (let x = -WIDE / 2; x <= WIDE / 2; x += near) {
          const here = distanceTo(sign, x, y);
          const most = Math.max(Math.abs(distanceTo(sign, x + near, y) - here), Math.abs(distanceTo(sign, x, y + near) - here));
          expect(most, `${SIGNS[sign]} at ${x}, ${y}: a jump shows as saw teeth, give both sides of the cut the same distance in toArc`).toBeLessThan(near * 1.01);
        }
      }
    }
  });

  it('leave the inside of 0, 4, 6, 8 and 9 open', () => {
    const inside = { 0: [[0, 0]], 4: [[-0.02, -0.01]], 6: [[0, -0.2]], 8: [[0, 0.22], [0, -0.19]], 9: [[0, 0.2]] };
    for (const [sign, points] of Object.entries(inside)) {
      for (const [x, y] of points) {
        expect(distanceTo(Number(sign), x, y), `${sign} at ${x}, ${y}`).toBeGreaterThan(0.02);
        expect(reachesEdge(Number(sign), x, y), `the counter of ${sign} at ${x}, ${y} is shut`).toBe(false);
      }
    }
  });

  it('are not alike: no two share more than 70 % of their area', () => {
    const areas = [...SIGNS.keys()].map(area);
    for (let a = 0; a < areas.length; a++) {
      for (let b = a + 1; b < areas.length; b++) {
        let both = 0;
        for (const point of areas[a]) if (areas[b].has(point)) both++;
        const share = both / (areas[a].size + areas[b].size - both);
        expect(share, `${SIGNS[a]} and ${SIGNS[b]}`).toBeLessThan(0.7);
      }
    }
  });

  it('are baked as distances, one layer a sign, with the middle grey on the edge', () => {
    const data = bakeSigns();
    expect(data.length).toBe(TEXELS * TEXELS * SIGNS.length);
    const at = (sign, x, y) => {
      const i = Math.round((x / SPAN + 0.5) * TEXELS - 0.5);
      const j = Math.round((y / SPAN + 0.5) * TEXELS - 0.5);
      return data[(sign * TEXELS + j) * TEXELS + i];
    };
    expect(at(1, 0.07, 0)).toBeLessThan(100);
    expect(at(1, -0.25, -0.2)).toBeGreaterThan(200);
  });
});
