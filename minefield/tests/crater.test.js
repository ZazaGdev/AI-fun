import { float } from 'three/tsl';
import { describe, expect, it } from 'vitest';
import { CRATER, FAR, craterAt, craterNodes, craterNumbers } from '../src/blast/crater.js';

const OPERATORS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b };
const METHODS = { sin: Math.sin, sqrt: Math.sqrt, max: Math.max, min: Math.min };

// Reads the shader's own graph, so that the numbers the card gets are compared and not the function's source.
function reader() {
  const known = new Map();
  const valueOf = (node) => {
    if (typeof node.value === 'number') return node.value;
    if (known.has(node)) return known.get(node);
    let value;
    if (node.op && OPERATORS[node.op]) value = OPERATORS[node.op](valueOf(node.aNode), valueOf(node.bNode));
    else if (METHODS[node.method]) value = METHODS[node.method](...[node.aNode, node.bNode].filter(Boolean).map(valueOf));
    else throw new Error(`craterShape made a ${node.constructor.name} (${node.op ?? node.method}): teach this test to work it out.`);
    known.set(node, value);
    return value;
  };
  return valueOf;
}

const PLACES = [[0, 0, 0], [0.1, -0.05, 3.3], [0.33, 0.12, -41.2], [-0.29, -0.3, 17], [0.5, 0.41, 8.8], [0.7, -0.2, 0.4], [-0.02, 0.36, 63]];
const PARTS = ['height', 'scorch', 'rim', 'thrown'];

const blast = (x, z, at = 10, strength = 1) => ({ x, z, at, strength });

describe('a crater', () => {
  it('is the same on the processor and on the card', () => {
    for (const [dx, dz, phase] of PLACES) {
      const here = craterNumbers(dx, dz, phase);
      const there = craterNodes(float(dx), float(dz), float(phase));
      const valueOf = reader();
      for (const part of PARTS) expect(valueOf(there[part]), `${part} at ${dx}, ${dz}, ${phase}`).toBeCloseTo(here[part], 9);
    }
  });

  it('is a bowl with a raised rim, and nothing far off', () => {
    for (const phase of [0, 1.7, 9.4, -23]) {
      expect(craterNumbers(0.001, 0.001, phase).height).toBeLessThan(-0.11);
      expect(craterNumbers(0.001, 0.001, phase).height).toBeGreaterThan(-0.17);
      let highest = 0;
      for (let a = 0; a < 6.28; a += 0.05) {
        for (let r = 0.25; r < 0.55; r += 0.01) highest = Math.max(highest, craterNumbers(Math.cos(a) * r, Math.sin(a) * r, phase).height);
        const far = craterNumbers(Math.cos(a) * FAR, Math.sin(a) * FAR, phase);
        for (const part of PARTS) expect(Math.abs(far[part]), part).toBeLessThan(1e-9);
      }
      expect(highest).toBeGreaterThan(CRATER.rim * 0.7);
      expect(highest).toBeLessThan(CRATER.rim * 1.8);
    }
  });

  it('throws its earth out in rays, thinner the further out', () => {
    const share = (r) => {
      let sum = 0;
      for (let a = 0; a < 6.28; a += 0.02) sum += craterNumbers(Math.cos(a) * r, Math.sin(a) * r, 4.2).thrown;
      return sum / 314;
    };
    expect(share(0.45)).toBeGreaterThan(share(0.65) * 1.5);
    expect(share(0.65)).toBeGreaterThan(0.01);
    expect(share(FAR)).toBe(0);
  });

  it('is not there before its blast and grown within 0.12 s', () => {
    const list = [blast(0.6, -1.2)];
    expect(craterAt(0.6, -1.2, list, 10)).toBe(0);
    const half = craterAt(0.6, -1.2, list, 10 + CRATER.grows / 2);
    const whole = craterAt(0.6, -1.2, list, 10 + CRATER.grows);
    expect(half).toBeCloseTo(whole / 2, 9);
    expect(craterAt(0.6, -1.2, list, 60)).toBeCloseTo(whole, 9);
  });

  it('is smaller for a weaker blast, and two add up', () => {
    const strong = craterAt(0, 0, [blast(0, 0)], 11);
    const weak = craterAt(0, 0, [blast(0, 0, 10, 0.8)], 11);
    expect(weak).toBeGreaterThan(strong);
    const two = [blast(0, 0), blast(0.6, 0)];
    expect(craterAt(0.3, 0, two, 11)).toBeCloseTo(craterAt(0.3, 0, [two[0]], 11) + craterAt(0.3, 0, [two[1]], 11), 9);
  });
});
