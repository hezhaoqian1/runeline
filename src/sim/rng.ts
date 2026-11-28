export class SeededRng {
  private state: number;

  constructor(seed: number) {
    const normalized = seed >>> 0;
    this.state = normalized === 0 ? 0x9e3779b9 : normalized;
  }

  static fromState(state: number): SeededRng {
    const rng = new SeededRng(1);
    rng.state = state >>> 0;
    return rng;
  }

  getState(): number {
    return this.state;
  }

  clone(): SeededRng {
    return SeededRng.fromState(this.state);
  }

  /** Returns a deterministic float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a deterministic integer in [min, maxInclusive]. */
  int(min: number, maxInclusive: number): number {
    if (
      !Number.isSafeInteger(min) ||
      !Number.isSafeInteger(maxInclusive) ||
      maxInclusive < min ||
      !Number.isSafeInteger(maxInclusive - min + 1)
    ) {
      throw new RangeError(`Invalid integer range [${min}, ${maxInclusive}]`);
    }
    const span = maxInclusive - min + 1;
    return min + Math.floor(this.next() * span);
  }

  /** Returns a deterministic float in [min, max). */
  range(min: number, max: number): number {
    if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) {
      throw new RangeError(`Invalid range [${min}, ${max})`);
    }
    const span = max - min;
    if (!Number.isFinite(span)) {
      const u = this.next();
      return min * (1 - u) + max * u;
    }
    return min + this.next() * span;
  }

  /** Picks one element from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new RangeError('Cannot pick from an empty list');
    }
    return items[this.int(0, items.length - 1)] as T;
  }

  /** Returns a new Fisher-Yates shuffled copy without mutating input. */
  shuffle<T>(items: readonly T[]): T[] {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = copy[i] as T;
      copy[i] = copy[j] as T;
      copy[j] = tmp;
    }
    return copy;
  }
}
