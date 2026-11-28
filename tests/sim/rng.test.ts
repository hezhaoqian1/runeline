import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../src/sim/rng';

describe('SeededRng', () => {
  it('reproduces identical sequences for the same seed', () => {
    const a = new SeededRng(20261128);
    const b = new SeededRng(20261128);

    for (let i = 0; i < 64; i++) {
      expect(a.next()).toBe(b.next());
      expect(a.int(-10, 10)).toBe(b.int(-10, 10));
      expect(a.range(1.5, 9.5)).toBe(b.range(1.5, 9.5));
    }
  });

  it('diverges for different seeds', () => {
    const a = new SeededRng(101);
    const b = new SeededRng(102);

    const seqA = Array.from({ length: 16 }, () => a.next());
    const seqB = Array.from({ length: 16 }, () => b.next());
    expect(seqA).not.toEqual(seqB);
  });

  it('keeps outputs strictly within declared bounds', () => {
    const rng = new SeededRng(42);
    for (let i = 0; i < 200; i++) {
      const u = rng.next();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);

      const n = rng.int(3, 7);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(7);

      const f = rng.range(-2, 5);
      expect(f).toBeGreaterThanOrEqual(-2);
      expect(f).toBeLessThan(5);
    }
  });

  it('restores exact continuation from saved state or clone', () => {
    const rng = new SeededRng(777);
    for (let i = 0; i < 20; i++) rng.next();

    const cloned = rng.clone();
    const restored = SeededRng.fromState(rng.getState());

    for (let i = 0; i < 30; i++) {
      const v = rng.next();
      expect(cloned.next()).toBe(v);
      expect(restored.next()).toBe(v);
    }
  });

  it('shuffles deterministically without mutating input and validates empty pick', () => {
    const items = ['焰', '霜', '锋', '盾', '星', '影'] as const;
    const rngA = new SeededRng(9001);
    const rngB = new SeededRng(9001);

    const shuffledA = rngA.shuffle(items);
    const shuffledB = rngB.shuffle(items);

    expect(shuffledA).toEqual(shuffledB);
    expect(items).toEqual(['焰', '霜', '锋', '盾', '星', '影']);
    expect([...shuffledA].sort()).toEqual([...items].sort());
    expect(rngA.pick(items)).toBe(rngB.pick(items));
    expect(() => rngA.pick([])).toThrow(RangeError);
  });

  it('rejects non-finite and inverted bounds in range() and int()', () => {
    const rng = new SeededRng(0);
    expect(rng.getState()).not.toBe(0);

    expect(rng.range(2.5, 2.5)).toBe(2.5);
    expect(() => rng.range(5, 2)).toThrow(RangeError);
    expect(() => rng.range(Number.NaN, 5)).toThrow(RangeError);
    expect(() => rng.range(0, Number.NaN)).toThrow(RangeError);
    expect(() => rng.range(Number.NEGATIVE_INFINITY, 5)).toThrow(RangeError);
    expect(() => rng.range(0, Number.POSITIVE_INFINITY)).toThrow(RangeError);

    expect(rng.int(4, 4)).toBe(4);
    expect(() => rng.int(5, 4)).toThrow(RangeError);
    expect(() => rng.int(1.2, 5)).toThrow(RangeError);
    expect(() => rng.int(0, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => rng.int(Number.NaN, 3)).toThrow(RangeError);
    expect(() => rng.int(-1e308, 1e308)).toThrow(RangeError);
    expect(() => rng.int(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toThrow(RangeError);

    // Extreme opposite-sign finite float bounds where max - min overflows float64
    for (let i = 0; i < 32; i++) {
      const wide = rng.range(-1e308, 1e308);
      expect(Number.isFinite(wide)).toBe(true);
      expect(wide).toBeGreaterThanOrEqual(-1e308);
      expect(wide).toBeLessThan(1e308);

      const maxSpan = rng.range(-Number.MAX_VALUE, Number.MAX_VALUE);
      expect(Number.isFinite(maxSpan)).toBe(true);
      expect(maxSpan).toBeGreaterThanOrEqual(-Number.MAX_VALUE);
      expect(maxSpan).toBeLessThan(Number.MAX_VALUE);
    }
  });
});
