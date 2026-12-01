import { describe, expect, it } from 'vitest';
import {
  HERO_DEFS,
  RunelineSim,
  computeProjectedHeroRange,
  type UltPreview,
} from '../../src/sim';
import {
  buildPrepWaveIntel,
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

  it('M13-1: buildPrepWaveIntel reports accurate enemy counts (incl. mut_horde_surge), boss skill, trait badges & highland readiness hints', () => {
    // 1) Standard Wave 1 prep + non-prep null guard
    const sim1 = new RunelineSim(8811, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    const w1Intel = buildPrepWaveIntel(sim1.getSnapshot());
    expect(w1Intel).not.toBeNull();
    expect(w1Intel!.wave).toBe(1);
    expect(w1Intel!.boss).toBeNull();
    expect(w1Intel!.totalEnemies).toBeGreaterThan(0);
    expect(w1Intel!.enemies.some((e) => e.id === 'ink_runner')).toBe(true);

    // Once wave starts, prep intel must return null
    sim1.issueCommand({ type: 'start_wave' });
    const startedSnap = sim1.getSnapshot();
    expect(startedSnap.phase).toBe('wave');
    expect(buildPrepWaveIntel(startedSnap)).toBeNull();
    // Verify totalEnemies matched exact spawned queue on Wave 1
    expect(w1Intel!.totalEnemies).toBe(startedSnap.enemies.length + startedSnap.pendingSpawns);

    // 2) mut_horde_surge exact count parity (+30% non-boss)
    const simHorde = new RunelineSim(8812, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      weeklyMutators: ['mut_horde_surge'],
    });
    const hordeIntel = buildPrepWaveIntel(simHorde.getSnapshot());
    expect(hordeIntel).not.toBeNull();
    expect(hordeIntel!.totalEnemies).toBeGreaterThan(w1Intel!.totalEnemies);
    simHorde.issueCommand({ type: 'start_wave' });
    const hordeWaveSnap = simHorde.getSnapshot();
    expect(hordeIntel!.totalEnemies).toBe(
      hordeWaveSnap.enemies.length + hordeWaveSnap.pendingSpawns,
    );

    // 3) Flying wave readiness hint: move everyone off highland on a Wave 15 (boss_w15_frostgale + gale_moth) snapshot
    const baseSnap = new RunelineSim(8813, {
      waveSet: 'm1_full',
      enableDraft: false,
      mapId: 'qingya_trail',
      starterHeroes: ['jinge', 'chizhu'],
    }).getSnapshot();
    // Simulate Wave 15 prep with no heroes on highland slots
    const nonHighlandHeroes = baseSnap.heroes.map((h) => ({ ...h, terrain: 'choke' as const }));
    const w15Snap = { ...baseSnap, wave: 15, heroes: nonHighlandHeroes };
    const w15Intel = buildPrepWaveIntel(w15Snap);
    expect(w15Intel).not.toBeNull();
    expect(w15Intel!.boss).not.toBeNull();
    expect(w15Intel!.boss!.name).toBe('裂风墨鹏');
    expect(w15Intel!.boss!.skillName).toBe('疾风掠径');
    expect(w15Intel!.traits.some((t) => t.key === 'flying')).toBe(true);
    expect(w15Intel!.readinessHint).toContain('高台');

    // 4) Stealth wave (Wave 10 Boss) without any 影 hero emits stealth counter hint; adding 影 hero switches to Boss interrupt hint
    const w10Snap = { ...baseSnap, wave: 10, heroes: nonHighlandHeroes };
    const w10Intel = buildPrepWaveIntel(w10Snap);
    expect(w10Intel).not.toBeNull();
    expect(w10Intel!.boss!.name).toBe('幽雾纸姬');
    expect(w10Intel!.boss!.skillName).toBe('千纸召魅');
    expect(w10Intel!.traits.some((t) => t.key === 'stealth')).toBe(true);
    expect(w10Intel!.readinessHint).toContain('隐身');

    const shadowSnap = new RunelineSim(8814, {
      waveSet: 'm1_full',
      enableDraft: false,
      mapId: 'qingya_trail',
      starterHeroes: ['chizhu', 'linyan'],
    }).getSnapshot();
    const w10ShadowIntel = buildPrepWaveIntel({ ...shadowSnap, wave: 10 });
    expect(w10ShadowIntel!.readinessHint).toContain('千纸召魅');

    // 5) Endless Wave 31+ generates valid intel including spirit_surge count boost
    const endlessSnap = {
      ...baseSnap,
      wave: 35,
      endlessMode: true,
      endlessAffixes: ['spirit_surge' as const],
    };
    const w35Intel = buildPrepWaveIntel(endlessSnap);
    expect(w35Intel).not.toBeNull();
    expect(w35Intel!.boss).not.toBeNull();
    expect(w35Intel!.totalEnemies).toBeGreaterThan(20);

    // 6) Affix parity with engine.ts:
    //    - abyss_seal Wave 5 (镇崖石王 + stone_brute + gale_moth + ink_runner, NO veiled enemies) must NOT flag stealth
    //      and must preserve the Boss interrupt hint when a highland hero is present.
    const w5HighlandSnap = {
      ...baseSnap,
      wave: 5,
      difficulty: 'abyss_seal' as const,
      heroes: baseSnap.heroes.map((h) => ({ ...h, terrain: 'highland' as const })),
    };
    const w5Intel = buildPrepWaveIntel(w5HighlandSnap);
    expect(w5Intel).not.toBeNull();
    expect(w5Intel!.boss!.name).toBe('镇崖石王');
    expect(w5Intel!.traits.some((t) => t.key === 'stealth')).toBe(false);
    expect(w5Intel!.readinessHint).toContain('石甲震山');

    //    - mut_overclock_boss adds 20% shield to Wave 10 Boss (no native shield)
    const w10Overclock = buildPrepWaveIntel({
      ...baseSnap,
      wave: 10,
      weeklyMutators: ['mut_overclock_boss' as const],
    });
    expect(w10Overclock!.traits.some((t) => t.key === 'shield')).toBe(true);

    //    - endless shroud_mist flags stealth on stone_brute waves (W31 has stone_brute) and lotus_symbiosis
    //      flags healer on W35 Boss wave but NOT on non-boss non-mender waves
    const w31Shroud = buildPrepWaveIntel({
      ...baseSnap,
      wave: 31,
      endlessMode: true,
      endlessAffixes: ['shroud_mist' as const, 'lotus_symbiosis' as const],
    });
    expect(w31Shroud!.traits.some((t) => t.key === 'stealth')).toBe(true);
    const w31HasMender = w31Shroud!.enemies.some((e) => e.id === 'lotus_mender');
    expect(w31Shroud!.traits.some((t) => t.key === 'healer')).toBe(w31HasMender);
    const w35Symbiosis = buildPrepWaveIntel({
      ...baseSnap,
      wave: 35,
      endlessMode: true,
      endlessAffixes: ['lotus_symbiosis' as const],
    });
    expect(w35Symbiosis!.traits.some((t) => t.key === 'healer')).toBe(true);
  });
});
