import { describe, expect, it } from 'vitest';
import {
  HERO_DEFS,
  RunelineSim,
  computeProjectedHeroRange,
  type UltPreview,
} from '../../src/sim';
import {
  describeSwapFitBadge,
  formatBossTelegraphBanner,
  formatPrepSwapHint,
  getBossBreakerHotkeys,
  pickSpotlightUltSlot,
} from '../../src/ui/tacticalFeedback';

function makePreview(overrides: Partial<UltPreview> & { slotIndex: number }): UltPreview {
  return {
    heroId: 'jinge',
    x: 500,
    y: 300,
    radius: 120,
    hitCount: 3,
    comboCount: 0,
    maxDangerRatio: 0.4,
    grade: 'good',
    damageMult: 1.0,
    refundEnergy: 0,
    label: '常规施放',
    ...overrides,
  };
}

describe('M6-3b: Prep swap-target fit / ghost range projection & Boss-interrupt reticle feedback', () => {
  it('matches engine effectiveRange exactly with highland + global range runes in computeProjectedHeroRange', () => {
    const sim = new RunelineSim(8801, {
      mapId: 'star_summit',
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      starterRunes: ['rune_highland_crown', 'rune_long_sight'],
    });
    const snap = sim.getSnapshot();
    for (const hero of snap.heroes) {
      const projected = computeProjectedHeroRange(hero.id, hero.terrain, snap.runeBonuses);
      expect(projected).toBeCloseTo(hero.effectiveRange, 6);
    }
    // Highland crown (+12%) + highland (+25%) + global far sight (+14%) strictly boosts jinge on highland vs choke
    const onHighland = computeProjectedHeroRange('jinge', 'highland', snap.runeBonuses);
    const onChoke = computeProjectedHeroRange('jinge', 'choke', snap.runeBonuses);
    expect(onHighland).toBeGreaterThan(onChoke * 1.35);
    expect(onChoke).toBeCloseTo(HERO_DEFS.jinge.range * snap.runeBonuses.globalRangeMult, 6);
  });

  it('prioritizes Boss-telegraph interrupt over higher-hit trash-mob 破阵绝机 while honoring explicit focusSlot', () => {
    const previews: (UltPreview | null)[] = [
      null,
      makePreview({ slotIndex: 1, grade: 'perfect', hitCount: 9, willInterruptBoss: false }),
      makePreview({ slotIndex: 2, grade: 'perfect', hitCount: 3, willInterruptBoss: true }),
      makePreview({ slotIndex: 3, grade: 'good', hitCount: 6, willInterruptBoss: true }),
      null,
      null,
      null,
      null,
    ];

    // Auto-spotlight MUST pick slot 2 (perfect Boss interrupt), NOT slot 1 (9-hit trash perfect)!
    expect(pickSpotlightUltSlot(previews, null)).toBe(2);
    // Explicit hover on slot 1 still respects player cursor focus
    expect(pickSpotlightUltSlot(previews, 1)).toBe(1);
    // Even a non-perfect Boss interrupt beats a trash-mob perfect when no perfect interrupt exists
    const nonPerfectInterrupt: (UltPreview | null)[] = [
      makePreview({ slotIndex: 0, grade: 'perfect', hitCount: 8, willInterruptBoss: false }),
      makePreview({ slotIndex: 1, grade: 'good', hitCount: 2, willInterruptBoss: true }),
    ];
    expect(pickSpotlightUltSlot(nonPerfectInterrupt, null)).toBe(1);

    // Boss breaker hotkeys & banner formatting
    expect(getBossBreakerHotkeys(previews)).toEqual([3, 4]);
    expect(formatBossTelegraphBanner('玄石震岳', 1.12, previews)).toBe(
      '⚠ 施法「玄石震岳」· 快按 [3][4] 破招打断! (1.2s)',
    );
    expect(formatBossTelegraphBanner('玄石震岳', 0.84, [null, null])).toBe(
      '⚠ 施法「玄石震岳」· 暂无满能破招 (0.9s)',
    );
  });

  it('generates clear terrain-fit swap badges and 1-line hover swap hints with projected range deltas', () => {
    const sim = new RunelineSim(8802, {
      mapId: 'star_summit',
      difficulty: 'ink_tribulation',
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    // Move jinge onto empty choke slot #4 (index 3 on star_summit), leaving slot #1 (index 0, highland) empty!
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 })).toBe(true);
    const snap = sim.getSnapshot();

    // Badge for jinge swapping onto highland -> ideal; onto choke on ink_tribulation -> mismatch (-12%)
    const idealBadge = describeSwapFitBadge('jinge', 'highland', 'ink_tribulation', false);
    expect(idealBadge.tone).toBe('ideal');
    expect(idealBadge.label).toBe('✦ 换此绝配');

    const mismatchBadge = describeSwapFitBadge('jinge', 'choke', 'ink_tribulation', false);
    expect(mismatchBadge.tone).toBe('mismatch');
    expect(mismatchBadge.label).toContain('失位-12%');

    // Hovering empty highland slot #1 (index 0) while jinge (slot 3, choke) is selected shows exact range jump
    const moveHint = formatPrepSwapHint(snap, 3, null, 0);
    expect(moveHint).not.toBeNull();
    expect(moveHint!).toContain('#1 高台');
    expect(moveHint!).toContain('绝配');
    expect(moveHint!).toContain('235→294px (+59)');

    // Hovering occupied slot #2 (index 1, chizhu on spring) shows bilateral swap preview (⇄)
    const swapHint = formatPrepSwapHint(snap, 3, null, 1);
    expect(swapHint).not.toBeNull();
    expect(swapHint!).toContain('⇄');
    expect(swapHint!).toContain('金戈');
    expect(swapHint!).toContain('赤烛');

    // Bench deploy badge & hover hint
    expect(sim.issueCommand({ type: 'move_to_bench', slotIndex: 3 })).toBe(true);
    const benchSnap = sim.getSnapshot();
    const benchBadge = describeSwapFitBadge('jinge', 'highland', 'normal', true);
    expect(benchBadge.label).toBe('✦ 上阵绝配');
    const benchHint = formatPrepSwapHint(benchSnap, null, 0, 0);
    expect(benchHint).not.toBeNull();
    expect(benchHint!).toContain('点击部署至 #1 高台');
    expect(benchHint!).toContain('绝配');
    expect(benchHint!).toContain('射程 294px');
  });
});
