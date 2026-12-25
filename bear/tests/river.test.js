import { describe, expect, it } from 'vitest';
import { headAt, pawAt } from '../src/body/gait.js';
import { groundHeight } from '../src/place/ground-height.js';
import { KINDS } from '../src/place/layout.js';
import { END_U, LENGTH } from '../src/place/path.js';
import { settled } from '../src/place/river-dressing.js';
import { PAW_STONES, footing } from '../src/place/river-stones.js';
import { A_FROM, A_TO, APEX_U, FOOT, GRAVITY, LIP, LIP_DROP, WATER, flowLine, throwAt } from '../src/place/river-shape.js';

const STANDING = 30;
const BEFORE = [
  [-0.3, 2, 0.013553364],
  [0.3, 2, 0.001739221],
  [1.5, 2, 0.062954002],
  [0.088, 5.957, -0.068647726],
  [0.688, 5.957, -0.076686620],
  [1.888, 5.957, -0.028896467],
  [0.307, 8.901, -0.031116862],
  [0.907, 8.901, -0.022894905],
  [2.107, 8.901, 0.084243978],
  [-0.656, 11.74, -0.085342978],
  [-0.056, 11.74, -0.097527053],
  [1.144, 11.74, 0.015641889],
  [-0.87, 14.684, -0.039265344],
  [-0.27, 14.684, -0.035305350],
  [0.93, 14.684, -0.006155727],
  [-0.495, 16.136, -0.204603424],
  [0.105, 16.136, -0.199002958],
  [1.305, 16.136, -0.066373872],
];

describe('the lip of the falls', () => {
  it('is a horseshoe with the bear at its deepest point', () => {
    const deepest = LIP.reduce((best, p) => (p.u < best.u ? p : best));
    expect(Math.abs(deepest.x), 'move the points of CONTROL in river-shape.js so that the lip turns at the bear').toBeLessThan(0.9);
    expect(deepest.u).toBeGreaterThan(APEX_U - 0.2);
    for (const side of [-1, 1]) {
      const arm = LIP.filter((p) => p.x * side > 3.5);
      expect(Math.max(...arm.map((p) => p.u)) - APEX_U, 'an arm of the lip is too short: see CONTROL').toBeGreaterThan(5);
    }
    const eye = -headAt(STANDING).z;
    expect(APEX_U - eye).toBeGreaterThan(1.1);
    expect(APEX_U - eye).toBeLessThan(1.5);
  });
});

describe('the flow', () => {
  const lines = [];
  for (let a = A_FROM; a <= A_TO; a += 0.7) lines.push([a, flowLine(a)]);

  it('has a travel time that rises along every line', () => {
    for (const [a, rows] of lines) {
      for (let i = 1; i < rows.length; i++) expect(rows[i].tau, `travel time stands still at a ${a.toFixed(1)}, row ${i}: see flowLine`).toBeGreaterThan(rows[i - 1].tau);
    }
  });

  it('falls as fast as a thrown body', () => {
    for (const [a, rows] of lines) {
      const foot = rows[rows.length - 1];
      const want = Math.sqrt(throwAt(a) ** 2 + 2 * GRAVITY * (WATER - LIP_DROP - FOOT));
      expect(Math.abs(foot.speed / want - 1), 'the speed at the foot must be sqrt(v0^2 + 2 g h)').toBeLessThan(0.05);
      expect(foot.y).toBeCloseTo(FOOT, 3);
    }
  });
});

describe('the ledge', () => {
  it('has water 6 to 16 cm deep where the bear stands', () => {
    for (let x = -0.5; x <= 0.5; x += 0.1) {
      for (let ahead = 0.2; ahead <= 1.2; ahead += 0.1) {
        const deep = WATER - groundHeight(x, -(END_U + ahead));
        expect(deep, `depth at x ${x.toFixed(1)}, ${ahead.toFixed(1)} m ahead: see riverBed in ground-height.js`).toBeGreaterThan(0.06);
        expect(deep).toBeLessThan(0.16);
      }
    }
  });

  it('keeps the paws on the ground and in the water', () => {
    for (let paw = 0; paw < 2; paw++) {
      const [x, y, z] = pawAt(paw, STANDING).wrist;
      expect(y, 'a paw is under the ground at the ledge: see plant() in gait.js').toBeGreaterThan(groundHeight(x, z) + 0.02);
      expect(y - WATER, 'a paw stands above the water').toBeLessThan(0.08);
    }
  });

  it('sets each paw on its stone, just washed over', () => {
    PAW_STONES.forEach((stone, paw) => {
      const [x, , z] = pawAt(paw, STANDING).wrist;
      const under = footing(x, z - 0.09, groundHeight(x, z - 0.09));
      expect(Math.abs(under - WATER), 'the paw is not on its stone: see PAW_STONES in river-stones.js and STAND in gait.js').toBeLessThan(0.025);
      expect(Math.abs(stone.top - WATER)).toBeLessThan(0.02);
    });
  });

  it('has no stone hanging over a slope', () => {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 60; i++) {
        const [x, u, size, turn] = [side * (5.5 + (i % 6)), APEX_U - 2 + i * 0.4, 0.5 + (i % 4) * 0.3, i * 0.7];
        const { y } = settled('rock', x, u, size, turn);
        expect(groundHeight(x, -u) - y, `a stone at x ${x}, u ${u.toFixed(1)} is not sunk by a third: see settled in river-dressing.js`).toBeGreaterThan(KINDS.rock.tall * size * 0.33);
      }
    }
  });

  it('leaves the wood and the way as they were before the river', () => {
    // Numbers from before the river, because nothing else remembers what the ground was.
    for (const [x, u, want] of BEFORE) expect(groundHeight(x, -u), `ground at x ${x}, u ${u} has changed: zoneAt in river-shape.js starts too early`).toBeCloseTo(want, 6);
  });

  it('brings the eyes to the same place', () => {
    expect(headAt(STANDING).s).toBeCloseTo(LENGTH, 3);
  });
});
