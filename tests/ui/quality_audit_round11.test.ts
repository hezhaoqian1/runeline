import { describe, expect, it } from 'vitest';
import {
  ENDLESS_PACT_DEFS,
  ENEMY_DEFS,
  RunelineSim,
  type EndlessPactId,
  type EnemyState,
  type RewardChoice,
  type SimSnapshot,
  type UltPreview,
} from '../../src/sim';
import {
  computeRewardImpact,
  formatRewardCardDisplay,
  pickRecommendedReward,
} from '../../src/ui/rewardPreview';
import {
  buildPrepWaveIntel,
  buildReticleMetaKey,
  evaluateBossInterruptReserve,
  evaluateLiveUltTactics,
  pickSpotlightUltSlot,
  shouldUploadReticleText,
  summarizeComboAndResonanceWindow,
  ultPreviewWillPrimeSetup,
} from '../../src/ui/tacticalFeedback';

function makeEnemy(overrides: Partial<EnemyState> = {}): EnemyState {
  return {
    id: 901,
    type: 'ink_runner',
    x: 420,
    y: 260,
    angle: 0,
    progress: 180,
    dangerRatio: 0.35,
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
    isSummon: false,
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
    heroId: 'linyan',
    x: 420,
    y: 260,
    radius: 130,
    hitCount: 3,
    effectiveHitCount: 3,
    comboCount: 0,
    effectiveComboCount: 0,
    maxDangerRatio: 0.35,
    grade: 'good',
    damageMult: 1.0,
    refundEnergy: 0,
    label: '常规施放',
    ...overrides,
  };
}

