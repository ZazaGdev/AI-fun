import { float } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { windNode } from '../src/field/blades.js';
import { GUST_SPEED, WIND, windAt } from '../src/field/wind.js';

const OPERATORS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b };

// Reads the shader's own graph, so that the numbers the card gets are compared and not the function's source.
function valueOf(node) {
  if (typeof node.value === 'number') return node.value;
  if (node.op) {
    const [a, b] = [valueOf(node.aNode), valueOf(node.bNode)];
    const apply = OPERATORS[node.op];
    if (!apply) throw new Error(`windShape uses the operator ${node.op}: teach this test to work it out.`);
    return apply(a, b);
  }
  if (node.method === 'sin') return Math.sin(valueOf(node.aNode));
  throw new Error(`windShape made a ${node.constructor.name}: teach this test to work it out.`);
}

const PLACES = [[0, 0, 0], [1.2, -2.7, 3.3], [-9, 4.4, 61.5], [2.7, 2.7, 0.016]];

describe('the wind', () => {
  it('is the same on the processor and on the card', () => {
    for (const [x, z, t] of PLACES) {
      const here = windAt(x, z, t);
      const there = windNode(float(x), float(z), float(t));
      for (const part of ['x', 'z', 'gust']) expect(valueOf(there[part]), `${part} at ${x}, ${z}, ${t}`).toBeCloseTo(here[part], 9);
    }
  });

  it('runs over the meadow at its own speed, and never calmer than a breath or stronger than a gust', () => {
    for (let t = 0; t < 60; t += 0.37) {
      const at = windAt(1, 2, t);
      expect(at.gust).toBeGreaterThanOrEqual(0);
      expect(at.gust).toBeLessThanOrEqual(1);
      const strength = Math.hypot(at.x, at.z);
      expect(strength).toBeGreaterThan(0.04);
      expect(strength).toBeLessThan(0.55);
    }
    const later = 0.5;
    const moved = [1 + WIND[0] * GUST_SPEED * later, 2 + WIND[1] * GUST_SPEED * later];
    const length = WIND[0] ** 2 + WIND[1] ** 2;
    expect(Math.abs(length - 1)).toBeLessThan(0.01);
    expect(windAt(...moved, 4 + later).gust).toBeCloseTo(windAt(1, 2, 4).gust, 1);
  });
});
