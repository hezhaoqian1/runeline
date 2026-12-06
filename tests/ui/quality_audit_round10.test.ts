import { describe, expect, it } from 'vitest';
import {
  ENEMY_DEFS,
  RUNE_DEFS,
  RunelineSim,
  type EnemyState,
  type RewardChoice,
  type RuneId,
  type SimSnapshot,
  type UltPreview,
} from '../../src/sim';
import { MetaProgressStore } from '../../src/meta/storage';
import { formatBalanceVersionNotice } from '../../src/meta/balanceVersion';
import { renderMetaModalBody } from '../../src/ui/metaModal';
import { pickRecommendedReward } from '../../src/ui/rewardPreview';
import {
  classifyUltVisualUrgency,
  evaluateLiveUltTactics,
  formatUltReticleDisplay,
  summarizeComboAndResonanceWindow,
  type LiveCrossfireVerdict,
  type LiveUltTactics,
} from '../../src/ui/tacticalFeedback';

function makeEnemy(overrides: Partial<EnemyState> = {}): EnemyState {
  return {
    id: 701,
    type: 'ink_runner',
    x: 420,
    y: 260,
    angle: 0,
    progress: 180,
    dangerRatio: 0.3,
    hp: 300,
    maxHp: 300,
    shield: 0,
    maxShield: 0,
    speed: 65,
    armor: 5,
    effectiveArmor: 5,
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

function makePreview(overrides: Partial<UltPreview> & { slotIndex: number }): UltPreview {
  return {
    heroId: 'chizhu',
    x: 420,
    y: 260,
    radius: 130,
    hitCount: 3,
    effectiveHitCount: 3,
    comboCount: 0,
    maxDangerRatio: 0.35,
    grade: 'good',
    damageMult: 1.0,
    refundEnergy: 0,
    label: '常规施放',
    ...overrides,
  };
}

describe('R10 Quality Audit Regressions (5 P1s + P2 parity)', () => {
  it('[R10 P1-1] Ascension energy saturation favors payoff runes (rare & common rune_vanguard_oath) over rune_echo_reservoir', () => {
    const sim = new RunelineSim(10001, {
      mapId: 'qingya_trail',
      difficulty: 'ink_tribulation',
      starterHeroes: ['chizhu', 'yexing', 'qingsuo', 'xingren'],
    });
    const base = sim.getSnapshot();
    const saturatedSnap: SimSnapshot = {
      ...base,
      synergies: base.synergies.map((s) =>
        s.tag === '星' ? { ...s, count: 4, activeTier: 4, nextTier: 6 } : s,
      ),
    };

    const makeRuneChoice = (index: number, runeId: RuneId): RewardChoice => {
      const def = RUNE_DEFS[runeId];
      return {
        index,
        kind: 'rune',
        runeId,
        title: def.name,
        badge: def.rarity,
        color: def.color,
        headline: def.desc,
        subline: def.desc,
        willStarUp: null,
        synergyDeltas: [],
      };
    };

    // Rare saturation payoff (rune_ult_power) MUST beat epic counted-energy rune_echo_reservoir
    const offer1: RewardChoice[] = [
      makeRuneChoice(0, 'rune_echo_reservoir'),
      makeRuneChoice(1, 'rune_ult_power'),
      makeRuneChoice(2, 'rune_spring_surge'),
    ];
    const rec1 = pickRecommendedReward(offer1, saturatedSnap);
    expect(rec1).not.toBeNull();
    expect(rec1!.index).toBe(1);
    expect(rec1!.reason).toBe('补单发伤');

    // Common saturation payoff (rune_vanguard_oath) MUST clear the recommendation threshold over saturated energy runes (including full HP & vs rune_echo_reservoir)
    const offer2: RewardChoice[] = [
      makeRuneChoice(0, 'rune_vanguard_oath'),
      makeRuneChoice(1, 'rune_spring_surge'),
      makeRuneChoice(2, 'rune_wave_charge'),
    ];
    const rec2 = pickRecommendedReward(offer2, saturatedSnap);
    expect(rec2).not.toBeNull();
    expect(rec2!.index).toBe(0);
    expect(rec2!.reason).toBe('补单发伤');

    const offer3: RewardChoice[] = [
      makeRuneChoice(0, 'rune_echo_reservoir'),
      makeRuneChoice(1, 'rune_vanguard_oath'),
      makeRuneChoice(2, 'rune_spring_surge'),
    ];
    const rec3 = pickRecommendedReward(offer3, saturatedSnap);
    expect(rec3).not.toBeNull();
    expect(rec3!.index).toBe(1);
    expect(rec3!.reason).toBe('补单发伤');

    // All-energy saturated offer must NOT falsely recommend rune_echo_reservoir as 玄品优选
    const offer4: RewardChoice[] = [
      makeRuneChoice(0, 'rune_echo_reservoir'),
      makeRuneChoice(1, 'rune_spring_surge'),
      makeRuneChoice(2, 'rune_wave_charge'),
    ];
    expect(pickRecommendedReward(offer4, saturatedSnap)).toBeNull();
  });

  it('[R10 P1-2] evaluateLiveUltTactics honors 0.5 summon weight and chizhu 0.25s detonation fuse for isComboPayoff', () => {
    const sim = new RunelineSim(10002, {
      mapId: 'qingya_trail',
      difficulty: 'ink_tribulation',
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    const base = sim.getSnapshot();

    // (a) 2 primed summons (isSummon: true -> effectiveComboCount = 1.0 < 2) must NOT trigger isComboPayoff
    const summonSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      enemies: [
        makeEnemy({ id: 1, ultSetupTimer: 2.5, isSummon: true }),
        makeEnemy({ id: 2, ultSetupTimer: 2.5, isSummon: true }),
        makeEnemy({ id: 3, ultSetupTimer: 0, dangerRatio: 0.85 }),
      ],
    };
    const summonPreview = makePreview({
      slotIndex: 0,
      heroId: 'jinge',
      grade: 'perfect',
      hitCount: 3,
      effectiveHitCount: 2.0,
      comboCount: 2,
      effectiveComboCount: 1.0,
    });
    const summonTactics = evaluateLiveUltTactics(summonSnap, summonPreview);
    expect(summonTactics.isComboPayoff).toBe(false);

    // (b) chizhu 0.25s delay: primed Boss with ultSetupTimer = 0.20s (<= 0.25s) + 1 mob with ultSetupTimer = 1.0s
    // does NOT qualify as hasBossCombo or effectiveComboCount >= 2!
    const chizhuSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      enemies: [
        makeEnemy({
          id: 10,
          type: 'boss_w5_rocklord',
          isBoss: true,
          bossSkillName: ENEMY_DEFS.boss_w5_rocklord.bossSkillName ?? '石甲震山',
          ultSetupTimer: 0.2,
        }),
        makeEnemy({ id: 11, ultSetupTimer: 1.0 }),
      ],
    };
    const chizhuPreview = makePreview({
      slotIndex: 1,
      heroId: 'chizhu',
      grade: 'good',
      hitCount: 2,
      effectiveHitCount: 2,
      comboCount: 1,
      effectiveComboCount: 1,
    });
    const chizhuTactics = evaluateLiveUltTactics(chizhuSnap, chizhuPreview);
    expect(chizhuTactics.isComboPayoff).toBe(false);
  });

  it('[R10 P1-3] summarizeComboAndResonanceWindow gates control_not_exempt, reads exact ultResonanceComboUsed, and weights summons 0.5 in setup window & primer', () => {
    const sim = new RunelineSim(10003, {
      mapId: 'star_summit',
      difficulty: 'abyss_seal',
      starterHeroes: ['bingzhang', 'yanzhui', 'jinge'],
    });
    const base = sim.getSnapshot();
    const s0 = base.heroes[0]!.slotIndex; // bingzhang (frost control)
    const s1 = base.heroes[1]!.slotIndex; // yanzhui (non-control)
    const s2 = base.heroes[2]!.slotIndex; // jinge (setup)

    // (a) Frost control hitting only 1 non-Boss primed mob (comboCount = 1, effectiveComboCount = 1 < 2)
    // is NOT combo-eligible for ANY hero -> MUST be 'needs_setup_or_wait', NOT 'control_not_exempt'
    const oneMobSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      ultResonanceTimer: 2.0,
      ultResonanceComboUsed: false,
      enemies: [makeEnemy({ id: 21, ultSetupTimer: 2.5 })],
    };
    const oneMobPreviews: (UltPreview | null)[] = Array(8).fill(null);
    oneMobPreviews[s0] = makePreview({
      slotIndex: s0,
      heroId: 'bingzhang',
      hitCount: 1,
      effectiveHitCount: 1,
      comboCount: 1,
      effectiveComboCount: 1,
      ultConflict: true,
    });
    const oneMobSummary = summarizeComboAndResonanceWindow(oneMobSnap, oneMobPreviews);
    expect(oneMobSummary.conflictCauseBySlot[s0]).toBe('needs_setup_or_wait');
    expect(oneMobSummary.resonanceSubtitle).toBe('仅连招 / 首领断技免冲突');

    // (b) Mixed-summon wave with ultResonanceComboUsed === true:
    // DPS covering 2 real primed mobs + 1 summon has effectiveHitCount < hitCount, yet MUST report 'quota_spent'
    const spentSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      ultResonanceTimer: 2.0,
      ultResonanceComboUsed: true,
      enemies: [
        makeEnemy({ id: 31, ultSetupTimer: 2.5, isSummon: false }),
        makeEnemy({ id: 32, ultSetupTimer: 2.5, isSummon: false }),
        makeEnemy({ id: 33, ultSetupTimer: 0, isSummon: true }),
      ],
    };
    const spentPreviews: (UltPreview | null)[] = Array(8).fill(null);
    spentPreviews[s1] = makePreview({
      slotIndex: s1,
      heroId: 'yanzhui',
      hitCount: 3,
      effectiveHitCount: 2.5,
      comboCount: 2,
      effectiveComboCount: 2,
      ultConflict: true,
    });
    const spentSummary = summarizeComboAndResonanceWindow(spentSnap, spentPreviews);
    expect(spentSummary.conflictCauseBySlot[s1]).toBe('quota_spent');
    expect(spentSummary.resonanceSubtitle).toContain('本轮连招免冲已用');

    // (c) 2 primed summons (effective weight 1.0 < 2) must report primedEffectiveCount === 1.0,
    // and setup hero hitting only 2 summons (effectiveHitCount = 1.0 < 2) must NOT be recommended as ①起手 primer
    const twoSummonsSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      ultResonanceTimer: 0,
      enemies: [
        makeEnemy({ id: 41, ultSetupTimer: 2.0, isSummon: true }),
        makeEnemy({ id: 42, ultSetupTimer: 2.0, isSummon: true }),
      ],
    };
    const twoSummonsSummary = summarizeComboAndResonanceWindow(twoSummonsSnap, Array(8).fill(null));
    expect(twoSummonsSummary.primedEffectiveCount).toBeCloseTo(1.0, 5);

    const noSetupSummonsSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      ultResonanceTimer: 0,
      enemies: [
        makeEnemy({ id: 43, ultSetupTimer: 0, isSummon: true }),
        makeEnemy({ id: 44, ultSetupTimer: 0, isSummon: true }),
      ],
    };
    const summonPrimerPreviews: (UltPreview | null)[] = Array(8).fill(null);
    summonPrimerPreviews[s2] = makePreview({
      slotIndex: s2,
      heroId: 'jinge',
      grade: 'good',
      hitCount: 2,
      effectiveHitCount: 1.0,
      comboCount: 0,
    });
    summonPrimerPreviews[s1] = makePreview({
      slotIndex: s1,
      heroId: 'yanzhui',
      grade: 'good',
      hitCount: 2,
      effectiveHitCount: 1.0,
      comboCount: 0,
    });
    expect(summarizeComboAndResonanceWindow(noSetupSummonsSnap, summonPrimerPreviews).recommendedPrimerSlot).toBeNull();
  });

  it('[R10 P2] surfaces mut_crossfire_tempo -15% penalty on non-perfect setup ults and positive legacy-compat verify badge for bit-exact v13 replays', () => {
    // 1) mut_crossfire_tempo non-perfect setup ult surfaces (-15%) on urgency & reticle
    const cfTax: LiveCrossfireVerdict = {
      state: 'break',
      willClearOpenWindow: false,
      chizhuWindowExpired: false,
      lastHeroId: null,
      liveRefundEnergy: 0,
    };
    const setupTaxTactics: LiveUltTactics = {
      willInterruptBoss: false,
      willBreakCharge: false,
      willHitBanner: false,
      isComboPayoff: false,
      isSetupPrime: true,
      isChigangDoubleShield: false,
      shieldedHits: 0,
      refundEnergy: 0,
      hasExecWindowMut: false,
      execHits: 0,
      shellHits: 0,
      hasGateCrescendoMut: false,
      gateInnerHits: 0,
      gateInnerShieldedHits: 0,
      gateOuterHits: 0,
      gateMidHits: 0,
      hasCrossfireMut: true,
      crossfire: cfTax,
      willTriggerAftershock: false,
    };
    const urg = classifyUltVisualUrgency(
      makePreview({ slotIndex: 0, heroId: 'jinge', grade: 'good', damageMult: 0.85 }),
      setupTaxTactics,
      0xd99b26,
      { isRecommendedPrimer: true, liveCrossfire: cfTax },
    );
    expect(urg.summaryMark).toContain('-15%');
    const disp = formatUltReticleDisplay({
      hotkeyLabel: '1',
      heroName: '金戈',
      palCss: '#a46c12',
      preview: { grade: 'good', hitCount: 3, maxDangerRatio: 0.3, ultConflict: false, damageMult: 0.85 },
      tactics: setupTaxTactics,
      crossfire: cfTax,
      rawOcAmpPct: 0,
      lostOc: 0,
      mirrorShare: null,
      isRecommendedPrimer: true,
    });
    expect(disp.labelText).toContain('-15%');

    // 2) Bit-exact legacy v13 replay verification renders positive `.verify-box.ok` compatibility badge
    const memMap = new Map<string, string>();
    const meta = new MetaProgressStore({
      getItem: (k: string) => memMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memMap.set(k, v);
      },
    });
    const html = renderMetaModalBody({
      open: true,
      activeTab: 'replay',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-12-07',
      dailySeed: 12345,
      metaData: meta.getData(),
      unlockedHeroCount: 16,
      unlockedRuneCount: 40,
      activeHeroPoolCount: 16,
      activeRunePoolCount: 40,
      replayActionNotice: '',
      verifiedRunStatuses: {},
      replayVerifyResult: {
        ok: true,
        hashMatched: true,
        stateHash: '7789f493',
        phase: 'victory',
        wave: 30,
        totalWaves: 30,
        baseHp: 17,
        victory: true,
        endlessMode: false,
        balanceVersion: 13,
        balanceMismatch: true,
        balanceNotice: formatBalanceVersionNotice(13) ?? undefined,
      },
    });
    expect(html).toContain('verify-box ok');
    expect(html).toContain('兼容验真一致');
    expect(html).toContain('v13');
    expect(html).not.toContain('verify-box warn');
  });

  it('[R10 Observability] live RunelineSim populates read-only ultResonanceComboUsed, EnemyState.isSummon, and UltPreview.effectiveComboCount', () => {
    const sim = new RunelineSim(10005, {
      mapId: 'qingya_trail',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 9, // 招魂鬼幡 (scroll_summoner spawns isSummon: true minions)
      starterHeroes: ['jinge', 'yanzhui', 'chizhu'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      bonusTagCounts: { 星: 4 },
    });
    expect(sim.getSnapshot().ultResonanceComboUsed).toBe(false);
    expect(sim.getRenderSnapshot().ultResonanceComboUsed).toBe(false);

    sim.issueCommand({ type: 'start_wave' });

    let sawNonSummon = false;
    let sawSummon = false;
    let sawPreview = false;
    for (let step = 0; step < 60 && !(sawNonSummon && sawSummon && sawPreview); step++) {
      sim.step(20);
      const snap = sim.getSnapshot();
      const renderSnap = sim.getRenderSnapshot();
      if (snap.enemies.some((e) => e.isSummon === false) && renderSnap.enemies.some((e) => e.isSummon === false)) {
        sawNonSummon = true;
      }
      if (snap.enemies.some((e) => e.isSummon === true) && renderSnap.enemies.some((e) => e.isSummon === true)) {
        sawSummon = true;
      }
      if (!sawPreview) {
        const readyHero = snap.heroes.find((h) => h.energy >= h.maxEnergy);
        if (readyHero) {
          const prev = sim.previewUlt(readyHero.slotIndex);
          if (prev && prev.hitCount > 0) {
            expect(typeof prev.effectiveComboCount).toBe('number');
            expect(prev.effectiveComboCount).toBeLessThanOrEqual(prev.comboCount);
            sawPreview = true;
          }
        }
      }
    }
    expect(sawNonSummon).toBe(true);
    expect(sawSummon).toBe(true);
    expect(sawPreview).toBe(true);
  });
});
