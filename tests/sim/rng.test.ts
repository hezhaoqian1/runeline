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
});
