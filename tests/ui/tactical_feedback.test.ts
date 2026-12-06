import { describe, expect, it } from 'vitest';
import {
  ALL_MAP_IDS,
  HERO_DEFS,
  RunelineSim,
  computeProjectedHeroRange,
  type EnemyState,
  type UltPreview,
} from '../../src/sim';
import { MetaProgressStore } from '../../src/meta/storage';
import { renderMetaModalBody } from '../../src/ui/metaModal';
import {
  BANNER_FREEZE_HERO_IDS,
  BURN_HERO_IDS,
  BURN_ULT_HERO_IDS,
  CHARGE_SHATTER_ULT_HERO_IDS,
  SETUP_ULT_HERO_IDS,
  SHIELD_ULT_HERO_IDS,
  buildPrepWaveIntel,
  classifySlotGateCrescendoZone,
  computeEffectiveOverchargeAmpPer10,
  computeForfeitedOverchargeEnergy,
  computeMirrorLinkPreview,
  computeModalGuideOffsetPx,
  computeOverchargeBonusPct,
  computeSlotMismatchDamageMult,
  describeActiveMapLeylineForSlot,
  describeGateCrescendoSlotChip,
  describeSlotMirrorLink,
  describeSwapFitBadge,
  evaluateLiveCrossfireUltState,
  evaluateLiveUltTactics,
  formatBossTelegraphBanner,
  formatPrepSwapHint,
  getBossBreakerHotkeys,
  getMirrorCordControlOffset,
  getTriBalanceStatus,
  getUpcomingWaveTerrainMask,
  isCanvasPointerBlocked,
  isSlotIdealResonant,
  pickSpotlightUltSlot,
  predictMirrorLinkBreaksAfterMove,
  predictTriBalanceAfterMove,
  resolveCanvasBannerPosition,
  resolveLiveUnlockToastPlacement,
  ultPreviewWillPrimeSetup,
  ultPreviewWillShatterCharge,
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

function makeEnemy(overrides: Partial<EnemyState> = {}): EnemyState {
  return {
    id: 1,
    type: 'ink_runner',
    x: 500,
    y: 300,
    angle: 0,
    progress: 400,
    dangerRatio: 0.45,
    hp: 200,
    maxHp: 200,
    shield: 0,
    maxShield: 0,
    speed: 60,
    armor: 0,
    effectiveArmor: 0,
    leakDamage: 1,
    radius: 14,
    isFlying: false,
    isStealth: false,
    revealedTimer: 0,
    isElite: false,
    isBoss: false,
    hasteTimer: 0,
    bossTelegraphTimer: 0,
    bossSkillName: '',
    slowRatio: 0,
    slowTimer: 0,
    freezeTimer: 0,
    burnDps: 0,
    burnTimer: 0,
    armorBreakTimer: 0,
    vulnRatio: 0,
    vulnTimer: 0,
    ultSetupTimer: 0,
    ...overrides,
  };
}

describe('M17-1: Battlefield Positioning & Manual Ult Timing Tactical Evaluators', () => {
  it('exports exact canonical hero sets matching engine.ts mechanics', () => {
    expect([...CHARGE_SHATTER_ULT_HERO_IDS].sort()).toEqual(
      ['bingzhang', 'jinge', 'linyan', 'luodun', 'moyu', 'shuangxing', 'shuangzhu', 'xuanpan'].sort(),
    );
    expect([...SETUP_ULT_HERO_IDS].sort()).toEqual(
      [
        'bingzhang',
        'chiwei',
        'hanfeng',
        'jinge',
        'jinsha',
        'linyan',
        'moxiao',
        'moyu',
        'qingsuo',
        'shuangxing',
        'shuangzhu',
        'yexing',
        'yingfeng',
      ].sort(),
    );
    expect([...BANNER_FREEZE_HERO_IDS].sort()).toEqual(
      ['bingzhang', 'linyan', 'shuangxing', 'shuangzhu'].sort(),
    );
    expect([...SHIELD_ULT_HERO_IDS].sort()).toEqual(
      ['bingzhang', 'chigang', 'luodun', 'qingsuo', 'xuanpan'].sort(),
    );
  });

  it('enforces 5-tier spotlight priority in pickSpotlightUltSlot (Boss interrupt > ⚡断冲 > combo > perfect > ◇先手起手)', () => {
    const chargerXY = [510, 305];

    // Setup prime preview (non-perfect, non-early setup hero hitting >=2 with comboCount < 2)
    const setupP = makePreview({
      slotIndex: 0,
      heroId: 'linyan',
      x: 200,
      y: 200,
      grade: 'good',
      hitCount: 4,
      comboCount: 0,
    });
    // Regular perfect preview
    const perfectP = makePreview({
      slotIndex: 1,
      heroId: 'chizhu',
      x: 500,
      y: 300,
      grade: 'perfect',
      hitCount: 7,
      comboCount: 0,
    });
    // Combo payoff perfect preview
    const comboP = makePreview({
      slotIndex: 2,
      heroId: 'xingren',
      x: 500,
      y: 300,
      grade: 'perfect',
      hitCount: 4,
      comboCount: 3,
    });
    // Active horn_charger charge shatter preview (non-perfect breaker hitting chargerXY)
    const chargeBreakGood = makePreview({
      slotIndex: 3,
      heroId: 'luodun',
      x: 500,
      y: 300,
      radius: 120,
      grade: 'good',
      hitCount: 2,
      comboCount: 0,
    });
    // Active horn_charger charge shatter perfect preview
    const chargeBreakPerfect = makePreview({
      slotIndex: 4,
      heroId: 'bingzhang',
      x: 500,
      y: 300,
      radius: 120,
      grade: 'perfect',
      hitCount: 3,
      comboCount: 0,
    });
    // Boss telegraph interrupt preview
    const bossInterrupt = makePreview({
      slotIndex: 5,
      heroId: 'yanzhui',
      x: 700,
      y: 300,
      grade: 'good',
      hitCount: 1,
      willInterruptBoss: true,
    });

    // Helper sanity checks
    expect(ultPreviewWillShatterCharge(chargeBreakGood, chargerXY)).toBe(true);
    expect(ultPreviewWillShatterCharge(perfectP, chargerXY)).toBe(false); // chizhu is not a charge breaker
    expect(ultPreviewWillShatterCharge({ ...chargeBreakGood, ultConflict: true }, chargerXY)).toBe(false);
    expect(ultPreviewWillPrimeSetup(setupP)).toBe(true);
    expect(ultPreviewWillPrimeSetup({ ...setupP, grade: 'early' })).toBe(false);
    expect(ultPreviewWillPrimeSetup({ ...setupP, ultConflict: true })).toBe(false);

    // Tier 1: explicit focusSlot always wins
    expect(
      pickSpotlightUltSlot([setupP, perfectP, comboP, chargeBreakGood, chargeBreakPerfect, bossInterrupt], 0, chargerXY),
    ).toBe(0);

    // Tier 2: Boss interrupt beats everything (including perfect charge shatter)
    expect(
      pickSpotlightUltSlot([setupP, perfectP, comboP, chargeBreakGood, chargeBreakPerfect, bossInterrupt], null, chargerXY),
    ).toBe(5);

    // Tier 3: ⚡断冲 charge shatter beats combo perfect & regular perfect (and perfect shatter beats good shatter)
    expect(
      pickSpotlightUltSlot([setupP, perfectP, comboP, chargeBreakGood, chargeBreakPerfect, null], null, chargerXY),
    ).toBe(4);
    expect(
      pickSpotlightUltSlot([setupP, perfectP, comboP, chargeBreakGood, null, null], null, chargerXY),
    ).toBe(3);

    // Tier 4: Combo perfect beats higher-hit regular perfect
    expect(pickSpotlightUltSlot([setupP, perfectP, comboP, null, null, null], null, chargerXY)).toBe(2);

    // Tier 5: Regular perfect beats setup prime (and ignores ultConflict perfects)
    expect(pickSpotlightUltSlot([setupP, perfectP, null, null, null, null], null, chargerXY)).toBe(1);
    expect(
      pickSpotlightUltSlot([setupP, { ...perfectP, ultConflict: true }, null, null, null, null], null, chargerXY),
    ).toBe(0);

    // Tier 6: Setup prime spotlighted when no perfects/breaks exist; non-setup good preview returns -1
    expect(pickSpotlightUltSlot([setupP, null], null)).toBe(0);
    expect(
      pickSpotlightUltSlot(
        [makePreview({ slotIndex: 0, heroId: 'xingren', grade: 'good', hitCount: 3, comboCount: 0 })],
        null,
      ),
    ).toBe(-1);
  });

  it('evaluates live ult tactics accurately (charge shatter, Boss-solo combo fix, chigang double-shield, banner hit, shieldedHits & refundEnergy)', () => {
    const baseSnap = new RunelineSim(17001, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'chigang'],
    }).getSnapshot();

    // 1) Charging horn_charger inside breaker vs non-breaker vs conflict + unfrozen/frozen banner_spirit + shieldedHits
    const chargerSnap = {
      ...baseSnap,
      phase: 'wave' as const,
      enemies: [
        makeEnemy({ id: 1, type: 'horn_charger', x: 520, y: 300, hasteTimer: 1.6, shield: 80, maxShield: 80 }),
        makeEnemy({ id: 2, type: 'banner_spirit', x: 480, y: 310, freezeTimer: 0, shield: 0 }),
        makeEnemy({ id: 3, type: 'ward_turtle', x: 510, y: 290, shield: 150, maxShield: 150 }),
        makeEnemy({ id: 4, type: 'ward_turtle', x: 900, y: 300, shield: 150, maxShield: 150 }), // outside radius
      ],
    };

    const breakerTactics = evaluateLiveUltTactics(
      chargerSnap,
      makePreview({ slotIndex: 0, heroId: 'jinge', x: 500, y: 300, radius: 120, grade: 'good', hitCount: 3, refundEnergy: 18.4 }),
    );
    expect(breakerTactics.willBreakCharge).toBe(true);
    expect(breakerTactics.willHitBanner).toBe(true);
    expect(breakerTactics.isSetupPrime).toBe(true);
    expect(breakerTactics.shieldedHits).toBe(2);
    expect(breakerTactics.refundEnergy).toBe(18);

    // Non-breaker (chizhu) does NOT trigger willBreakCharge, still flags banner hit
    const nonBreakerTactics = evaluateLiveUltTactics(
      chargerSnap,
      makePreview({ slotIndex: 1, heroId: 'chizhu', x: 500, y: 300, radius: 120, grade: 'good', hitCount: 3 }),
    );
    expect(nonBreakerTactics.willBreakCharge).toBe(false);
    expect(nonBreakerTactics.willHitBanner).toBe(true);

    // Conflict suppresses break/banner/combo/setup flags
    const conflictTactics = evaluateLiveUltTactics(
      chargerSnap,
      makePreview({ slotIndex: 0, heroId: 'jinge', x: 500, y: 300, radius: 120, grade: 'early', ultConflict: true }),
    );
    expect(conflictTactics.willBreakCharge).toBe(false);
    expect(conflictTactics.willHitBanner).toBe(false);
    expect(conflictTactics.isSetupPrime).toBe(false);

    // Frozen banner_spirit does NOT trigger willHitBanner
    const frozenBannerSnap = {
      ...chargerSnap,
      enemies: [makeEnemy({ id: 2, type: 'banner_spirit', x: 480, y: 310, freezeTimer: 1.2 })],
    };
    expect(
      evaluateLiveUltTactics(
        frozenBannerSnap,
        makePreview({ slotIndex: 0, heroId: 'linyan', x: 500, y: 300, radius: 120 }),
      ).willHitBanner,
    ).toBe(false);

    // 2) Boss-solo combo fix: 1-target Boss with ultSetupTimer > 0 sets isComboPayoff=true even when preview.comboCount === 1!
    const soloBossSnap = {
      ...baseSnap,
      phase: 'wave' as const,
      enemies: [
        makeEnemy({
          id: 10,
          type: 'boss_w5_rocklord',
          isBoss: true,
          x: 505,
          y: 300,
          ultSetupTimer: 2.1,
          shield: 300,
          maxShield: 300,
        }),
      ],
    };
    const soloBossTactics = evaluateLiveUltTactics(
      soloBossSnap,
      makePreview({ slotIndex: 0, heroId: 'jinge', x: 500, y: 300, radius: 120, grade: 'perfect', hitCount: 1, comboCount: 1 }),
    );
    expect(soloBossTactics.isComboPayoff).toBe(true);
    expect(soloBossTactics.isSetupPrime).toBe(false);
    expect(soloBossTactics.shieldedHits).toBe(1);

    // 3) chigang double-shield: >=3 burning enemies OR 1 burning Boss inside radius
    const threeBurnSnap = {
      ...baseSnap,
      phase: 'wave' as const,
      enemies: [
        makeEnemy({ id: 1, x: 490, y: 300, burnTimer: 2.0 }),
        makeEnemy({ id: 2, x: 500, y: 310, burnTimer: 1.5 }),
        makeEnemy({ id: 3, x: 510, y: 295, burnTimer: 0.8 }),
      ],
    };
    expect(
      evaluateLiveUltTactics(
        threeBurnSnap,
        makePreview({ slotIndex: 2, heroId: 'chigang', x: 500, y: 300, radius: 120, grade: 'good' }),
      ).isChigangDoubleShield,
    ).toBe(true);
    // Only 2 burning non-bosses -> false
    const twoBurnSnap = { ...threeBurnSnap, enemies: threeBurnSnap.enemies.slice(0, 2) };
    expect(
      evaluateLiveUltTactics(
        twoBurnSnap,
        makePreview({ slotIndex: 2, heroId: 'chigang', x: 500, y: 300, radius: 120, grade: 'good' }),
      ).isChigangDoubleShield,
    ).toBe(false);
    // Single burning Boss -> true
    const burnBossSnap = {
      ...baseSnap,
      phase: 'wave' as const,
      enemies: [makeEnemy({ id: 10, type: 'boss_w5_rocklord', isBoss: true, x: 500, y: 300, burnTimer: 1.2 })],
    };
    expect(
      evaluateLiveUltTactics(
        burnBossSnap,
        makePreview({ slotIndex: 2, heroId: 'chigang', x: 500, y: 300, radius: 120, grade: 'good' }),
      ).isChigangDoubleShield,
    ).toBe(true);
    // Early grade chigang cannot grant double shield
    expect(
      evaluateLiveUltTactics(
        burnBossSnap,
        makePreview({ slotIndex: 2, heroId: 'chigang', x: 500, y: 300, radius: 120, grade: 'early' }),
      ).isChigangDoubleShield,
    ).toBe(false);
  });

  it('warns on bilateral partner terrain mismatch in describeSwapFitBadge while keeping 4-arg calls identical', () => {
    // Moving chizhu (from choke) onto highland (good) while pushing partner jinge onto choke (neutral -> -12% on ink_tribulation)
    const trapGood = describeSwapFitBadge('chizhu', 'highland', 'ink_tribulation', false, 'jinge', 'choke');
    expect(trapGood.tone).toBe('mismatch');
    expect(trapGood.label).toBe('换此适配·⚠对方失位');

    // Moving linyan (from choke) onto spring (ideal) while pushing partner jinge onto choke keeps ideal tone + warning label
    const trapIdeal = describeSwapFitBadge('linyan', 'spring', 'ink_tribulation', false, 'jinge', 'choke');
    expect(trapIdeal.tone).toBe('ideal');
    expect(trapIdeal.label).toBe('✦ 换此绝配·⚠对方失位');

    // On normal difficulty (no mismatch damage penalty), no partner warning is appended
    const normalSwap = describeSwapFitBadge('chizhu', 'highland', 'normal', false, 'jinge', 'choke');
    expect(normalSwap.tone).toBe('good');
    expect(normalSwap.label).toBe('换此适配');

    // Bench deploy moves partner to bench (not sourceTerrain), so no warning
    const benchSwap = describeSwapFitBadge('chizhu', 'highland', 'ink_tribulation', true, 'jinge', 'choke');
    expect(benchSwap.tone).toBe('good');
    expect(benchSwap.label).toBe('上阵适配');
  });

  it('appends destination choke/spring bonuses (incl. mut_choke_mastery / terrain resonance) and highland anti-air cue in formatPrepSwapHint', () => {
    // qingya_trail: slot 0 = highland, slot 1 = choke, slot 2 = spring
    const sim = new RunelineSim(17002, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const baseSnap = sim.getSnapshot();

    // Moving onto empty choke slot #2 (index 1) -> +25%范围伤
    const chokeHint = formatPrepSwapHint(baseSnap, 0, null, 1)!;
    expect(chokeHint).toContain('+25%范围伤');

    // Moving onto empty spring slot #3 (index 2) -> +30%回能
    const springHint = formatPrepSwapHint(baseSnap, 0, null, 2)!;
    expect(springHint).toContain('+30%回能');

    // Scaled with mut_choke_mastery -> +50%范围伤 / +60%回能
    const masterySnap = { ...baseSnap, weeklyMutators: ['mut_choke_mastery' as const] };
    expect(formatPrepSwapHint(masterySnap, 0, null, 1)!).toContain('+50%范围伤');
    expect(formatPrepSwapHint(masterySnap, 0, null, 2)!).toContain('+60%回能');

    // Scaled with 1x pact_terrain_resonance (+50% terrain bonus) -> +37.5%范围伤 / +45%回能
    const resSnap = { ...baseSnap, endlessPacts: ['pact_terrain_resonance' as const] };
    expect(formatPrepSwapHint(resSnap, 0, null, 1)!).toContain('+37.5%范围伤');
    expect(formatPrepSwapHint(resSnap, 0, null, 2)!).toContain('+45%回能');

    // Moving onto highland during a flying wave (pz_01_highland_antiair: xingren at slot 7 choke -> empty slot 3 highland) -> ✈对空+25%
    const pzSim = new RunelineSim(130101, { puzzleId: 'pz_01_highland_antiair' });
    const pzSnap = pzSim.getSnapshot();
    const antiAirHint = formatPrepSwapHint(pzSnap, 7, null, 3)!;
    expect(antiAirHint).toContain('✈对空+25%');
    // Non-flying Wave 1 highland move does NOT show ✈对空+25%
    expect(formatPrepSwapHint(baseSnap, 0, null, 3)!).not.toContain('✈对空+25%');
  });

  it('orders banner & charger traits before generic shield, mentions 145px aura, and emits charger/banner readiness hints in buildPrepWaveIntel', () => {
    // 1) W14 (banner_spirit + ward_turtle + gale_moth): banner appears BEFORE shield, and counterHint mentions 145px
    const simW14 = new RunelineSim(17003, { waveSet: 'm1_full', startWave: 14, starterHeroes: ['jinge'] });
    const intel14 = buildPrepWaveIntel(simW14.getSnapshot())!;
    const bannerIdx = intel14.traits.findIndex((t) => t.key === 'banner');
    const shieldIdx = intel14.traits.findIndex((t) => t.key === 'shield');
    expect(bannerIdx).toBeGreaterThanOrEqual(0);
    expect(shieldIdx).toBeGreaterThan(bannerIdx);
    const bannerEntry = intel14.enemies.find((e) => e.id === 'banner_spirit')!;
    expect(bannerEntry.tooltip).toContain('145px');

    // 2) W12 (horn_charger + mist_shade) with 影 hero (yingfeng) + NO charge breaker deployed:
    //    - bench empty -> generic charger readiness hint
    //    - bench has luodun -> names 落盾 to swap in!
    //    - with ink_tribulation (adds vanguard shield) -> charger trait still comes BEFORE generic shield
    const simW12 = new RunelineSim(17004, {
      waveSet: 'm1_full',
      startWave: 12,
      difficulty: 'ink_tribulation',
      starterHeroes: ['yingfeng', 'chizhu'],
    });
    const w12Snap = simW12.getSnapshot();
    const intel12 = buildPrepWaveIntel(w12Snap)!;
    const chargerIdx = intel12.traits.findIndex((t) => t.key === 'charger');
    const w12ShieldIdx = intel12.traits.findIndex((t) => t.key === 'shield');
    expect(chargerIdx).toBeGreaterThanOrEqual(0);
    expect(w12ShieldIdx).toBeGreaterThan(chargerIdx);
    expect(intel12.readinessHint).toContain('冲阵角魅');
    expect(intel12.readinessHint).toContain('无击退/冰封断冲将');

    const w12WithBenchBreaker = {
      ...w12Snap,
      bench: [{ instanceId: 99, id: 'luodun' as const, star: 1 as const }],
    };
    const intel12Bench = buildPrepWaveIntel(w12WithBenchBreaker)!;
    expect(intel12Bench.readinessHint).toContain(HERO_DEFS.luodun.name);

    // 3) W24 (banner_spirit + horn_charger, no flying/stealth): with a charge breaker off highland, emits 145px banner readiness hint unconditionally!
    const simW24 = new RunelineSim(17005, {
      waveSet: 'm1_full',
      startWave: 24,
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const w24Snap = simW24.getSnapshot();
    const w24OffHighland = {
      ...w24Snap,
      heroes: w24Snap.heroes.map((h) => ({ ...h, terrain: 'choke' as const })),
    };
    const intel24 = buildPrepWaveIntel(w24OffHighland)!;
    expect(intel24.traits.some((t) => t.key === 'banner')).toBe(true);
    expect(intel24.traits.some((t) => t.key === 'flying')).toBe(false);
    expect(intel24.readinessHint).toContain('墨幡魅(145px护盾光环)');
    expect(getUpcomingWaveTerrainMask(w24Snap)).toBe(4 | 8);
  });

  it('computes exact zero-allocation terrain bitmasks in getUpcomingWaveTerrainMask', () => {
    // pz_01_highland_antiair: flying (1) only
    const pzSnap = new RunelineSim(130101, { puzzleId: 'pz_01_highland_antiair' }).getSnapshot();
    expect(getUpcomingWaveTerrainMask(pzSnap)).toBe(1);

    // W12: horn_charger (4) only
    const w12Snap = new RunelineSim(17006, { waveSet: 'm1_full', startWave: 12, starterHeroes: ['jinge'] }).getSnapshot();
    expect(getUpcomingWaveTerrainMask(w12Snap)).toBe(4);

    // W14: gale_moth (1) + banner_spirit (8) = 9
    const w14Snap = new RunelineSim(17007, { waveSet: 'm1_full', startWave: 14, starterHeroes: ['jinge'] }).getSnapshot();
    expect(getUpcomingWaveTerrainMask(w14Snap)).toBe(1 | 8);

    // W15: gale_moth + boss_w15_frostgale -> flying (1) only
    const w15Snap = new RunelineSim(17008, { waveSet: 'm1_full', startWave: 15, starterHeroes: ['jinge'] }).getSnapshot();
    expect(getUpcomingWaveTerrainMask(w15Snap)).toBe(1);

    // W7: ink_slime -> split (2)
    const w7Snap = new RunelineSim(17009, { waveSet: 'm1_full', startWave: 7, starterHeroes: ['jinge'] }).getSnapshot();
    expect(getUpcomingWaveTerrainMask(w7Snap) & 2).toBe(2);
  });

  it('M18: resolves collision-free live unlock toast placements across modal, boss, double-strip, and prep views', () => {
    expect(
      resolveLiveUnlockToastPlacement({
        isModalOpen: true,
        hasActiveBoss: false,
        hasSkyGuide: true,
        hasModeStrip: true,
        hasPrepStrip: true,
      }),
    ).toBe('modal-bottom');

    expect(
      resolveLiveUnlockToastPlacement({
        isModalOpen: false,
        hasActiveBoss: true,
        hasSkyGuide: false,
        hasModeStrip: true,
        hasPrepStrip: false,
      }),
    ).toBe('below-boss');

    expect(
      resolveLiveUnlockToastPlacement({
        isModalOpen: false,
        hasActiveBoss: false,
        hasSkyGuide: false,
        hasModeStrip: true,
        hasPrepStrip: true,
      }),
    ).toBe('below-double-top');

    expect(
      resolveLiveUnlockToastPlacement({
        isModalOpen: false,
        hasActiveBoss: false,
        hasSkyGuide: true,
        hasModeStrip: false,
        hasPrepStrip: false,
      }),
    ).toBe('below-top');

    expect(
      resolveLiveUnlockToastPlacement({
        isModalOpen: false,
        hasActiveBoss: false,
        hasSkyGuide: false,
        hasModeStrip: false,
        hasPrepStrip: true,
      }),
    ).toBe('below-top');

    expect(
      resolveLiveUnlockToastPlacement({
        isModalOpen: false,
        hasActiveBoss: false,
        hasSkyGuide: false,
        hasModeStrip: false,
        hasPrepStrip: false,
      }),
    ).toBe('default');
  });

  it('M18-2: blocks Phaser canvas pointer clicks/hovers whenever any overlay modal or modal phase is open', () => {
    const clearFlags = {
      welcomeOpen: false,
      metaModalOpen: false,
      settingsModalOpen: false,
      cheatsheetModalOpen: false,
      customModalOpen: false,
      puzzleModalOpen: false,
    };

    expect(isCanvasPointerBlocked({ ...clearFlags, phase: 'prep' })).toBe(false);
    expect(isCanvasPointerBlocked({ ...clearFlags, phase: 'wave' })).toBe(false);
    expect(isCanvasPointerBlocked({ ...clearFlags })).toBe(false);

    // Every overlay modal flag must block canvas input even during prep/wave/replay (phase omitted)
    expect(isCanvasPointerBlocked({ ...clearFlags, metaModalOpen: true })).toBe(true);
    expect(isCanvasPointerBlocked({ ...clearFlags, welcomeOpen: true, phase: 'prep' })).toBe(true);
    expect(isCanvasPointerBlocked({ ...clearFlags, metaModalOpen: true, phase: 'prep' })).toBe(true);
    expect(isCanvasPointerBlocked({ ...clearFlags, settingsModalOpen: true, phase: 'wave' })).toBe(true);
    expect(isCanvasPointerBlocked({ ...clearFlags, cheatsheetModalOpen: true, phase: 'wave' })).toBe(true);
    expect(isCanvasPointerBlocked({ ...clearFlags, customModalOpen: true, phase: 'prep' })).toBe(true);
    expect(isCanvasPointerBlocked({ ...clearFlags, puzzleModalOpen: true, phase: 'prep' })).toBe(true);

    // Non-replay modal phases must also block canvas input
    expect(isCanvasPointerBlocked({ ...clearFlags, phase: 'draft' })).toBe(true);
    expect(isCanvasPointerBlocked({ ...clearFlags, phase: 'reward' })).toBe(true);
    expect(isCanvasPointerBlocked({ ...clearFlags, phase: 'victory' })).toBe(true);
    expect(isCanvasPointerBlocked({ ...clearFlags, phase: 'defeat' })).toBe(true);
  });

  it('M18-3: offsets canvas banner below active mode strips and computes safe modal guide clearance', () => {
    // Canvas banner avoids top puzzle/weekly/endless mode strips and shifts right for Boss HP bar
    expect(resolveCanvasBannerPosition(false, false)).toEqual({ x: 785, y: 78 });
    expect(resolveCanvasBannerPosition(true, false)).toEqual({ x: 830, y: 92 });
    expect(resolveCanvasBannerPosition(false, true)).toEqual({ x: 785, y: 114 });
    expect(resolveCanvasBannerPosition(true, true)).toEqual({ x: 830, y: 114 });

    // Modal guide clearance falls back to 88px on zero/invalid measurements and adds 14px breathing room
    expect(computeModalGuideOffsetPx(0)).toBe(88);
    expect(computeModalGuideOffsetPx(-10)).toBe(88);
    expect(computeModalGuideOffsetPx(Number.NaN)).toBe(88);
    expect(computeModalGuideOffsetPx(40)).toBe(64);
    expect(computeModalGuideOffsetPx(58)).toBe(72);
    expect(computeModalGuideOffsetPx(82.3)).toBe(97);
  });

  it('M18-4 / Block 10 UI: displays dual-boss readiness hint on W50 Twin-Boss and renders per-map Endless records & milestones in MetaModal', () => {
    // 1) Twin-Boss Wave 50 prep intel lists BOTH bosses' skill names in readinessHint
    const sim = new RunelineSim(202611, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan', 'chizhu', 'xingren'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 3 }); // put hero on highland so boss hint isn't preempted by flying hint
    const baseSnap = sim.getSnapshot();
    const twinSnap = {
      ...baseSnap,
      phase: 'prep' as const,
      endlessMode: true,
      wave: 50,
      isTwinBossWave: true,
      endlessAffixes: ['resonance_flux' as const, 'swift_ink' as const],
    };
    const twinIntel = buildPrepWaveIntel(twinSnap);
    expect(twinIntel).not.toBeNull();
    expect(twinIntel!.readinessHint).toContain('双王压境');
    expect(twinIntel!.readinessHint).toContain(' / ');
    expect(twinIntel!.readinessHint).toContain('1.02s');

    // 2) MetaModal hides Endless card on fresh 0-victory save, and renders all maps + 5 milestones once unlocked
    const freshStore = new MetaProgressStore(null);
    const freshHtml = renderMetaModalBody({
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      achievementFilter: 'all',
      todayDailyDate: '2026-12-02',
      dailySeed: 20261202,
      metaData: freshStore.getData(),
      runMode: 'standard',
      isCustomMode: false,
      isPuzzleMode: false,
      unlockedHeroCount: 10,
      unlockedRuneCount: 24,
      activeHeroPoolCount: 10,
      activeRunePoolCount: 24,
      replayActionNotice: '',
      unlockFeedback: '',
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(freshHtml).not.toContain('data-role="meta-endless-card"');

    const endlessHtml = renderMetaModalBody({
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      achievementFilter: 'all',
      todayDailyDate: '2026-12-02',
      dailySeed: 20261202,
      metaData: {
        ...freshStore.getData(),
        victories: 2,
        bestWave: 30,
        bestEndlessWave: 52,
        bestEndlessByMap: { qingya_trail: 52, ink_spiral: 41 },
        claimedEndlessMilestones: ['endless_w35', 'endless_w40', 'endless_w45', 'endless_w50'],
      },
      runMode: 'standard',
      isCustomMode: false,
      isPuzzleMode: false,
      unlockedHeroCount: 20,
      unlockedRuneCount: 48,
      activeHeroPoolCount: 20,
      activeRunePoolCount: 48,
      replayActionNotice: '',
      unlockFeedback: '',
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(endlessHtml).toContain('data-role="meta-endless-card"');
    expect(endlessHtml).toContain('里程碑 4 / 5（+300/460 墨晶）');
    expect(endlessHtml).toContain('青崖 · W52');
    expect(endlessHtml).toContain('太极 · W41');
    expect(endlessHtml).toContain('✓ W50 双王压境 +120晶');
    expect(endlessHtml).toContain('W60 墨渊六十 +160晶');
    expect(ALL_MAP_IDS.length).toBeGreaterThanOrEqual(4);
  });

  it('M18-5 / Map 5 Mirror Link UI: previews shared-Highland range parity, describes linked slot/inspector badges & clears inner plinth arcs', () => {
    // 1) Puzzle #13 (mirror_crossing, Normal): starts with 0 links; after 2 swaps -> #1↔#8 (影) & #2↔#7 (星)
    const pz13 = new RunelineSim(131313, { puzzleId: 'pz_13_mirror_crossing_link' });
    expect(describeSlotMirrorLink(pz13.getSnapshot(), 0)).toBeNull();
    expect(describeSlotMirrorLink(pz13.getSnapshot(), 7)).toBeNull();

    // Preview swapping #2 yingfeng -> #1 Highland (opposite #8 linyan): lights up 影 link on [0, 7]
    const prevYingToHighland = computeMirrorLinkPreview(
      pz13.getSnapshot(),
      'yingfeng',
      0,
      1,
      'chizhu',
    );
    expect(prevYingToHighland.linkedPartnerSlot).toBe(7);
    expect(prevYingToHighland.linkedPartnerName).toBe(HERO_DEFS.linyan.name);
    expect(prevYingToHighland.sharedTags).toEqual(['影']);
    expect(prevYingToHighland.sharedHighland).toBe(false); // partner #8 is spring, dest #1 is highland

    pz13.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 }); // yingfeng #0 <-> linyan #7 linked!
    const snapAfter1 = pz13.getSnapshot();
    const linyanLink = describeSlotMirrorLink(snapAfter1, 7)!;
    expect(linyanLink).not.toBeNull();
    expect(linyanLink.partnerSlot).toBe(0);
    expect(linyanLink.partnerHotkey).toBe(1);
    expect(linyanLink.badgeText).toBe('⇄#1');
    expect(linyanLink.sharedTags).toEqual(['影']);
    expect(linyanLink.sharedBonusShort).toBe('共高台+12.5%射程');
    expect(linyanLink.ultEnergyShare).toBe(6);
    expect(linyanLink.leylineActive).toBe(false);
    expect(linyanLink.inspectorSummary).toContain('⇄ 镜映 #1影锋(影)');
    expect(linyanLink.inspectorSummary).toContain('共高台+12.5%射程');
    expect(linyanLink.inspectorSummary).toContain('+6能');

    // Hovering #8 (spring, opposite #1 Highland) with a 影 bench hero yields sharedHighland=true & exact projected range parity!
    const benchPrev = computeMirrorLinkPreview(snapAfter1, 'moxiao', 7, null, null);
    expect(benchPrev.linkedPartnerSlot).toBe(0);
    expect(benchPrev.sharedHighland).toBe(true);
    const projectedRange = computeProjectedHeroRange(
      'moxiao',
      'spring',
      snapAfter1.runeBonuses,
      snapAfter1.weeklyMutators,
      0,
      benchPrev.sharedHighland,
    );
    expect(projectedRange).toBeCloseTo(HERO_DEFS.moxiao.range * 1.125, 4);

    // 2) Puzzle #16 (mirror_crossing, Abyss Seal + leyline_mirror_tide): 3 swaps activate all 3 pairs with +10 energy & leyline flag!
    const pz16 = new RunelineSim(131616, { puzzleId: 'pz_16_mirror_twin_boss_finale' });
    pz16.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    pz16.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 });
    pz16.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 4 });
    const snap16 = pz16.getSnapshot();
    const bingzhangLink = describeSlotMirrorLink(snap16, 3)!; // #4 冰嶂 (Spring) <-> #5 雪鸦 (Highland)
    expect(bingzhangLink).not.toBeNull();
    expect(bingzhangLink.badgeText).toBe('⇄#5');
    expect(bingzhangLink.leylineActive).toBe(true);
    expect(bingzhangLink.ultEnergyShare).toBe(10);
    expect(bingzhangLink.inspectorSummary).toContain('双映脉✓');
    expect(bingzhangLink.tooltip).toContain('镜湖双映脉');
    // Verify placed #4 冰嶂 effectiveRange matches computeProjectedHeroRange(..., sharedHighland = true)
    const placedBing = snap16.slots[3]!;
    expect(placedBing.effectiveRange).toBeCloseTo(
      computeProjectedHeroRange(
        placedBing.id,
        placedBing.terrain,
        snap16.runeBonuses,
        snap16.weeklyMutators,
        0,
        true,
      ),
      4,
    );

    // 3) mut_choke_mastery & pact_terrain_resonance scale shared terrain bonuses accurately across Highland/Choke/Spring
    const doubledSnap = { ...snapAfter1, weeklyMutators: ['mut_choke_mastery' as const] };
    expect(describeSlotMirrorLink(doubledSnap, 7)?.sharedBonusShort).toBe('共高台+25%射程');
    const resonanceSnap = { ...snapAfter1, endlessPacts: ['pact_terrain_resonance' as const] };
    expect(describeSlotMirrorLink(resonanceSnap, 7)?.sharedBonusShort).toBe('共高台+18.8%射程');
    expect(describeSlotMirrorLink(snapAfter1, 0)?.sharedBonusShort).toBe('共泉眼+15%回能');
    expect(describeSlotMirrorLink(resonanceSnap, 0)?.sharedBonusShort).toBe('共泉眼+22.5%回能');
    // Choke partner (#2 luodun <-> #7 chigang in pz_16)
    expect(describeSlotMirrorLink(snap16, 6)?.sharedBonusShort).toContain('共隘口+12.5%伤');

    // 4) computeMirrorLinkPreview edge cases: same-hero exclusion, self-pair swap, empty partner, non-mirror map
    expect(computeMirrorLinkPreview(snapAfter1, 'yingfeng', 7, null, null).linkedPartnerSlot).toBeNull();
    const selfSwapPrev = computeMirrorLinkPreview(snapAfter1, 'yingfeng', 7, 0, 'linyan');
    expect(selfSwapPrev.linkedPartnerSlot).toBe(0);
    expect(selfSwapPrev.sharedHighland).toBe(true);
    expect(computeMirrorLinkPreview(snapAfter1, 'yingfeng', 7, 0, null).linkedPartnerSlot).toBeNull();

    // 5) Non-mirror maps always return null for both describeSlotMirrorLink & computeMirrorLinkPreview
    const qingyaSnap = new RunelineSim(17010, {
      mapId: 'qingya_trail',
      enableDraft: false,
      starterHeroes: ['jinge', 'yingfeng'],
    }).getSnapshot();
    expect(describeSlotMirrorLink(qingyaSnap, 0)).toBeNull();
    expect(computeMirrorLinkPreview(qingyaSnap, 'jinge', 7, 0, null).linkedPartnerSlot).toBeNull();

    // 6) Outer mirror cord arc offsets clear inner plinths (#2/#7 north, #3/#6 south)
    expect(getMirrorCordControlOffset(0)).toBeLessThan(-80);
    expect(getMirrorCordControlOffset(1)).toBe(0);
    expect(getMirrorCordControlOffset(2)).toBe(0);
    expect(getMirrorCordControlOffset(3)).toBeGreaterThan(80);
  });

  it('M18-7 / Block 14 UI: flags periodic enemy shields in buildPrepWaveIntel when mut_aftershock_pulse is active', () => {
    const baseSnap = new RunelineSim(18701, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['jinge'],
    }).getSnapshot();
    expect(buildPrepWaveIntel(baseSnap)?.traits.some((t) => t.key === 'shield')).toBe(false);

    const pulseSnap = { ...baseSnap, weeklyMutators: ['mut_aftershock_pulse' as const] };
    expect(buildPrepWaveIntel(pulseSnap)?.traits.some((t) => t.key === 'shield')).toBe(true);
  });

  it('M18-9 / Block 20 UI: surfaces mut_overcharge_tide amp & mut_ideal_resonance penalties / Map #5 cross-bank rescue', () => {
    // 1) computeEffectiveOverchargeAmpPer10 stacks rune_overcharge_amp (+0.06) and mut_overcharge_tide (+0.08 -> +0.14)
    const pz28Sim = new RunelineSim(132828, { puzzleId: 'pz_28_mirror_dual_resonance_finale' });
    const pz28Snap = pz28Sim.getSnapshot();
    expect(computeEffectiveOverchargeAmpPer10(pz28Snap)).toBeCloseTo(0.14, 6);
    expect(
      computeEffectiveOverchargeAmpPer10({
        ...pz28Snap,
        runeBonuses: { ...pz28Snap.runeBonuses, overchargeAmpPer10: 0 },
      }),
    ).toBeCloseTo(0.08, 6);

    // 2) Puzzle #28 (abyss_seal + mut_ideal_resonance): slot #6 (index 5, choke) linyan is neutral & unrescued -> 0.80 * 0.85 = 0.68 (-32%)
    expect(isSlotIdealResonant(pz28Snap, 5)).toBe(false);
    expect(computeSlotMismatchDamageMult(pz28Snap, 5)).toBeCloseTo(0.68, 4);
    // Own-ideal slot #8 (index 7, spring) qingsuo is resonant -> 1.0x
    expect(isSlotIdealResonant(pz28Snap, 7)).toBe(true);
    expect(computeSlotMismatchDamageMult(pz28Snap, 7)).toBe(1);

    // 3) Puzzle #26 (ink_tribulation + mut_ideal_resonance on Map #5): swapping jinge->#1 & xingren->#8 activates 1<->8 cross-bank ideal resonance!
    const pz26Sim = new RunelineSim(132626, { puzzleId: 'pz_26_mirror_ideal_rescue' });
    const pz26Before = pz26Sim.getSnapshot();
    // Initial slot #2 (index 1, choke) jinge is neutral -> 0.88 * 0.85 = 0.748 (-25%)
    expect(computeSlotMismatchDamageMult(pz26Before, 1)).toBeCloseTo(0.748, 4);
    // Perform #2->#1 and #3->#8 swaps -> xingren (highland-ideal) on #8 spring inherits highland via #1 jinge (锋 link)
    expect(pz26Sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 })).toBe(true);
    const pz26Mid = pz26Sim.getSnapshot();
    const prevXingrenTo8 = computeMirrorLinkPreview(pz26Mid, 'xingren', 7, 2, null);
    expect(prevXingrenTo8.sharedIdealTerrain).toBe(true);
    const swapBadge = describeSwapFitBadge(
      'xingren',
      'spring',
      'ink_tribulation',
      false,
      undefined,
      undefined,
      pz26Mid.weeklyMutators,
      prevXingrenTo8.sharedIdealTerrain,
    );
    expect(swapBadge.tone).toBe('ideal');
    expect(swapBadge.label).toBe('✦ 换此跨岸同调');

    expect(pz26Sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 7 })).toBe(true);
    const pz26After = pz26Sim.getSnapshot();
    expect(isSlotIdealResonant(pz26After, 7)).toBe(true);
    expect(computeSlotMismatchDamageMult(pz26After, 7)).toBe(1);
    const mirror8 = describeSlotMirrorLink(pz26After, 7)!;
    expect(mirror8.inspectorSummary).toContain('跨岸同调✓');
    expect(mirror8.tooltip).toContain('地脉同调');

    // 4) Normal difficulty + mut_ideal_resonance warns -15% on unrescued neutral swap
    const normalIdealSwap = describeSwapFitBadge(
      'jinge',
      'choke',
      'normal',
      false,
      undefined,
      undefined,
      ['mut_ideal_resonance'],
      false,
    );
    expect(normalIdealSwap.tone).toBe('mismatch');
    expect(normalIdealSwap.label).toBe('⚠ 换此失位-15%');

    // 5) Ascension + mut_ideal_resonance on Map #5: own-neutral slot rescued by cross-bank mirror
    // still retains Ascension mismatch penalty (0.88 Ink / 0.80 Abyss) while avoiding the 0.85x mutator penalty
    const ascRescuedInk = describeSwapFitBadge(
      'linyan',
      'choke',
      'ink_tribulation',
      false,
      undefined,
      undefined,
      ['mut_ideal_resonance'],
      true,
    );
    expect(ascRescuedInk.tone).toBe('mismatch');
    expect(ascRescuedInk.label).toBe('⚠ 换此失位-12%');

    const ascRescuedAbyss = describeSwapFitBadge(
      'linyan',
      'choke',
      'abyss_seal',
      false,
      undefined,
      undefined,
      ['mut_ideal_resonance'],
      true,
    );
    expect(ascRescuedAbyss.tone).toBe('mismatch');
    expect(ascRescuedAbyss.label).toBe('⚠ 换此失位-20%');

    const ascRescueSim = new RunelineSim(18955, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['linyan', 'xueya'],
      weeklyMutators: ['mut_ideal_resonance'],
    });
    // Place linyan (spring-ideal, choke-neutral) on #2 choke (index 1) and xueya (霜-partner) on #7 spring (index 6)
    const initSlots = ascRescueSim.getSnapshot().slots;
    const linyanSlot = initSlots.findIndex((s) => s?.id === 'linyan');
    if (linyanSlot !== 1) expect(ascRescueSim.issueCommand({ type: 'swap_slot', fromSlot: linyanSlot, toSlot: 1 })).toBe(true);
    const xueyaSlot = ascRescueSim.getSnapshot().slots.findIndex((s) => s?.id === 'xueya');
    if (xueyaSlot !== 6) expect(ascRescueSim.issueCommand({ type: 'swap_slot', fromSlot: xueyaSlot, toSlot: 6 })).toBe(true);
    const ascRescueSnap = ascRescueSim.getSnapshot();
    expect(isSlotIdealResonant(ascRescueSnap, 1)).toBe(true);
    expect(computeSlotMismatchDamageMult(ascRescueSnap, 1)).toBeCloseTo(0.88, 4);
  });

  it('M18-10: evaluates mut_execution_window exec/shell/aftershock live tactics, continuous overcharge %, tri-balance move predictions, Map #5 mirror candidate badges & inspector leyline lines', () => {
    // 1) Continuous overcharge bonus percentage matches engine.ts: (ocExtra / 10) * ocAmpPer10
    const ocSnap = new RunelineSim(181001, {
      waveSet: 'm1_full',
      starterHeroes: ['jinge'],
      starterRunes: ['rune_overcharge_amp'],
      weeklyMutators: ['mut_overcharge_tide'],
    }).getSnapshot();
    expect(computeOverchargeBonusPct(ocSnap, 15)).toBe(21); // 1.5 * 14% = 21%
    expect(computeOverchargeBonusPct(ocSnap, 65)).toBe(91); // 6.5 * 14% = 91%

    // 2) LiveUltTactics tracks execHits (<=45%), shellHits (>=70%) & willTriggerAftershock
    const baseExecSim = new RunelineSim(181002, {
      waveSet: 'm1_full',
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_execution_window', 'mut_aftershock_pulse'],
    });
    baseExecSim.issueCommand({ type: 'start_wave' });
    baseExecSim.step(90);
    const baseExecSnap = baseExecSim.getSnapshot();
    const templateEnemy = baseExecSnap.enemies[0]!;
    const fakeEnemies: EnemyState[] = [
      { ...templateEnemy, id: 901, x: 300, y: 300, hp: 45, maxHp: 100, shield: 0, maxShield: 0 }, // exact 0.45 boundary -> execHits
      { ...templateEnemy, id: 902, x: 310, y: 300, hp: 70, maxHp: 100, shield: 0, maxShield: 0 }, // exact 0.70 unshielded -> shellHits
      { ...templateEnemy, id: 903, x: 305, y: 300, hp: 55, maxHp: 100, shield: 0, maxShield: 0 }, // mid-band (neither)
      { ...templateEnemy, id: 904, x: 308, y: 300, hp: 90, maxHp: 100, shield: 25, maxShield: 25 }, // shielded >=70% -> exempt from shellHits!
    ];
    const execSnap = { ...baseExecSnap, enemies: fakeEnemies };
    const tBoth = evaluateLiveUltTactics(
      execSnap,
      makePreview({ slotIndex: 0, x: 300, y: 300, radius: 90, grade: 'perfect', hitCount: 3 }),
    );
    expect(tBoth.hasExecWindowMut).toBe(true);
    expect(tBoth.execHits).toBe(1);
    expect(tBoth.shellHits).toBe(1);
    expect(tBoth.willTriggerAftershock).toBe(true);

    // pact_dual_echo also enables willTriggerAftershock without mut_aftershock_pulse
    const pactEchoTactics = evaluateLiveUltTactics(
      { ...execSnap, weeklyMutators: [], endlessPacts: ['pact_dual_echo'] },
      makePreview({ slotIndex: 0, x: 300, y: 300, radius: 90, grade: 'perfect', hitCount: 3 }),
    );
    expect(pactEchoTactics.willTriggerAftershock).toBe(true);

    const tShellOnly = evaluateLiveUltTactics(
      { ...baseExecSnap, enemies: [fakeEnemies[1]!] },
      makePreview({ slotIndex: 0, x: 300, y: 300, radius: 90, grade: 'good', hitCount: 2 }),
    );
    expect(tShellOnly.execHits).toBe(0);
    expect(tShellOnly.shellHits).toBe(1);
    expect(tShellOnly.willTriggerAftershock).toBe(false);

    // 3) Map #1 Ascension leyline_tri_balance: predictTriBalanceAfterMove (incl. neutral-fit negative case!) & formatPrepSwapHint & inspector chip
    // qingya_trail slots: 0=highland, 1=choke, 2=spring, 3=highland, 4=choke, 5=spring
    const triSim = new RunelineSim(181003, {
      mapId: 'qingya_trail',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan', 'chizhu'], // start on 0(highland), 1(choke), 2(spring)
    });
    // Swap slot 1 (linyan) -> slot 5 (spring) and slot 2 (chizhu) -> slot 3 (highland), leaving choke empty!
    expect(triSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 })).toBe(true);
    expect(triSim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 3 })).toBe(true);
    const triMissingSnap = triSim.getSnapshot();
    const triStat = getTriBalanceStatus(triMissingSnap)!;
    expect(triStat.active).toBe(false);
    expect(triStat.missing).toEqual(['choke']);
    // Placing neutral-fit hero (jinge is single-target -> choke neutral!) onto missing choke slot 1 MUST NOT activate Tri-Balance!
    expect(predictTriBalanceAfterMove(triMissingSnap, 'jinge', 1, null, null)).toBeNull();
    // Moving chizhu (choke-ideal) from slot 3 (highland, jinge still holds slot 0 highland) -> slot 1 (choke) activates Tri-Balance!
    expect(predictTriBalanceAfterMove(triMissingSnap, 'chizhu', 1, 3, null)).toBe('activates');
    const triActivateHint = formatPrepSwapHint(triMissingSnap, 3, null, 1)!;
    expect(triActivateHint).toContain('✦立启三才镇岳阵');
    expect(triActivateHint).not.toContain('·启三才'); // no duplicate suffix in hint!
    expect(describeActiveMapLeylineForSlot(triMissingSnap, 0)?.tone).toBe('warn');

    // Now execute the move -> Tri-Balance active; moving slot 1 (only choke) back to empty slot 3 breaks it!
    expect(triSim.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 1 })).toBe(true);
    const triActiveSnap = triSim.getSnapshot();
    expect(getTriBalanceStatus(triActiveSnap)?.active).toBe(true);
    expect(predictTriBalanceAfterMove(triActiveSnap, 'chizhu', 3, 1, null)).toBe('breaks');
    expect(formatPrepSwapHint(triActiveSnap, 1, null, 3)).toContain('⚠将断三才镇岳阵');
    expect(describeActiveMapLeylineForSlot(triActiveSnap, 0)?.tone).toBe('active');

    // 4) describeSwapFitBadge surfaces compact ⇄镜映 and 启三才 / ⚠断三才 tags
    expect(
      describeSwapFitBadge('jinge', 'highland', 'normal', false, undefined, undefined, [], false, false, true, null)
        .label,
    ).toBe('✦绝配·⇄镜映');
    expect(
      describeSwapFitBadge('chizhu', 'spring', 'ink_tribulation', false, undefined, undefined, [], false, false, false, 'activates')
        .label,
    ).toBe('适配·启三才');
    expect(
      describeSwapFitBadge('chizhu', 'choke', 'ink_tribulation', false, undefined, undefined, [], false, false, false, 'breaks')
        .tone,
    ).toBe('mismatch');

    // 5) v11 P1-4: willTriggerAftershock gates on effectiveHitCount >= 3 (summons = 0.5 weight), not raw hitCount
    const summonMismatch = evaluateLiveUltTactics(
      { ...baseExecSnap, weeklyMutators: ['mut_aftershock_pulse'] },
      makePreview({
        slotIndex: 0,
        x: 300,
        y: 300,
        radius: 90,
        grade: 'perfect',
        hitCount: 4,
        effectiveHitCount: 2.5,
      }),
    );
    expect(summonMismatch.willTriggerAftershock).toBe(false);

    const summonQualified = evaluateLiveUltTactics(
      { ...baseExecSnap, weeklyMutators: ['mut_aftershock_pulse'] },
      makePreview({
        slotIndex: 0,
        x: 300,
        y: 300,
        radius: 90,
        grade: 'perfect',
        hitCount: 4,
        effectiveHitCount: 3,
      }),
    );
    expect(summonQualified.willTriggerAftershock).toBe(true);
  });

  it('M18-15: computes forfeited overcharge energy, Map #5 Mirror Link break warnings, leyline terrain bonuses & shieldless exec copy', () => {
    // 1) computeForfeitedOverchargeEnergy mirrors engine.ts getPostCastRefundCaps
    expect(computeForfeitedOverchargeEnergy({ energy: 100, maxEnergy: 100, maxOvercharge: 140 })).toBe(0);
    expect(computeForfeitedOverchargeEnergy({ energy: 138.9, maxEnergy: 100, maxOvercharge: 140 })).toBe(38);
    expect(computeForfeitedOverchargeEnergy({ energy: 170, maxEnergy: 100, maxOvercharge: 150 })).toBe(65);
    expect(computeForfeitedOverchargeEnergy({ energy: 188, maxEnergy: 100, maxOvercharge: 190 })).toBe(82);
    expect(computeForfeitedOverchargeEnergy({ energy: 170, maxEnergy: 100, maxOvercharge: 190 })).toBe(70);

    // 2) Map 5 (mirror_crossing) Mirror Link break prediction & tooltip cap differentiation
    const mirrorSim = new RunelineSim(181501, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'yingfeng'], // slots 0 & 1 initially; move yingfeng to slot 7 (mirror of 0)
    });
    expect(mirrorSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 })).toBe(true);
    const mirrorSnap = mirrorSim.getSnapshot();
    expect(mirrorSnap.mirrorLinkedSlots).toContain(0);
    expect(mirrorSnap.mirrorLinkedSlots).toContain(7);
    expect(describeSlotMirrorLink(mirrorSnap, 0)?.tooltip).toContain('2秒防刷上限10能');

    // Moving slot 0 (jinge) to empty slot 1 breaks #0<->#7 with yingfeng!
    expect(predictMirrorLinkBreaksAfterMove(mirrorSnap, 'jinge', 1, 0, null)).toEqual(['影锋']);
    const breakHint = formatPrepSwapHint(mirrorSnap, 0, null, 1)!;
    expect(breakHint).toContain('⚠将断镜映(影锋)');
    expect(breakHint).not.toContain('·断镜映');

    // Swapping slot 0 (jinge) directly with mirror partner slot 7 (yingfeng) preserves the link
    expect(predictMirrorLinkBreaksAfterMove(mirrorSnap, 'jinge', 7, 0, 'yingfeng')).toEqual([]);
    const selfSwapHint = formatPrepSwapHint(mirrorSnap, 0, null, 7)!;
    expect(selfSwapHint).not.toContain('⚠将断镜映');

    const breakBadge = describeSwapFitBadge(
      'jinge',
      'highland',
      'normal',
      false,
      undefined,
      undefined,
      [],
      false,
      false,
      false,
      null,
      true,
    );
    expect(breakBadge).toEqual({
      tone: 'mismatch',
      label: '绝配·⚠断镜映',
      shortLabel: '绝配·断镜映',
    });

    // Ascension Mirror Tide expands 2s cap to 14
    const mirrorAscSim = new RunelineSim(181502, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'yingfeng'],
    });
    expect(mirrorAscSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 })).toBe(true);
    expect(describeSlotMirrorLink(mirrorAscSim.getSnapshot(), 0)?.tooltip).toContain(
      '双映脉2秒上限扩至14能',
    );

    // 3) formatDestTerrainBonus reflects Ascension map leylines & rune_highland_crown
    const summitSim = new RunelineSim(181503, {
      mapId: 'star_summit',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
      starterRunes: ['rune_highland_crown'],
    });
    expect(summitSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 })).toBe(true);
    const summitHint = formatPrepSwapHint(summitSim.getSnapshot(), 3, null, 0)!;
    expect(summitHint).toContain('+44%伤/+28%穿/+12%速');

    const spiralSim = new RunelineSim(181504, {
      mapId: 'ink_spiral',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['chizhu'], // slot 0 highland -> hover slot 1 choke (+25% base + 15% spiral = +40%)
    });
    expect(formatPrepSwapHint(spiralSim.getSnapshot(), 0, null, 1)!).toContain('+40%范围伤');

    const ravineSim = new RunelineSim(181505, {
      mapId: 'youjian_ravine',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['linyan'], // slot 0 spring -> hover slot 4 spring (+30% base + 24% spring echo = +54%)
    });
    expect(formatPrepSwapHint(ravineSim.getSnapshot(), 0, null, 4)!).toContain('+54%回能');

    // 4) mut_execution_window readiness hint explicitly says 无盾硬壳
    const execIntel = buildPrepWaveIntel(
      new RunelineSim(181506, {
        waveSet: 'm1_full',
        startWave: 1,
        enableDraft: false,
        starterHeroes: ['jinge'],
        weeklyMutators: ['mut_execution_window'],
      }).getSnapshot(),
    );
    expect(execIntel?.readinessHint).toContain('≥70% 无盾硬壳');
  });

  it('M18-16: guards mut_crossfire_tempo live relay/refresh/break/chizhu-cutoff & mut_gate_crescendo 42%/60% zones, swap cues & live tactics', () => {
    // 1) evaluateLiveCrossfireUltState: all 4 states + cross-v13 stale preview.crossfireRelay +10 refund correction + chizhu 0.25s boundary
    const baseSnap = new RunelineSim(181601, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['qingsuo', 'chizhu', 'jinge'],
      weeklyMutators: ['mut_crossfire_tempo'],
    }).getSnapshot();

    // Non-mutator -> 'none'
    const plainSnap = { ...baseSnap, weeklyMutators: [] as const };
    const plainRes = evaluateLiveCrossfireUltState(
      plainSnap,
      makePreview({ slotIndex: 0, heroId: 'jinge', grade: 'perfect', refundEnergy: 22 }),
    );
    expect(plainRes.state).toBe('none');
    expect(plainRes.liveRefundEnergy).toBe(22);

    // Active 4.5s window from qingsuo -> different hero jinge clean perfect triggers 'relay'
    const openWinSnap = {
      ...baseSnap,
      mutCrossfireWindowTimer: 2.8,
      mutCrossfireLastHeroId: 'qingsuo' as const,
      mutCrossfireAsBuffTimer: 0,
    };
    const relayRes = evaluateLiveCrossfireUltState(
      openWinSnap,
      makePreview({
        slotIndex: 2,
        heroId: 'jinge',
        grade: 'perfect',
        crossfireRelay: true,
        refundEnergy: 32,
      }),
    );
    expect(relayRes.state).toBe('relay');
    expect(relayRes.liveRefundEnergy).toBe(32);

    // Same hero qingsuo clean perfect -> 'refresh_same' (no +10 refund, strips stale +10 if cached)
    const sameRes = evaluateLiveCrossfireUltState(
      openWinSnap,
      makePreview({
        slotIndex: 0,
        heroId: 'qingsuo',
        grade: 'perfect',
        crossfireRelay: true,
        refundEnergy: 32,
      }),
    );
    expect(sameRes.state).toBe('refresh_same');
    expect(sameRes.liveRefundEnergy).toBe(22);

    // chizhu 0.25s telegraph cutoff: 0.25 + 1e-8 -> relay; exactly 0.25 -> open (chizhuWindowExpired: true) & strips stale +10!
    const chizhuJustIn = evaluateLiveCrossfireUltState(
      { ...openWinSnap, mutCrossfireWindowTimer: 0.25 + 1e-8 },
      makePreview({
        slotIndex: 1,
        heroId: 'chizhu',
        grade: 'perfect',
        crossfireRelay: true,
        refundEnergy: 32,
      }),
    );
    expect(chizhuJustIn.state).toBe('relay');
    expect(chizhuJustIn.liveRefundEnergy).toBe(32);

    const chizhuTooLate = evaluateLiveCrossfireUltState(
      { ...openWinSnap, mutCrossfireWindowTimer: 0.25 },
      makePreview({
        slotIndex: 1,
        heroId: 'chizhu',
        grade: 'perfect',
        crossfireRelay: true,
        refundEnergy: 32,
      }),
    );
    expect(chizhuTooLate.state).toBe('open');
    expect(chizhuTooLate.chizhuWindowExpired).toBe(true);
    expect(chizhuTooLate.liveRefundEnergy).toBe(22);

    // Window expired on live snapshot while cached preview still has crossfireRelay: true -> reverts to 'open' & strips +10!
    const staleExpired = evaluateLiveCrossfireUltState(
      { ...openWinSnap, mutCrossfireWindowTimer: 0, mutCrossfireLastHeroId: null },
      makePreview({
        slotIndex: 2,
        heroId: 'jinge',
        grade: 'perfect',
        crossfireRelay: true,
        refundEnergy: 32,
      }),
    );
    expect(staleExpired.state).toBe('open');
    expect(staleExpired.liveRefundEnergy).toBe(22);

    // Non-perfect 'good' or ultConflict -> 'break' with willClearOpenWindow reflecting live timer
    const breakOpen = evaluateLiveCrossfireUltState(
      openWinSnap,
      makePreview({ slotIndex: 2, heroId: 'jinge', grade: 'good', refundEnergy: 0 }),
    );
    expect(breakOpen.state).toBe('break');
    expect(breakOpen.willClearOpenWindow).toBe(true);

    const breakNoWin = evaluateLiveCrossfireUltState(
      { ...openWinSnap, mutCrossfireWindowTimer: 0, mutCrossfireLastHeroId: null },
      makePreview({ slotIndex: 2, heroId: 'jinge', grade: 'good', refundEnergy: 0 }),
    );
    expect(breakNoWin.state).toBe('break');
    expect(breakNoWin.willClearOpenWindow).toBe(false);

    // 2) pickSpotlightUltSlot prioritizes live crossfire relay over same-hero refresh and regular perfect (respecting chizhu 0.25s cutoff)
    const previewsForSpot: (UltPreview | null)[] = [
      makePreview({ slotIndex: 0, heroId: 'qingsuo', grade: 'perfect', hitCount: 9 }), // same hero
      makePreview({ slotIndex: 1, heroId: 'chizhu', grade: 'perfect', hitCount: 8 }), // different hero (0.25s cutoff)
      makePreview({ slotIndex: 2, heroId: 'jinge', grade: 'perfect', hitCount: 5 }), // different hero instant
    ];
    expect(
      pickSpotlightUltSlot(previewsForSpot, null, undefined, {
        windowTimer: 2.0,
        lastHeroId: 'qingsuo',
      }),
    ).toBe(1); // chizhu hits 8 > jinge 5 and windowTimer 2.0 > 0.25
    expect(
      pickSpotlightUltSlot(previewsForSpot, null, undefined, {
        windowTimer: 0.2,
        lastHeroId: 'qingsuo',
      }),
    ).toBe(2); // chizhu misses 0.25s cutoff -> jinge wins spotlight over qingsuo (hitCount 9)

    // 3) mut_gate_crescendo zone classification on Puzzle #32 (youjian_ravine) + prep hints/badges/inspector + live tactics
    const pz32Sim = new RunelineSim(133232, { puzzleId: 'pz_32_gate_crescendo_ambush' });
    const pz32Snap = pz32Sim.getSnapshot();
    // Front slots #0/#1 -> 'outer'; rear slots #5/#6/#7 -> 'inner'
    expect(classifySlotGateCrescendoZone(pz32Snap, 1, 'jinge')).toBe('outer');
    expect(classifySlotGateCrescendoZone(pz32Snap, 7, 'jinge')).toBe('inner');
    expect(classifySlotGateCrescendoZone(pz32Snap, 5, 'luodun')).toBe('inner');
    expect(classifySlotGateCrescendoZone(pz32Snap, 6, 'qingsuo')).toBe('inner');

    // Inspector chip warns non-burn outer hero #2 jinge, but reassures burn outer hero #1 luodun
    const jingeChip = describeGateCrescendoSlotChip(pz32Snap, 1)!;
    expect(jingeChip.tone).toBe('warn');
    expect(jingeChip.text).toContain('仅覆前段 <42%');
    const luodunChip = describeGateCrescendoSlotChip(pz32Snap, 0)!;
    expect(luodunChip.tone).toBe('info');
    expect(luodunChip.text).toContain('灼烧持续伤免减伤');

    // Prep swap hint & swap badge surface >=60% ambush gain and <42% outer penalty
    expect(formatPrepSwapHint(pz32Snap, 1, null, 7)!).toContain('✦覆≥60%伏斩区(+20%·1.5×盾)');
    expect(
      describeSwapFitBadge('jinge', 'highland', 'abyss_seal', false, undefined, undefined, [
        'mut_gate_crescendo',
      ], false, false, false, null, false, 'inner').label,
    ).toContain('·伏斩');
    expect(
      describeSwapFitBadge('jinge', 'choke', 'abyss_seal', false, undefined, undefined, [
        'mut_gate_crescendo',
      ], false, false, false, null, false, 'outer_warn').label,
    ).toContain('·⚠前段');

    // Prep wave intel warns about non-burn heroes trapped in outer <42% even on boss wave (#32)
    expect(buildPrepWaveIntel(pz32Snap)?.readinessHint).toContain('前段<42%');

    // evaluateLiveUltTactics accurately counts gateInnerHits, gateInnerShieldedHits, gateOuterHits & gateMidHits
    const mkEnemy = (id: number, x: number, y: number, dangerRatio: number, shield: number): EnemyState => ({
      id,
      type: 'ward_turtle',
      x,
      y,
      angle: 0,
      progress: dangerRatio * 2000,
      dangerRatio,
      hp: 400,
      maxHp: 400,
      shield,
      maxShield: shield,
      speed: 40,
      armor: 20,
      effectiveArmor: 20,
      leakDamage: 1,
      radius: 14,
      isFlying: false,
      isStealth: false,
      revealedTimer: 0,
      isElite: false,
      isBoss: false,
      hasteTimer: 0,
      bossTelegraphTimer: 0,
      bossSkillName: '',
      slowRatio: 0,
      slowTimer: 0,
      freezeTimer: 0,
      burnDps: 0,
      burnTimer: 0,
      armorBreakTimer: 0,
      vulnRatio: 0,
      vulnTimer: 0,
    });
    const gateTacticsSnap = {
      ...pz32Snap,
      enemies: [
        mkEnemy(1, 500, 300, 0.65, 120), // inner + shielded
        mkEnemy(2, 510, 305, 0.72, 0), // inner unshielded
        mkEnemy(3, 520, 300, 0.25, 0), // outer
        mkEnemy(4, 515, 310, 0.5, 0), // mid
      ],
    };
    const gateTactics = evaluateLiveUltTactics(
      gateTacticsSnap,
      makePreview({ slotIndex: 7, heroId: 'jinge', x: 505, y: 302, radius: 100, grade: 'perfect' }),
    );
    expect(gateTactics.hasGateCrescendoMut).toBe(true);
    expect(gateTactics.gateInnerHits).toBe(2);
    expect(gateTactics.gateInnerShieldedHits).toBe(1);
    expect(gateTactics.gateOuterHits).toBe(1);
    expect(gateTactics.gateMidHits).toBe(1);
    expect(BURN_HERO_IDS.has('yanzhui')).toBe(true);
    expect(BURN_ULT_HERO_IDS.has('yanzhui')).toBe(true); // yanzhui non-early/non-conflict ult both detonates burn (isDirectHitOverride=false) and applies 3.5s burn DoT
    expect(BURN_ULT_HERO_IDS.has('chizhu')).toBe(true);

    // Mid-dominant slots (e.g. youjian_ravine #4 luodun: outer=5, mid=6, inner=0; qingya_trail #2 linyan) must classify as 'mid', NOT 'outer'
    const qingyaGateSnap = new RunelineSim(181620, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['linyan', 'jinge'],
      weeklyMutators: ['mut_gate_crescendo'],
    }).getSnapshot();
    expect(classifySlotGateCrescendoZone(qingyaGateSnap, 1, 'linyan')).toBe('mid');
    expect(classifySlotGateCrescendoZone(qingyaGateSnap, 1, 'jinge')).toBe('mid');
    expect(classifySlotGateCrescendoZone(pz32Snap, 3, 'luodun')).toBe('mid');
  });
});