describe('R11 Quality Audit Regressions + M18-19 Polish', () => {
  it('[R11 #1 / M18-19C] ultPreviewWillPrimeSetup & pickSpotlightUltSlot honor 0.5x summon weight and 1-target primed Bosses', () => {
    const sim = new RunelineSim(11001, {
      mapId: 'qingya_trail',
      difficulty: 'ink_tribulation',
      starterHeroes: ['linyan', 'yanzhui', 'xingren'],
    });
    const base = sim.getSnapshot();

    // (a) Setup hero hitting 3 summons (hitCount=3, effectiveHitCount=1.5 < 2) must NOT report ◇先手起手
    const threeSummonsPrev = makePreview({
      slotIndex: 0,
      heroId: 'linyan',
      grade: 'good',
      hitCount: 3,
      effectiveHitCount: 1.5,
      comboCount: 0,
      effectiveComboCount: 0,
    });
    expect(ultPreviewWillPrimeSetup(threeSummonsPrev)).toBe(false);
    const summonSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      enemies: [
        makeEnemy({ id: 1, isSummon: true }),
        makeEnemy({ id: 2, isSummon: true }),
        makeEnemy({ id: 3, isSummon: true }),
      ],
    };
    expect(evaluateLiveUltTactics(summonSnap, threeSummonsPrev).isSetupPrime).toBe(false);

    // (b) Setup hero hitting 2 already-primed summons (effectiveComboCount=1.0 < 2) + 2 unprimed real enemies
    // (effectiveHitCount=3.0 >= 2) MUST STILL report isSetupPrime = true!
    const mixedPrev = makePreview({
      slotIndex: 0,
      heroId: 'linyan',
      grade: 'good',
      hitCount: 4,
      effectiveHitCount: 3.0,
      comboCount: 2,
      effectiveComboCount: 1.0,
    });
    expect(ultPreviewWillPrimeSetup(mixedPrev)).toBe(true);

    // (c) pickSpotlightUltSlot: 2 primed summons (effectiveComboCount=1.0) MUST NOT hijack bestComboPerfectSlot
    // ahead of a genuine mut_crossfire_tempo relay perfect!
    const previews1: (UltPreview | null)[] = Array(8).fill(null);
    previews1[0] = makePreview({
      slotIndex: 0,
      heroId: 'xingren',
      grade: 'perfect',
      hitCount: 5,
      effectiveHitCount: 4.0,
      comboCount: 2,
      effectiveComboCount: 1.0,
    });
    previews1[1] = makePreview({
      slotIndex: 1,
      heroId: 'yanzhui',
      grade: 'perfect',
      hitCount: 4,
      effectiveHitCount: 4.0,
      comboCount: 0,
      effectiveComboCount: 0,
    });
    expect(
      pickSpotlightUltSlot(previews1, null, undefined, { windowTimer: 3.0, lastHeroId: 'xingren' }),
    ).toBe(1);

    // (d) pickSpotlightUltSlot: 1-target primed Boss (comboPayoffSlots[0] = true, comboCount = 1)
    // MUST win combo spotlight over non-combo crossfire relay!
    const previews2: (UltPreview | null)[] = Array(8).fill(null);
    previews2[0] = makePreview({
      slotIndex: 0,
      heroId: 'yanzhui',
      grade: 'perfect',
      hitCount: 1,
      effectiveHitCount: 1,
      comboCount: 1,
      effectiveComboCount: 1,
    });
    previews2[1] = makePreview({
      slotIndex: 1,
      heroId: 'xingren',
      grade: 'perfect',
      hitCount: 3,
      effectiveHitCount: 3,
      comboCount: 0,
      effectiveComboCount: 0,
    });
    const comboPayoffSlots = [true, false, false, false, false, false, false, false];
    expect(
      pickSpotlightUltSlot(
        previews2,
        null,
        undefined,
        { windowTimer: 3.0, lastHeroId: 'yanzhui' },
        { comboPayoffSlots },
      ),
    ).toBe(0);
  });

  it('[R11 #2 / M18-19C] evaluateBossInterruptReserve honors chizhu 0.25s fuse & 0-breaker telegraphing; W5 Boss readiness hint surfaces bossSkillVeilSec without flagging stealth trait', () => {
    const sim = new RunelineSim(11002, {
      mapId: 'qingya_trail',
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      starterHeroes: ['chizhu', 'jinge'],
    });
    const base = sim.getSnapshot();
    const boss = makeEnemy({
      id: 950,
      type: 'boss_w5_rocklord',
      isBoss: true,
      hp: 4000,
      maxHp: 5000,
      bossTelegraphTimer: 0.2, // <= chizhu 0.25s fuse!
      bossSkillName: ENEMY_DEFS.boss_w5_rocklord.bossSkillName ?? '石甲震山',
    });

    // (a) Only chizhu is ready while boss telegraph has <= 0.25s remaining -> cannot interrupt in time!
    const chizhuLateSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      enemies: [boss],
      heroes: base.heroes.map((h) =>
        h.id === 'chizhu' ? { ...h, energy: 100, maxEnergy: 100 } : { ...h, energy: 40, maxEnergy: 100 },
      ),
    };
    const chizhuLateRes = evaluateBossInterruptReserve(chizhuLateSnap, boss.id);
    expect(chizhuLateRes.readyCount).toBe(0);
    expect(chizhuLateRes.status).toBe('empty');
    expect(chizhuLateRes.chipLabel).toContain('赤烛赶不及');

    // (b) 0 heroes ready during active red telegraph (0.8s left) -> status 'empty', NOT '⚡红警断技 0/1'
    const zeroBreakerSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      enemies: [{ ...boss, bossTelegraphTimer: 0.8 }],
      heroes: base.heroes.map((h) => ({ ...h, energy: 50, maxEnergy: 100 })),
    };
    const zeroBreakerRes = evaluateBossInterruptReserve(zeroBreakerSnap, boss.id);
    expect(zeroBreakerRes.readyCount).toBe(0);
    expect(zeroBreakerRes.status).toBe('empty');
    expect(zeroBreakerRes.chipLabel).toContain('红警缺断');

    // (c) M18-19C: W5 abyss_seal Boss readiness hint preserves interrupt hint & non-stealth trait,
    // while surfacing bossSkillVeilSec (2.5s) warning!
    const w5PrepSnap: SimSnapshot = {
      ...base,
      phase: 'prep',
      wave: 5,
      heroes: base.heroes.map((h) => ({ ...h, terrain: 'highland' as const })),
    };
    const w5Intel = buildPrepWaveIntel(w5PrepSnap);
    expect(w5Intel).not.toBeNull();
    expect(w5Intel!.traits.some((t) => t.key === 'stealth')).toBe(false);
    expect(w5Intel!.readinessHint).toContain('石甲震山');
    expect(w5Intel!.readinessHint).toContain('续隐');
  });

  it('[R11 #5 + Dim#1 P2] flags maxed pact_dual_echo (stack 4+) as warn/unrecommended trap, caps mut_aftershock_pulse at 100%, and fixes 1x1★+2x2★ copy note & mirror terrain resonance scoring', () => {
    const sim = new RunelineSim(11005, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      starterHeroes: ['chizhu', 'jinge', 'linyan', 'yexing'],
    });
    const base = sim.getSnapshot();

    const makePactChoice = (index: number, pactId: EndlessPactId): RewardChoice => {
      const def = ENDLESS_PACT_DEFS[pactId];
      return {
        index,
        kind: 'pact',
        pactId,
        title: def.name,
        badge: '无尽奇策',
        color: def.color,
        headline: def.headline,
        subline: def.subline,
        willStarUp: null,
        synergyDeltas: [],
      };
    };

    // (a) Stack 3 already owned -> stack 4 yields +0% aftershock & +0 refund while cutting maxGateShield -1!
    const maxedSnap: SimSnapshot = {
      ...base,
      wave: 45,
      endlessMode: true,
      endlessAffixes: ['shield_tide'],
      endlessPacts: ['pact_dual_echo', 'pact_dual_echo', 'pact_dual_echo'],
    };
    const dualEchoChoice = makePactChoice(0, 'pact_dual_echo');
    const impact = computeRewardImpact(dualEchoChoice, maxedSnap);
    expect(impact.tone).toBe('warn');
    expect(impact.text).toContain('满上限');
    expect(impact.text).not.toContain('1→1');
    // At shield cap floor 1 (e.g. 7 stacks), copy cleanly notes floor instead of '1→1'
    const floorCapSnap: SimSnapshot = {
      ...maxedSnap,
      endlessPacts: [
        'pact_dual_echo',
        'pact_dual_echo',
        'pact_dual_echo',
        'pact_dual_echo',
        'pact_dual_echo',
        'pact_dual_echo',
        'pact_dual_echo',
      ],
    };
    const floorImpact = computeRewardImpact(dualEchoChoice, floorCapSnap);
    expect(floorImpact.tone).toBe('warn');
    expect(floorImpact.text).toContain('盾上限已触底(1)且无新增收益');
    expect(floorImpact.text).not.toContain('1→1');
    expect(formatRewardCardDisplay(dualEchoChoice, maxedSnap).fitTag).toEqual({
      label: '⚠ 收益满限',
      tone: 'warn',
    });

    // Must NOT recommend capped pact_dual_echo (previously scored 86!) over scaling pact_overdrive_ult
    const pactOffer: RewardChoice[] = [
      dualEchoChoice,
      makePactChoice(1, 'pact_overdrive_ult'),
      makePactChoice(2, 'pact_spirit_reforge'),
    ];
    const rec = pickRecommendedReward(pactOffer, maxedSnap);
    expect(rec).not.toBeNull();
    expect(rec!.index).toBe(1);

    // (b) mut_aftershock_pulse (+30%) + 2 existing pact_dual_echo stacks (56%) -> combined 86%->100% (not uncapped 110%)
    const mutAftershockSnap: SimSnapshot = {
      ...base,
      wave: 40,
      endlessMode: true,
      weeklyMutators: ['mut_aftershock_pulse'],
      endlessPacts: ['pact_dual_echo', 'pact_dual_echo'],
    };
    const mutImpact = computeRewardImpact(dualEchoChoice, mutAftershockSnap);
    expect(mutImpact.text).toContain('86%→100%');

    // (c) Dim#1 P2-1: full board with 1x1★ + 2x2★ copies displays '差1连合3★' instead of '差1合2★'
    const fullBoardSnap: SimSnapshot = {
      ...base,
      slots: Array.from({ length: 8 }, (_, idx) => ({
        ...base.heroes[0]!,
        id: idx === 0 ? 'jinge' : idx === 1 || idx === 2 ? 'jinge' : 'linyan',
        star: idx === 1 || idx === 2 ? (2 as const) : (1 as const),
        slotIndex: idx,
      })),
      heroes: Array.from({ length: 8 }, (_, idx) => ({
        ...base.heroes[0]!,
        id: idx === 0 || idx === 1 || idx === 2 ? 'jinge' : 'linyan',
        star: idx === 1 || idx === 2 ? (2 as const) : (1 as const),
        slotIndex: idx,
      })),
      bench: [],
    };
    const heroChoice: RewardChoice = {
      index: 0,
      kind: 'hero',
      heroId: 'jinge',
      title: '金戈',
      badge: '英雄',
      color: 'gold',
      headline: '金戈',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(heroChoice, fullBoardSnap).text).toContain('差1连合3★');
  });

  it('[R11 #4 Part A] summarizeComboAndResonanceWindow avoids O(8xN) enemy re-scans on 400-enemy primed Boss waves', () => {
    const sim = new RunelineSim(11004, {
      mapId: 'qingya_trail',
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      starterHeroes: ['bingzhang', 'yanzhui', 'chizhu', 'jinge', 'linyan', 'xingren', 'moxiao', 'qingsuo'],
    });
    const base = sim.getSnapshot();
    const rawEnemies: EnemyState[] = [
      makeEnemy({
        id: 1,
        type: 'boss_w5_rocklord',
        isBoss: true,
        ultSetupTimer: 2.5,
        x: 420,
        y: 260,
      }),
    ];
    for (let i = 2; i <= 400; i++) {
      rawEnemies.push(makeEnemy({ id: i, x: 100 + (i % 50) * 10, y: 120 }));
    }
    let enemyReads = 0;
    const countedEnemies = new Proxy(rawEnemies, {
      get(target, prop, receiver) {
        if (typeof prop === 'string' && /^\d+$/.test(prop)) {
          enemyReads += 1;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const snap: SimSnapshot = {
      ...base,
      phase: 'wave',
      ultResonanceTimer: 2.5,
      ultResonanceComboUsed: true,
      enemies: countedEnemies,
    };
    const previews: (UltPreview | null)[] = Array.from({ length: 8 }, (_, idx) =>
      makePreview({
        slotIndex: idx,
        heroId: base.heroes[idx]?.id ?? 'yanzhui',
        hitCount: 2,
        effectiveHitCount: 2,
        comboCount: 1,
        effectiveComboCount: 1,
        ultConflict: true,
      }),
    );

    const summary = summarizeComboAndResonanceWindow(snap, previews);
    expect(summary.hasPrimedBoss).toBe(true);
    expect(summary.conflictCauseBySlot[0]).toBe('control_not_exempt');
    // Must stay O(N + 8*B) (~400 array reads), NEVER O(N + 8*N) (3,600 reads)!
    expect(enemyReads).toBeLessThanOrEqual(450);
  });

  it('[R11 #3] buildReticleMetaKey & shouldUploadReticleText cap dense-wave (>60 enemies) reticle uploads to <=4Hz even under 20Hz ticking lostOc / multLabel / refund', () => {
    let lastText = '';
    let lastColor = '';
    let lastMetaKey = '';
    let lastUploadTime = -1;
    let uploads = 0;

    // Simulate 20 ticks over 1.0s (50ms steps) with lostOc climbing 1..20 & multLabel climbing 1.5x..2.9x on 120-enemy wave
    for (let step = 0; step < 20; step++) {
      const pulseTime = step * 0.05;
      const lostOc = step + 1;
      const mult = 1.5 + step * 0.05;
      const multLabel = `${mult.toFixed(1)}×`;
      const labelText = `[1] 赤烛 · 灵脉冲突 ×12 · 失蓄-${lostOc}`;
      const labelColor = '#9e2d1b';
      const metaKey = buildReticleMetaKey({
        previewSlot: 0,
        hotkeyLabel: '1',
        grade: 'good',
        damageMult: mult,
        multLabel,
        isInterrupt: false,
        isComboPerfect: false,
        crossfireState: 'none',
        crossfireWillClearOpenWindow: false,
        isConflict: true,
        isBossReserveHold: false,
        isRecommendedPrimer: false,
        isChargeShatter: false,
        isSetupPrime: false,
        isExecPayoff: false,
        isShellWarn: false,
        isGateInnerPayoff: false,
        isGateInnerShatter: false,
        isGateOuterWarn: false,
        isClutchSave: false,
        hasAftershockLabel: false,
        shownRefund: 10 + (step % 5),
        hasOcAmpLabel: false,
        lostOc,
        mirrorUltShare: 0,
      });
      if (
        shouldUploadReticleText(
          labelText,
          labelColor,
          metaKey,
          lastText,
          lastColor,
          lastMetaKey,
          pulseTime,
          lastUploadTime,
          120,
        )
      ) {
        uploads += 1;
        lastText = labelText;
        lastColor = labelColor;
        lastMetaKey = metaKey;
        lastUploadTime = pulseTime;
      }
    }

    // Initial draw (t=0) + <=4 periodic uploads across 1.0s (t=0.25, 0.50, 0.75) = 4 uploads (strictly <= 5, NOT 20!)
    expect(uploads).toBeLessThanOrEqual(5);
    expect(uploads).toBeGreaterThanOrEqual(3);

    // Structural state flip (isConflict true -> false) MUST upload immediately even within 0.05s of previous upload
    const flippedKey = buildReticleMetaKey({
      previewSlot: 0,
      hotkeyLabel: '1',
      grade: 'perfect',
      damageMult: 1.8,
      multLabel: '1.8×',
      isInterrupt: false,
      isComboPerfect: true,
      crossfireState: 'none',
      crossfireWillClearOpenWindow: false,
      isConflict: false,
      isBossReserveHold: false,
      isRecommendedPrimer: false,
      isChargeShatter: false,
      isSetupPrime: false,
      isExecPayoff: false,
      isShellWarn: false,
      isGateInnerPayoff: false,
      isGateInnerShatter: false,
      isGateOuterWarn: false,
      isClutchSave: false,
      hasAftershockLabel: false,
      shownRefund: 22,
      hasOcAmpLabel: false,
      lostOc: 0,
      mirrorUltShare: 0,
    });
    expect(
      shouldUploadReticleText(
        '[1] 赤烛 · ✦连招绝机 ×12',
        '#0e6b6d',
        flippedKey,
        lastText,
        lastColor,
        lastMetaKey,
        lastUploadTime + 0.05,
        lastUploadTime,
        120,
      ),
    ).toBe(true);
  });
});
