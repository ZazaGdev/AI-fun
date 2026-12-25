import { describe, expect, it } from 'vitest';
import { BACK, TURN, digitsOf, shownAt } from '../src/things/counter.js';
import { MINUS } from '../src/things/numerals.js';

const rest = (value, was, signed) => shownAt(value, 0, 10, was, signed);
const during = (value, was, share, signed) => shownAt(value, 0, TURN * share, was, signed);

describe('the drums of the counters', () => {
  it('rest on the three digits of the value, capped at 999', () => {
    expect(rest(999, 998)).toEqual([9, 9, 9]);
    expect(digitsOf(1500)).toEqual([9, 9, 9]);
    expect(rest(10, 10, true)).toEqual([0, 1, 0]);
  });

  it('show the minus on the first drum below zero', () => {
    expect(digitsOf(-1)).toEqual([MINUS, 0, 1]);
    expect(rest(-1, 0, true)).toEqual([MINUS, 0, 1]);
  });

  it('take the tens along only in the last half of the turn from 9 to 10', () => {
    const early = during(10, 9, 0.4);
    expect(early[1]).toBe(0);
    expect(early[2]).toBeGreaterThan(9);
    expect(early[2]).toBeLessThan(10);
    expect(during(10, 9, 0.8)[1]).toBeGreaterThan(0);
    expect(rest(10, 9)).toEqual([0, 1, 0]);
  });

  it('take both higher drums along from 99 to 100', () => {
    const late = during(100, 99, 0.85);
    expect(late[0]).toBeGreaterThan(0);
    expect(late[1]).toBeGreaterThan(9);
    expect(rest(100, 99)).toEqual([1, 0, 0]);
  });

  it('turn one face back to the minus from 0 to -1', () => {
    const late = during(-1, 0, 0.85, true);
    expect(late[0]).toBeLessThan(0);
    expect(late[0]).toBeGreaterThan(-1.1);
    expect(late[1]).toBe(0);
    expect(late[2]).toBeGreaterThan(0.9);
  });

  it('run past the catch and fall back into it', () => {
    const places = Array.from({ length: 100 }, (_, i) => during(1, 0, i / 100)[2]);
    expect(Math.max(...places)).toBeGreaterThan(1.02);
    expect(places[5]).toBeLessThan(0.02);
    expect(during(1, 0, 1)[2]).toBe(1);
  });

  it('run back the short way within half a second', () => {
    const half = shownAt(0, 0, BACK / 2, 173);
    expect(half[0]).toBeLessThan(1);
    expect(half[1]).toBeGreaterThan(7);
    expect(half[2]).toBeLessThan(3);
    expect(shownAt(0, 0, BACK, 173).map((place) => ((place % 10) + 10) % 10)).toEqual([0, 0, 0]);
  });
});
