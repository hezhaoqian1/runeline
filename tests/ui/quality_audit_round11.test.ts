import { describe, expect, it } from 'vitest';
import {
  ENEMY_DEFS,
  RunelineSim,
  type EnemyState,
  type SimSnapshot,
  type UltPreview,
} from '../../src/sim';
import {
  buildPrepWaveIntel,
  evaluateBossInterruptReserve,
  evaluateLiveUltTactics,
  pickSpotlightUltSlot,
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
});
