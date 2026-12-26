import { describe, expect, it } from 'vitest';
import { FEEDS_FOR, createJets, createLumps, jetAt, piecesBetween } from '../src/blast/jets.js';
import { CELLS, TARGETS, bodyAt, boxAt, cellAt, dtOf, sinceAt, skirtAt } from '../src/cloud/grid.js';
import { HIT_POINT } from '../src/event/script.js';

describe('the box of the cloud', () => {
  it('always holds what the cloud has to reach', () => {
    for (const [since, top, width] of TARGETS) {
      const { cell } = boxAt(since);
      expect((CELLS[1] - 6) * cell, `top at ${since} s`).toBeGreaterThan(top);
      expect((CELLS[0] - 12) * cell, `width at ${since} s`).toBeGreaterThan(width);
    }
  });

  it('grows without jumps', () => {
    for (let since = 0; since < 240; since += 0.05) {
      const grown = cellAt(since + 0.05) - cellAt(since);
      expect(grown, `at ${since.toFixed(2)} s`).toBeGreaterThanOrEqual(0);
      expect(grown).toBeLessThan(0.02);
    }
  });

  it('counts its steps without a gap, short at first and long late', () => {
    for (let step = 0; step < 3000; step++) expect(dtOf(step)).toBeGreaterThan(0);
    expect(sinceAt(180)).toBeCloseTo(3, 9);
    expect(dtOf(0)).toBeCloseTo(1 / 60, 9);
    expect(dtOf(2999)).toBeCloseTo(1 / 8, 9);
  });
});

describe('the body of the head', () => {
  it('only ever grows, slower later, because the trim eats whatever reaches past it', () => {
    for (let since = 10; since < 100; since += 0.5) {
      expect(bodyAt(since + 0.5).half, `half at ${since} s: a smaller half in BODY (grid.js) shrinks the cap`).toBeGreaterThanOrEqual(bodyAt(since).half);
      expect(bodyAt(since + 0.5).top, `top at ${since} s`).toBeGreaterThanOrEqual(bodyAt(since).top);
    }
    const rate = (from, to) => (bodyAt(to).half - bodyAt(from).half) / (to - from);
    expect(rate(30, 60)).toBeLessThan(rate(10, 30));
    expect(rate(60, 100)).toBeLessThan(rate(30, 60));
  });
});

describe('the clods that draw the jets', () => {
  const all = () => [...createJets(), ...createLumps()];

  it('are the same every time', () => {
    expect(all()).toEqual(all());
  });

  it('start inside the crater ring, land, and are always numbers', () => {
    for (const jet of all()) {
      expect(Math.hypot(jet.from[0] - HIT_POINT[0], jet.from[2] - HIT_POINT[2])).toBeLessThanOrEqual(20);
      for (let since = 0; since <= 40; since += 0.5) {
        const { at, speed } = jetAt(jet, since);
        expect([...at, ...speed].every(Number.isFinite)).toBe(true);
      }
      expect(jetAt(jet, 40).at[1]).toBeLessThan(HIT_POINT[1]);
    }
  });

  it('feed for eight seconds at most', () => {
    expect(piecesBetween(all(), 0, 1 / 60).length).toBe(all().length);
    expect(piecesBetween(all(), FEEDS_FOR, FEEDS_FOR + 1 / 30)).toEqual([]);
  });

  it('never feed the fluid on the way down, and thin out before they stop', () => {
    const step = 1 / 30;
    for (const jet of all()) {
      let last = null;
      for (let from = 0; from < FEEDS_FOR; from += step) {
        const [piece] = piecesBetween([jet], from, from + step);
        if (!piece) continue;
        expect(piece.speed[1], `a clump falling at ${from.toFixed(2)} s: piecesBetween (jets.js) must feed only rising clumps, or round puffs sink over the town`).toBeGreaterThanOrEqual(6);
        last = { from, earth: piece.earth };
      }
      if (last && last.from + 2 * step < jet.feeds) expect(last.earth, 'a clump that stops rising with much earth leaves a blunt cut: thin it out in piecesBetween').toBeLessThan(0.3);
    }
  });

  it('are about a hundred, unequal, most of them small, each head of three to five clods', () => {
    const jets = createJets();
    expect(jets.length).toBeGreaterThanOrEqual(90);
    expect(jets.filter((jet) => jet.radius < 1.4).length).toBeGreaterThan(jets.length / 2);
    expect(Math.max(...jets.map((jet) => jet.radius))).toBeGreaterThan(2.5);
    expect(jets.every((jet) => jet.clods >= 3 && jet.clods <= 5)).toBe(true);
  });

  it('rain down round the crater', () => {
    const far = createJets().map((jet) => {
      let since = 1;
      while (jetAt(jet, since).at[1] > HIT_POINT[1] && since < 30) since += 0.1;
      const { at } = jetAt(jet, since);
      return Math.hypot(at[0] - HIT_POINT[0], at[2] - HIT_POINT[2]);
    }).sort((a, b) => a - b);
    expect(far[Math.floor(far.length * 0.9)]).toBeLessThan(170);
  });
});

describe('the skirt of dust', () => {
  it('keeps the thick dust round the foot', () => {
    for (const [since, most] of [[10, 110], [30, 140], [60, 160]]) expect(skirtAt(since)).toBeLessThan(most);
  });
});
