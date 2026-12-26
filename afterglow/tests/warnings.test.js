import { describe, expect, it } from 'vitest';
import { WARN, warningsOf } from '../src/picture/warnings.js';
import { createBullet } from '../src/sim/bullets.js';
import { createThrowHint } from '../src/ui/hint.js';

const VIEW = { x: 0, z: 0, yaw: 0, pitch: 0, fov: 68, aspect: 16 / 9 };

function coming(turn, far = 4, aside = 0, more = {}) {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const at = [sin * far + cos * aside, 1.3, -cos * far + sin * aside];
  return { ...createBullet(1, 0, at, [-sin, 0, cos], 15, 0), ...more };
}
const marks = (bullets, view = VIEW, boxes = []) => warningsOf({ bullets, boxes }, view);

describe('the marks at the edge', () => {
  it('are for their bullets that will pass within a metre and cannot be seen', () => {
    expect(marks([coming(Math.PI)])).toHaveLength(1);
    expect(marks([coming(Math.PI, 4, 0.9)])).toHaveLength(1);
    expect(marks([coming(Math.PI, 4, 1.1)])).toEqual([]);
    expect(marks([coming(0)]), 'one in the picture needs no mark').toEqual([]);
    expect(marks([coming(Math.PI, 4, 0, { by: 'player' })])).toEqual([]);
    const gone = coming(Math.PI);
    gone.dir = gone.dir.map((each) => -each);
    expect(marks([gone]), 'one on its way out').toEqual([]);
    const wall = { min: [-2, 0, 1], max: [2, 3, 1.2] };
    expect(marks([coming(Math.PI)], VIEW, [wall]), 'one that a wall stops').toEqual([]);
  });

  it('stand on the side the bullet comes from, also after the player has turned', () => {
    const [behind] = marks([coming(Math.PI)]);
    expect([behind.x, behind.y]).toEqual([expect.closeTo(0, 6), expect.closeTo(-1, 6)]);
    const [right] = marks([coming(Math.PI / 2)]);
    expect([right.x, right.y]).toEqual([expect.closeTo(1, 6), expect.closeTo(0, 6)]);
    expect(marks([coming(-Math.PI / 2)])[0].x).toBeCloseTo(-1, 6);
    expect(marks([coming(Math.PI / 2)], { ...VIEW, yaw: -Math.PI / 2 }), 'turned towards it').toEqual([]);
    expect(marks([coming(0)], { ...VIEW, yaw: Math.PI / 2 })[0].x).toBeCloseTo(1, 6);
    expect(marks([coming(0)], { ...VIEW, pitch: -1.2 })[0].y).toBeCloseTo(1, 6);
  });

  it('are stronger the nearer the bullet is, and never more than the picture can carry', () => {
    const [near] = marks([coming(Math.PI, 2)]);
    const [far] = marks([coming(Math.PI, 12)]);
    expect(near.strength).toBeGreaterThan(far.strength);
    expect(far.strength).toBeGreaterThan(0);
    const many = Array.from({ length: 10 }, (_, i) => coming(Math.PI, 12 - i, 0, { id: i }));
    const kept = marks(many);
    expect(kept).toHaveLength(WARN.most);
    expect(kept[0].id).toBe(9);
  });
});

describe('the words "throw it"', () => {
  it('are there while the first empty gun is held, and never again', () => {
    const hint = createThrowHint();
    const held = (rounds) => ({ rounds });
    expect(hint(true, held(1))).toBe(false);
    expect(hint(true, held(0))).toBe(true);
    expect(hint(false, held(0)), 'not over a pause').toBe(false);
    expect(hint(true, held(0))).toBe(true);
    expect(hint(true, null)).toBe(false);
    expect(hint(true, held(0))).toBe(false);
  });
});
