import { describe, expect, it } from 'vitest';
import {
  PUZZLE_TRIAL_DEFS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  type RewardChoice,
  type SimSnapshot,
  type UltPreview,
} from '../../src/sim';
import {
  ALL_ARCHETYPE_IDS,
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  decideAndCastUlt,
  runSingleSimulation,
  scoreRewardChoice,
  scoreRuneForArchetype,
} from '../../src/headless';
import { scoreHeroForArchetype } from '../../src/headless/bots';

function makeHeroChoice(
  heroId: RewardChoice['heroId'],
  willStarUp: 2 | 3 | null = null,
  activatesTier: 0 | 2 | 4 | 6 = 0,
  tag: '焰' | '霜' | '锋' | '盾' | '星' | '影' = '焰',
): RewardChoice {
  return {
    index: 0,
    kind: 'hero',
    heroId,
    title: String(heroId),
    badge: 'test',
    color: 'vermilion',
    headline: 'test',
    subline: 'test',
    willStarUp,
    synergyDeltas:
      activatesTier > 0
        ? [
            {
              tag,
              fromCount: activatesTier - 1,
              toCount: activatesTier,
              activatesTier,
              missingForNext: 0,
            },
          ]
        : [],
  };
}

function makeRuneChoice(runeId: NonNullable<RewardChoice['runeId']>): RewardChoice {
  const def = RUNE_DEFS[runeId];
  return {
    index: 1,
    kind: 'rune',
    runeId,
    title: def.name,
    badge: def.rarity,
    color: def.color,
    headline: def.shortEffect,
    subline: def.desc,
    willStarUp: null,
    synergyDeltas: [],
  };
}

describe('Block 32: v13 Headless Bot Calibration (Frost/Bastion Boss DPS, Rune-Economy Guard, Boss Interrupt Reserve)', () => {
  it('equips frost_shatter and bastion_guard with core Boss DPS runes without duplicate entries or losing low-HP heal instinct', () => {
    const baseSnap = new RunelineSim(320101, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      difficulty: 'normal',
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan', 'bingzhang', 'xuanpan'],
    }).getSnapshot();

    // Every archetype's preferredRunes has zero duplicates and stays >= rarityFloor + 4 on baseline
    for (const archId of ALL_ARCHETYPE_IDS) {
      const arch = BUILD_ARCHETYPES[archId];
      expect(new Set(arch.preferredRunes).size).toBe(arch.preferredRunes.length);
      for (const runeId of arch.preferredRunes) {
        const rarity = RUNE_DEFS[runeId].rarity;
        const rarityFloor = rarity === 'epic' ? 19 : rarity === 'rare' ? 16 : 13;
        expect(scoreRuneForArchetype(runeId, arch, baseSnap)).toBeGreaterThanOrEqual(
          rarityFloor + 4,
        );
      }
    }

    // frost_shatter now includes Boss DPS / armor-pierce / crit runes while preserving frost signature priorities
    const frostRunes = BUILD_ARCHETYPES.frost_shatter.preferredRunes;
    expect(frostRunes).toContain('rune_ink_breaker');
    expect(frostRunes).toContain('rune_boss_slayer');
    expect(frostRunes).toContain('rune_crit_edge');
    expect(frostRunes).toContain('rune_pierce_stone');
    expect(frostRunes.indexOf('rune_shatter_chill')).toBeLessThan(
      frostRunes.indexOf('rune_boss_slayer'),
    );
    expect(frostRunes.indexOf('rune_echo_reservoir')).toBeLessThan(
      frostRunes.indexOf('rune_boss_slayer'),
    );

    // bastion_guard prioritizes Boss/ult scaling ahead of choke knockback and omits full-HP static rune_jade_repair bias
    const bastion = BUILD_ARCHETYPES.bastion_guard;
    expect(bastion.preferredRunes).not.toContain('rune_jade_repair');
    expect(bastion.preferredRunes).toContain('rune_echo_reservoir');
    expect(bastion.preferredRunes).toContain('rune_crit_edge');
    expect(bastion.preferredRunes.indexOf('rune_perfect_echo')).toBeLessThan(
      bastion.preferredRunes.indexOf('rune_choke_knock'),
    );
    expect(bastion.preferredRunes.indexOf('rune_ink_breaker')).toBeLessThan(
      bastion.preferredRunes.indexOf('rune_choke_knock'),
    );
    expect(bastion.preferredRunes.indexOf('rune_boss_slayer')).toBeLessThan(
      bastion.preferredRunes.indexOf('rune_choke_knock'),
    );

    // At full HP bastion_guard strictly prefers rune_boss_slayer over rune_jade_repair,
    // while low HP (<=70%) still triggers the dynamic +16 clutch healing boost on rune_jade_repair!
    const fullHpBossScore = scoreRuneForArchetype('rune_boss_slayer', bastion, baseSnap);
    const fullHpHealScore = scoreRuneForArchetype('rune_jade_repair', bastion, baseSnap);
    expect(fullHpBossScore).toBeGreaterThan(fullHpHealScore);

    const lowHpSnap: SimSnapshot = { ...baseSnap, baseHp: 12, maxBaseHp: 20 };
    const lowHpHealScore = scoreRuneForArchetype('rune_jade_repair', bastion, lowHpSnap);
    expect(lowHpHealScore - fullHpHealScore).toBe(16);
  });

  it('prevents late-game rune starvation from dead bench hoarding while preserving early drafting, 3-star merges, and mut_ascendant_stars', () => {
    const sim = new RunelineSim(320201, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      difficulty: 'normal',
      enableDraft: false,
      starterHeroes: ['chizhu', 'chiwei', 'shuangzhu', 'luodun', 'chigang', 'jinsha', 'yanzhui', 'linyan'],
    });
    const base = sim.getSnapshot();
    expect(base.heroes).toHaveLength(8);

    const arch = BUILD_ARCHETYPES.flame_choke;
    const runeChoice = makeRuneChoice('rune_boss_slayer');
    const benchDupHero = makeHeroChoice('yanzhui', null, 0);
    const tierActivatingHero = makeHeroChoice('yanzhui', null, 4, '焰');
    const twoStarMergeHero = makeHeroChoice('yanzhui', 2, 0);
    const threeStarMergeHero = makeHeroChoice('yanzhui', 3, 0);

    // Severe rune starvation on Wave 20: 8 deployed heroes (5 already 2★), 2 unrelated bench copies, only 3 runes (expected=8, deficit=5 -> +16 catch-up!)
    const starvedSnap: SimSnapshot = {
      ...base,
      wave: 20,
      runes: ['rune_emblem_flame', 'rune_choke_furnace', 'rune_burn_spread'],
      heroes: base.heroes.map((h, idx) => ({ ...h, star: idx < 5 ? 2 : 1 })),
      bench: [
        { instanceId: 901, id: 'moyu', star: 1 },
        { instanceId: 902, id: 'xuanshu', star: 1 },
      ],
    };
    const healthyBenchClearSnap: SimSnapshot = {
      ...starvedSnap,
      runes: [
        'rune_emblem_flame',
        'rune_choke_furnace',
        'rune_burn_spread',
        'rune_splash_edge',
        'rune_cinder_oil',
        'rune_wide_seal',
        'rune_ult_power',
        'rune_perfect_echo',
      ],
      bench: [],
    };
    const healthyBenchFullSnap: SimSnapshot = {
      ...healthyBenchClearSnap,
      bench: starvedSnap.bench,
    };

    // Core Epic rune gets +16 catch-up bonus when severely starved and cleanly beats dead bench duplicate
    const starvedRuneScore = scoreRewardChoice(runeChoice, arch, starvedSnap);
    const healthyRuneScore = scoreRewardChoice(runeChoice, arch, healthyBenchClearSnap);
    expect(starvedRuneScore - healthyRuneScore).toBeCloseTo(16, 6);

    const starvedBenchDupScore = scoreRewardChoice(benchDupHero, arch, starvedSnap);
    const healthyBenchDupScore = scoreRewardChoice(benchDupHero, arch, healthyBenchClearSnap);
    const healthyFullBenchDupScore = scoreRewardChoice(benchDupHero, arch, healthyBenchFullSnap);
    expect(starvedBenchDupScore - healthyBenchDupScore).toBeCloseTo(-14, 6);
    expect(healthyFullBenchDupScore - healthyBenchDupScore).toBeCloseTo(-8, 6);
    expect(starvedRuneScore).toBeGreaterThan(starvedBenchDupScore);

    // Synergy-tier-activating hero is NOT hit by the dead bench-clutter penalty
    const starvedTierScore = scoreRewardChoice(tierActivatingHero, arch, starvedSnap);
    const healthyTierScore = scoreRewardChoice(tierActivatingHero, arch, healthyBenchClearSnap);
    expect(starvedTierScore).toBeCloseTo(healthyTierScore, 6);

    // 2★ merge softens (+24 -> +8, delta -16) ONLY when >=5 2★ heroes exist & severely starved
    // (at twoStarCount === 4 it preserves the full +24 carry merge bonus), while 3★ stays +28
    const fourTwoStarSnap: SimSnapshot = {
      ...starvedSnap,
      heroes: base.heroes.map((h, idx) => ({ ...h, star: idx < 4 ? 2 : 1 })),
    };
    const healthyFourTwoStarSnap: SimSnapshot = {
      ...healthyBenchClearSnap,
      heroes: fourTwoStarSnap.heroes,
    };
    expect(scoreRewardChoice(twoStarMergeHero, arch, fourTwoStarSnap)).toBeCloseTo(
      scoreRewardChoice(twoStarMergeHero, arch, healthyFourTwoStarSnap),
      6,
    );

    const starved2StarScore = scoreRewardChoice(twoStarMergeHero, arch, starvedSnap);
    const healthy2StarScore = scoreRewardChoice(twoStarMergeHero, arch, healthyBenchClearSnap);
    expect(starved2StarScore - healthy2StarScore).toBeCloseTo(-16, 6);

    const starved3StarScore = scoreRewardChoice(threeStarMergeHero, arch, starvedSnap);
    expect(starved3StarScore - starved2StarScore).toBeCloseTo(20, 6); // +28 vs +8

    // mut_ascendant_stars disables both dead-bench penalty and 2★ merge softening
    const ascStarsSnap: SimSnapshot = {
      ...starvedSnap,
      weeklyMutators: ['mut_ascendant_stars'],
    };
    const ascHealthySnap: SimSnapshot = {
      ...healthyBenchClearSnap,
      weeklyMutators: ['mut_ascendant_stars'],
    };
    expect(scoreRewardChoice(benchDupHero, arch, ascStarsSnap)).toBe(
      scoreRewardChoice(benchDupHero, arch, ascHealthySnap),
    );
    expect(scoreRewardChoice(twoStarMergeHero, arch, ascStarsSnap)).toBe(
      scoreRewardChoice(twoStarMergeHero, arch, ascHealthySnap),
    );

    // Early wave (<10) keeps zero rune-deficit distortion
    const earlySnap: SimSnapshot = { ...starvedSnap, wave: 7 };
    const earlyHealthy: SimSnapshot = { ...healthyBenchClearSnap, wave: 7 };
    expect(scoreRewardChoice(runeChoice, arch, earlySnap)).toBe(
      scoreRewardChoice(runeChoice, arch, earlyHealthy),
    );
  });

  it('reserves the sole ready ult for active Boss red-telegraph interrupts on Normal while releasing on telegraph, 2nd ready ult, overcharge cap, emergency, or spam_ult', () => {
    const baseSnap = new RunelineSim(320301, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      difficulty: 'normal',
      enableDraft: false,
      starterHeroes: ['chizhu', 'xingren'],
    }).getSnapshot();

    const makeMockSim = (snap: SimSnapshot, preview: UltPreview) => {
      const castSlots: number[] = [];
      const sim = {
        getSnapshot: () => snap,
        previewUlt: (_slot: number) => preview,
        issueCommand: (cmd: { type: string; slotIndex?: number }) => {
          if (cmd.type === 'cast_ult' && typeof cmd.slotIndex === 'number') {
            castSlots.push(cmd.slotIndex);
            return true;
          }
          return false;
        },
      } as unknown as RunelineSim;
      return { sim, castSlots };
    };

    const dummyBoss = {
      id: 1,
      type: 'boss_w30_ink_sovereign' as const,
      x: 420,
      y: 260,
      angle: 0,
      progress: 0.48,
      dangerRatio: 0.48,
      hp: 24000,
      maxHp: 30000,
      shield: 0,
      maxShield: 0,
      speed: 26,
      armor: 30,
      effectiveArmor: 30,
      leakDamage: 20,
      radius: 26,
      isFlying: false,
      isStealth: false,
      revealedTimer: 0,
      isElite: true,
      isBoss: true,
      hasteTimer: 0,
      bossTelegraphTimer: 0,
      bossSkillName: '墨印震山',
      slowRatio: 0,
      slowTimer: 0,
      freezeTimer: 0,
      burnDps: 0,
      burnTimer: 0,
      armorBreakTimer: 0,
      vulnRatio: 0,
      vulnTimer: 0,
    };

    const goodPreview: UltPreview = {
      slotIndex: 0,
      heroId: 'chizhu',
      x: 420,
      y: 260,
      radius: 130,
      hitCount: 2,
      comboCount: 0,
      maxDangerRatio: 0.48,
      grade: 'good',
      willInterruptBoss: false,
      ultConflict: false,
      damageMult: 1,
      refundEnergy: 0,
      label: '良机',
    };

    // 1) Sole ready ult (energy 116 < maxOvercharge-2), active Boss NOT telegraphing, safe danger (0.48 < 0.64):
    //    smart_ult MUST hold this sole ult in reserve!
    const soleReadySnap: SimSnapshot = {
      ...baseSnap,
      phase: 'wave',
      activeBoss: dummyBoss,
      anyBossTelegraph: false,
      enemies: [dummyBoss],
      heroes: [
        { ...baseSnap.heroes[0]!, energy: 116, maxEnergy: 100, maxOvercharge: 160 },
        { ...baseSnap.heroes[1]!, energy: 65, maxEnergy: 100, maxOvercharge: 160 },
      ],
    };
    const m1 = makeMockSim(soleReadySnap, goodPreview);
    expect(decideAndCastUlt(m1.sim, 'smart_ult')).toBe(false);
    expect(m1.castSlots).toHaveLength(0);

    // 2) spam_ult is completely unaffected and fires immediately
    const mSpam = makeMockSim(soleReadySnap, goodPreview);
    expect(decideAndCastUlt(mSpam.sim, 'spam_ult')).toBe(true);
    expect(mSpam.castSlots).toEqual([0]);

    // 3) Boss starts red telegraph -> smart_ult interrupts immediately!
    const telegraphSnap: SimSnapshot = {
      ...soleReadySnap,
      anyBossTelegraph: true,
      activeBoss: { ...dummyBoss, bossTelegraphTimer: 0.9 },
    };
    const mTelegraph = makeMockSim(telegraphSnap, {
      ...goodPreview,
      grade: 'perfect',
      willInterruptBoss: true,
    });
    expect(decideAndCastUlt(mTelegraph.sim, 'smart_ult')).toBe(true);
    expect(mTelegraph.castSlots).toEqual([0]);

    // 4) A 2nd hero also reaches 100 energy (readyUltCount === 2) -> safe to spend 1st ult while keeping 2nd in reserve
    const twoReadySnap: SimSnapshot = {
      ...soleReadySnap,
      heroes: [
        { ...baseSnap.heroes[0]!, energy: 116, maxEnergy: 100, maxOvercharge: 160 },
        { ...baseSnap.heroes[1]!, energy: 100, maxEnergy: 100, maxOvercharge: 160 },
      ],
    };
    const mTwoReady = makeMockSim(twoReadySnap, goodPreview);
    expect(decideAndCastUlt(mTwoReady.sim, 'smart_ult')).toBe(true);
    expect(mTwoReady.castSlots).toEqual([0]);

    // 5) Sole ready ult reaches overcharge cap (maxOvercharge - 2) -> fires to avoid wasting energy
    const cappedSnap: SimSnapshot = {
      ...soleReadySnap,
      heroes: [
        { ...baseSnap.heroes[0]!, energy: 158, maxEnergy: 100, maxOvercharge: 160 },
        { ...baseSnap.heroes[1]!, energy: 65, maxEnergy: 100, maxOvercharge: 160 },
      ],
    };
    const mCapped = makeMockSim(cappedSnap, goodPreview);
    expect(decideAndCastUlt(mCapped.sim, 'smart_ult')).toBe(true);
    expect(mCapped.castSlots).toEqual([0]);

    // 6) Non-telegraph 'perfect' window still fires immediately even when sole ready ult is reserved from 'good' casts
    const mPerfect = makeMockSim(soleReadySnap, {
      ...goodPreview,
      grade: 'perfect',
      willInterruptBoss: false,
      hitCount: 4,
    });
    expect(decideAndCastUlt(mPerfect.sim, 'smart_ult')).toBe(true);
    expect(mPerfect.castSlots).toEqual([0]);

    // 7) Wave emergency (leadingDanger >= 0.64) -> fires immediately to stop leaks
    const emergencyBoss = { ...dummyBoss, dangerRatio: 0.72, progress: 0.72 };
    const emergencySnap: SimSnapshot = {
      ...soleReadySnap,
      activeBoss: emergencyBoss,
      enemies: [emergencyBoss],
    };
    const mEmerg = makeMockSim(emergencySnap, { ...goodPreview, maxDangerRatio: 0.72 });
    expect(decideAndCastUlt(mEmerg.sim, 'smart_ult')).toBe(true);
    expect(mEmerg.castSlots).toEqual([0]);
  });

  it('beats pz_03_boss_interrupt with smart_ult interrupts and turns previously lost Normal W30 Boss run (s=203086) into a full-HP victory', () => {
    // Curated Boss-interrupt puzzle (#3): smart_ult cleanly interrupts the Boss and wins
    const pz3 = PUZZLE_TRIAL_DEFS.pz_03_boss_interrupt;
    const pzSim = new RunelineSim(pz3.seed, { puzzleId: pz3.id });
    expect(pzSim.issueCommand({ type: 'start_wave' })).toBe(true);
    let interrupts = 0;
    for (let t = 0; t < TICK_RATE * 120 && pzSim.getPhase() === 'wave'; t += 6) {
      decideAndCastUlt(pzSim, 'smart_ult');
      pzSim.step(6);
      for (const ev of pzSim.drainEvents()) {
        if (ev.type === 'boss_interrupted') interrupts += 1;
      }
    }
    expect(pzSim.getPhase()).toBe('victory');
    expect(interrupts).toBeGreaterThanOrEqual(2);

    // Previously lost Normal W30 Boss run (seed=203086, qingya_trail, flame_choke) now clears W30 cleanly
    const res = runSingleSimulation({
      seed: 203086,
      archetype: 'flame_choke',
      ultPolicy: 'smart_ult',
      placementPolicy: 'optimal',
      simOptions: {
        mapId: 'qingya_trail',
        difficulty: 'normal',
        waveSet: 'm1_full',
        enableDraft: true,
        enableRewards: true,
      },
    });
    expect(res.victory).toBe(true);
    expect(res.finalWave).toBe(30);
    expect(res.baseHp).toBe(20);
    expect(res.finalRunes.length).toBeGreaterThanOrEqual(12);
  });

  it('Block 33: arrangeBoardPlacement prefers unique bench heroes into empty slots and replaces 1-star duplicate board copies to activate synergies', () => {
    // 1) Empty-slot preference: bench[0] is duplicate 1★ jinge, bench[1] is unique 1★ linyan
    //    (board has 7 heroes, 1 empty slot) -> MUST deploy unique linyan instead of duplicate bench[0]!
    const simEmpty = new RunelineSim(330101, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      difficulty: 'normal',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'yanzhui', 'luodun', 'jinsha', 'hanfeng', 'xingren'],
    });
    expect(simEmpty.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
    // Deploy the recruited jinge? recruit_hero fills empty slot 7, so first move slot 7 back to bench
    // then recruit linyan onto bench[1], leaving slot 7 empty!
    expect(simEmpty.issueCommand({ type: 'move_to_bench', slotIndex: 7 })).toBe(true);
    expect(simEmpty.issueCommand({ type: 'recruit_hero', heroId: 'linyan' })).toBe(true);
    // recruit_hero fills empty slot 7 with linyan -> move slot 7 to bench too so bench=[jinge(dup), linyan(unique)] and slot 7 is empty
    expect(simEmpty.issueCommand({ type: 'move_to_bench', slotIndex: 7 })).toBe(true);
    const beforeEmpty = simEmpty.getSnapshot();
    expect(beforeEmpty.heroes).toHaveLength(7);
    expect(beforeEmpty.bench.map((b) => b.id)).toEqual(['jinge', 'linyan']);

    arrangeBoardPlacement(simEmpty, BUILD_ARCHETYPES.frost_shatter, 'optimal');
    const afterEmpty = simEmpty.getSnapshot();
    expect(afterEmpty.heroes).toHaveLength(8);
    expect(afterEmpty.heroes.map((h) => h.id)).toContain('linyan');
    expect(afterEmpty.heroes.filter((h) => h.id === 'jinge')).toHaveLength(1);

    // 2) Full 8-slot board with duplicate 1★ jinge on board + unique 1★ linyan on bench ->
    //    arrangeBoardPlacement('optimal') MUST swap unique linyan onto the board over duplicate jinge!
    const simFull = new RunelineSim(330102, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      difficulty: 'normal',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'yanzhui', 'luodun', 'jinsha', 'hanfeng', 'xingren', 'jinge'],
    });
    expect(simFull.issueCommand({ type: 'recruit_hero', heroId: 'linyan' })).toBe(true);
    const beforeFull = simFull.getSnapshot();
    expect(beforeFull.heroes).toHaveLength(8);
    expect(beforeFull.heroes.filter((h) => h.id === 'jinge')).toHaveLength(2);
    expect(beforeFull.bench.map((b) => b.id)).toEqual(['linyan']);

    arrangeBoardPlacement(simFull, BUILD_ARCHETYPES.frost_shatter, 'optimal');
    const afterFull = simFull.getSnapshot();
    expect(afterFull.heroes).toHaveLength(8);
    expect(afterFull.heroes.map((h) => h.id)).toContain('linyan');
    expect(afterFull.heroes.filter((h) => h.id === 'jinge')).toHaveLength(1);
    expect(afterFull.bench.map((b) => b.id)).toEqual(['jinge']);
  });

  it('Block 34: shifts star_chain from redundant pure-energy runes to per-cast payoff runes only when Ascension resonance saturates energy, leaving other builds untouched', () => {
    const starArch = BUILD_ARCHETYPES.star_chain;
    const pr = starArch.preferredRunes;
    expect(new Set(pr).size).toBe(pr.length);
    expect(pr).not.toContain('rune_kill_siphon');
    expect(pr).not.toContain('rune_wave_charge');
    expect(pr).toContain('rune_star_resonance');
    expect(pr).toContain('rune_pierce_afterburn');
    expect(pr).toContain('rune_vanguard_oath');
    expect(pr.indexOf('rune_ult_power')).toBeLessThan(pr.indexOf('rune_ult_tri_refund'));
    expect(pr.indexOf('rune_echo_reservoir')).toBeLessThan(pr.indexOf('rune_ult_tri_refund'));
    expect(pr.indexOf('rune_boss_slayer')).toBeLessThan(pr.indexOf('rune_spring_surge'));
    expect(pr.indexOf('rune_star_resonance')).toBeLessThan(pr.indexOf('rune_spring_surge'));

    const inkBase = new RunelineSim(340101, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation',
      enableDraft: false,
      starterHeroes: ['xuanpan', 'qingsuo', 'shuangxing', 'jinge'],
    }).getSnapshot();
    const normalBase: SimSnapshot = { ...inkBase, difficulty: 'normal' };

    // Unsaturated Ascension (星 count=3 -> activeTier=2, 0 energy runes) matches Normal exact score
    expect(scoreRuneForArchetype('rune_ult_power', starArch, inkBase)).toBeCloseTo(
      scoreRuneForArchetype('rune_ult_power', starArch, normalBase),
      6,
    );
    expect(scoreRuneForArchetype('rune_ult_tri_refund', starArch, inkBase)).toBeCloseTo(
      scoreRuneForArchetype('rune_ult_tri_refund', starArch, normalBase),
      6,
    );

    // Saturated via 星(4) on Ink Tribulation -> exact +8 on payoff runes, -6 on redundant pure-energy runes
    const inkStar4: SimSnapshot = {
      ...inkBase,
      synergies: inkBase.synergies.map((s) =>
        s.tag === '星' ? { ...s, count: 4, activeTier: 4, nextTier: 6 } : s,
      ),
    };
    const normalStar4: SimSnapshot = { ...inkStar4, difficulty: 'normal' };
    for (const payoff of [
      'rune_ult_power',
      'rune_boss_slayer',
      'rune_star_resonance',
      'rune_pierce_afterburn',
      'rune_vanguard_oath',
      'rune_shield_bulwark',
    ] as const) {
      expect(
        scoreRuneForArchetype(payoff, starArch, inkStar4) -
          scoreRuneForArchetype(payoff, starArch, normalStar4),
      ).toBeCloseTo(8, 6);
    }
    for (const pureEnergy of [
      'rune_ult_tri_refund',
      'rune_spring_surge',
      'rune_wave_charge',
      'rune_kill_siphon',
    ] as const) {
      const inkScore = scoreRuneForArchetype(pureEnergy, starArch, inkStar4);
      const normScore = scoreRuneForArchetype(pureEnergy, starArch, normalStar4);
      expect(inkScore - normScore).toBeCloseTo(-6, 6);
      expect(inkScore).toBeGreaterThan(0);
    }

    // Also triggers on abyss_seal when saturated via >=2 owned energy runes (even at 星(2)),
    // while exactly 1 owned energy rune stays unsaturated (exact delta 0)
    const abyssOneEnergy: SimSnapshot = {
      ...inkBase,
      difficulty: 'abyss_seal',
      runes: ['rune_echo_reservoir'],
    };
    const normalOneEnergy: SimSnapshot = { ...abyssOneEnergy, difficulty: 'normal' };
    expect(scoreRuneForArchetype('rune_ult_power', starArch, abyssOneEnergy)).toBeCloseTo(
      scoreRuneForArchetype('rune_ult_power', starArch, normalOneEnergy),
      6,
    );
    expect(scoreRuneForArchetype('rune_spring_surge', starArch, abyssOneEnergy)).toBeCloseTo(
      scoreRuneForArchetype('rune_spring_surge', starArch, normalOneEnergy),
      6,
    );

    const abyssTwoEnergy: SimSnapshot = {
      ...inkBase,
      difficulty: 'abyss_seal',
      runes: ['rune_echo_reservoir', 'rune_wave_charge'],
    };
    const normalTwoEnergy: SimSnapshot = { ...abyssTwoEnergy, difficulty: 'normal' };
    expect(
      scoreRuneForArchetype('rune_ult_power', starArch, abyssTwoEnergy) -
        scoreRuneForArchetype('rune_ult_power', starArch, normalTwoEnergy),
    ).toBeCloseTo(8, 6);
    expect(
      scoreRuneForArchetype('rune_spring_surge', starArch, abyssTwoEnergy) -
        scoreRuneForArchetype('rune_spring_surge', starArch, normalTwoEnergy),
    ).toBeCloseTo(-6, 6);

    // Other 4 archetypes remain 100% untouched even under identical 星(4) Ascension state
    for (const otherId of ['flame_choke', 'frost_shatter', 'blade_highland', 'bastion_guard'] as const) {
      const other = BUILD_ARCHETYPES[otherId];
      expect(scoreRuneForArchetype('rune_ult_power', other, inkStar4)).toBeCloseTo(
        scoreRuneForArchetype('rune_ult_power', other, normalStar4),
        6,
      );
      expect(scoreRuneForArchetype('rune_ult_tri_refund', other, inkStar4)).toBeCloseTo(
        scoreRuneForArchetype('rune_ult_tri_refund', other, normalStar4),
        6,
      );
    }
  });

  it('Block 35: caps non-Frost spring/setup draft bias at < 3 on leyline_spring_echo while keeping frost_shatter uncapped', () => {
    const makeSnap = (
      mapId: 'youjian_ravine' | 'star_summit' | 'qingya_trail',
      starterHeroes: readonly ('linyan' | 'bingzhang' | 'jinge' | 'qingsuo')[],
    ) =>
      new RunelineSim(20261409, {
        mapId,
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        enableRewards: false,
        starterHeroes: [...starterHeroes],
      }).getSnapshot();

    const snap2Setup = makeSnap('youjian_ravine', ['linyan', 'bingzhang']);
    const snap3Setup = makeSnap('youjian_ravine', ['linyan', 'bingzhang', 'jinge']);
    const refSnap2 = makeSnap('star_summit', ['linyan', 'bingzhang']);
    const refSnap3 = makeSnap('star_summit', ['linyan', 'bingzhang', 'jinge']);

    const blade = BUILD_ARCHETYPES.blade_highland;
    const frost = BUILD_ARCHETYPES.frost_shatter;
    const bladeCarryDelta2 =
      scoreHeroForArchetype('xingren', blade, snap2Setup) -
      scoreHeroForArchetype('xingren', blade, refSnap2);
    const bladeCarryDelta3 =
      scoreHeroForArchetype('xingren', blade, snap3Setup) -
      scoreHeroForArchetype('xingren', blade, refSnap3);
    expect(bladeCarryDelta3 - bladeCarryDelta2).toBeCloseTo(6, 6);

    const snap3SpringSetup = makeSnap('youjian_ravine', ['linyan', 'bingzhang', 'qingsuo']);
    const refSnap3SpringSetup = makeSnap('star_summit', ['linyan', 'bingzhang', 'qingsuo']);
    expect(
      scoreHeroForArchetype('shuangxing', blade, snap3SpringSetup) -
        scoreHeroForArchetype('shuangxing', blade, refSnap3SpringSetup),
    ).toBeCloseTo(0, 6);
    expect(
      scoreHeroForArchetype('shuangxing', frost, snap3SpringSetup) -
        scoreHeroForArchetype('shuangxing', frost, refSnap3SpringSetup),
    ).toBeGreaterThanOrEqual(6);

    const qySnap2 = makeSnap('qingya_trail', ['linyan', 'bingzhang']);
    expect(
      scoreRuneForArchetype('rune_ink_breaker', blade, snap2Setup) -
        scoreRuneForArchetype('rune_ink_breaker', blade, qySnap2),
    ).toBeCloseTo(7, 6);
    expect(
      scoreRuneForArchetype('rune_debuff_surge', blade, snap2Setup) -
        scoreRuneForArchetype('rune_debuff_surge', blade, qySnap2),
    ).toBeCloseTo(7, 6);
    expect(
      scoreRuneForArchetype('rune_spring_surge', blade, snap2Setup) -
        scoreRuneForArchetype('rune_spring_surge', blade, qySnap2),
    ).toBeCloseTo(0, 6);
  });

  it('Block 36b: leyline_mirror_tide favors shatter/burst/paired-synergy payoff (+7) over redundant rune_spring_surge (0)', () => {
    const mirrorInk = new RunelineSim(20263601, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['chizhu', 'luodun', 'linyan'],
    }).getSnapshot();
    const mirrorNormal = new RunelineSim(20263601, {
      mapId: 'mirror_crossing',
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['chizhu', 'luodun', 'linyan'],
    }).getSnapshot();
    const flame = BUILD_ARCHETYPES.flame_choke;

    for (const rid of [
      'rune_ink_breaker',
      'rune_perfect_echo',
      'rune_crit_edge',
      'rune_combo_chain',
      'rune_mirror_harmony',
      'rune_boss_slayer',
      'rune_ult_power',
    ] as const) {
      expect(
        scoreRuneForArchetype(rid, flame, mirrorInk) -
          scoreRuneForArchetype(rid, flame, mirrorNormal),
      ).toBeCloseTo(7, 6);
    }
    expect(
      scoreRuneForArchetype('rune_spring_surge', flame, mirrorInk) -
        scoreRuneForArchetype('rune_spring_surge', flame, mirrorNormal),
    ).toBeCloseTo(0, 6);
  });

  it('Block 37: mut_aftershock_pulse prioritizes rune_ink_breaker (+12) and AoE/ult-radius payoff runes (+7) with zero drift on baseline runs', () => {
    const aftershockSnap = new RunelineSim(20273701, {
      mapId: 'youjian_ravine',
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['chizhu', 'luodun', 'linyan'],
      weeklyMutators: ['mut_aftershock_pulse'],
    }).getSnapshot();
    const baselineSnap = new RunelineSim(20273701, {
      mapId: 'youjian_ravine',
      difficulty: 'normal',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['chizhu', 'luodun', 'linyan'],
    }).getSnapshot();
    const frost = BUILD_ARCHETYPES.frost_shatter;

    expect(
      scoreRuneForArchetype('rune_ink_breaker', frost, aftershockSnap) -
        scoreRuneForArchetype('rune_ink_breaker', frost, baselineSnap),
    ).toBeCloseTo(12, 6);

    for (const rid of [
      'rune_perfect_echo',
      'rune_combo_chain',
      'rune_ult_tri_refund',
      'rune_wide_seal',
      'rune_splash_edge',
      'rune_ult_power',
    ] as const) {
      expect(
        scoreRuneForArchetype(rid, frost, aftershockSnap) -
          scoreRuneForArchetype(rid, frost, baselineSnap),
      ).toBeCloseTo(7, 6);
    }

    expect(
      scoreRuneForArchetype('rune_spring_surge', frost, aftershockSnap) -
        scoreRuneForArchetype('rune_spring_surge', frost, baselineSnap),
    ).toBeCloseTo(0, 6);
  });

  it('Block 37: decideAndCastUlt under mut_aftershock_pulse holds safe <3 effective-hit bursts, prioritizes >=3 effective-hit aftershocks, and still interrupts Boss telegraphs', () => {
    const makeMockSim = (
      previews: Record<number, UltPreview>,
      opts?: { hasBoss?: boolean; anyBossTelegraph?: boolean; heroEnergy?: number; crossfire?: boolean },
    ) => {
      const issued: number[] = [];
      const energy = opts?.heroEnergy ?? 116;
      const snap = {
        phase: 'wave',
        weeklyMutators: opts?.crossfire
          ? ['mut_aftershock_pulse', 'mut_crossfire_tempo']
          : ['mut_aftershock_pulse'],
        runeBonuses: { overchargeAmpPer10: 0, shieldedDamageMult: 1 },
        synergies: [],
        enemies: [{ dangerRatio: 0.52 }],
        activeBoss: opts?.hasBoss ? { id: 1 } : null,
        anyBossTelegraph: Boolean(opts?.anyBossTelegraph),
        ultResonanceTimer: 0,
        gateShield: 2,
        heroes: Object.keys(previews).map((k) => {
          const slotIndex = Number(k);
          return {
            slotIndex,
            id: previews[slotIndex]!.heroId,
            energy,
            maxEnergy: 100,
            maxOvercharge: 160,
          };
        }),
      } as unknown as SimSnapshot;

      const sim = {
        getSnapshot: () => snap,
        previewUlt: (slotIndex: number) => previews[slotIndex] ?? null,
        issueCommand: (cmd: { type: string; slotIndex?: number }) => {
          if (cmd.type === 'cast_ult' && typeof cmd.slotIndex === 'number') {
            issued.push(cmd.slotIndex);
            return true;
          }
          return false;
        },
      } as unknown as RunelineSim;
      return { sim, issued };
    };

    // 1. Safe non-Boss burst hitting 3 raw summons (effectiveHitCount=1.5 < 3) is held for a real >=3 cluster
    const holdSummon = makeMockSim({
      1: {
        slotIndex: 1,
        heroId: 'chizhu',
        x: 300,
        y: 300,
        radius: 130,
        hitCount: 3,
        effectiveHitCount: 1.5,
        comboCount: 1,
        maxDangerRatio: 0.45,
        grade: 'perfect',
        damageMult: 1.25,
        refundEnergy: 10,
        label: '破阵绝机',
      },
    });
    expect(decideAndCastUlt(holdSummon.sim, 'smart_ult')).toBe(false);
    expect(holdSummon.issued).toEqual([]);

    // 2. Casual non-emergency 'good' energy dump (energy=116, danger=0.52) is also held under mut_aftershock_pulse
    const holdGood = makeMockSim({
      1: {
        slotIndex: 1,
        heroId: 'chizhu',
        x: 300,
        y: 300,
        radius: 130,
        hitCount: 2,
        effectiveHitCount: 2,
        comboCount: 0,
        maxDangerRatio: 0.52,
        grade: 'good',
        damageMult: 1.0,
        refundEnergy: 0,
        label: '时机尚可',
      },
    });
    expect(decideAndCastUlt(holdGood.sim, 'smart_ult')).toBe(false);
    expect(holdGood.issued).toEqual([]);

    // 3. When both a 2-hit combo burst (danger >= 0.60, not held) and a 3-effective-hit burst are ready,
    //    the >=3 effective-hit aftershock boost (+28) tips priority from slot 0 (164) to slot 1 (169).
    const preferCluster = makeMockSim({
      0: {
        slotIndex: 0,
        heroId: 'xingren',
        x: 260,
        y: 280,
        radius: 130,
        hitCount: 2,
        effectiveHitCount: 2,
        comboCount: 1,
        maxDangerRatio: 0.65,
        grade: 'perfect',
        damageMult: 1.25,
        refundEnergy: 10,
        label: '破阵绝机',
      },
      1: {
        slotIndex: 1,
        heroId: 'chizhu',
        x: 320,
        y: 300,
        radius: 130,
        hitCount: 3,
        effectiveHitCount: 3,
        comboCount: 0,
        maxDangerRatio: 0.65,
        grade: 'perfect',
        damageMult: 1.25,
        refundEnergy: 10,
        label: '破阵绝机',
      },
    });
    expect(decideAndCastUlt(preferCluster.sim, 'smart_ult')).toBe(true);
    expect(preferCluster.issued).toEqual([1]);

    // 4. Boss telegraph interrupt fires immediately even with effectiveHitCount === 1
    const interruptBoss = makeMockSim(
      {
        2: {
          slotIndex: 2,
          heroId: 'xingren',
          x: 400,
          y: 300,
          radius: 110,
          hitCount: 1,
          effectiveHitCount: 1,
          comboCount: 0,
          maxDangerRatio: 0.35,
          grade: 'perfect',
          damageMult: 1.25,
          refundEnergy: 10,
          label: '破阵绝机',
          willInterruptBoss: true,
        },
      },
      { hasBoss: true, anyBossTelegraph: true },
    );
    expect(decideAndCastUlt(interruptBoss.sim, 'smart_ult')).toBe(true);
    expect(interruptBoss.issued).toEqual([2]);

    // 5. Armed crossfireRelay (dual-mutator) and near-maxOvercharge energy (>= maxOvercharge - 8) both release safely
    const crossfireRelease = makeMockSim(
      {
        1: {
          slotIndex: 1,
          heroId: 'chizhu',
          x: 300,
          y: 300,
          radius: 130,
          hitCount: 2,
          effectiveHitCount: 2,
          comboCount: 0,
          maxDangerRatio: 0.4,
          grade: 'perfect',
          damageMult: 1.25,
          refundEnergy: 10,
          label: '破阵绝机',
          crossfireRelay: true,
        },
      },
      { crossfire: true },
    );
    expect(decideAndCastUlt(crossfireRelease.sim, 'smart_ult')).toBe(true);
    expect(crossfireRelease.issued).toEqual([1]);

    const capRelease = makeMockSim(
      {
        1: {
          slotIndex: 1,
          heroId: 'chizhu',
          x: 300,
          y: 300,
          radius: 130,
          hitCount: 2,
          effectiveHitCount: 2,
          comboCount: 0,
          maxDangerRatio: 0.4,
          grade: 'perfect',
          damageMult: 1.25,
          refundEnergy: 10,
          label: '破阵绝机',
        },
      },
      { heroEnergy: 152 },
    );
    expect(decideAndCastUlt(capRelease.sim, 'smart_ult')).toBe(true);
    expect(capRelease.issued).toEqual([1]);
  });

  it('Block 38: contextual Endless pact scoring prevents underpicking strong pacts without crowding out pact_dual_echo', () => {
    const makePactChoice = (pactId: NonNullable<RewardChoice['pactId']>): RewardChoice => ({
      index: 0,
      kind: 'pact',
      pactId,
      title: pactId,
      badge: 'pact',
      color: 'cyan',
      headline: 'test',
      subline: 'test',
      synergyDeltas: [],
      willStarUp: null,
    });
    const makePactSnap = (overrides: Partial<SimSnapshot> = {}): SimSnapshot =>
      ({
        difficulty: 'normal',
        wave: 36,
        baseHp: 20,
        maxBaseHp: 20,
        gateShield: 2,
        rerolls: 3,
        runes: [],
        weeklyMutators: [],
        endlessAffixes: [],
        synergies: [],
        heroes: [],
        bench: [],
        runeBonuses: { shieldedDamageMult: 1 },
        ...overrides,
      }) as unknown as SimSnapshot;

    const flame = BUILD_ARCHETYPES.flame_choke;
    const star = BUILD_ARCHETYPES.star_chain;

    // 1. pact_spirit_reforge scales with Normal cadence (+2 vs Ink) and reroll starvation (+5 when rerolls <= 1)
    expect(scoreRewardChoice(makePactChoice('pact_spirit_reforge'), flame, makePactSnap({ difficulty: 'normal', rerolls: 1 }))).toBe(52);
    expect(scoreRewardChoice(makePactChoice('pact_spirit_reforge'), flame, makePactSnap({ difficulty: 'normal', rerolls: 3 }))).toBe(47);
    expect(scoreRewardChoice(makePactChoice('pact_spirit_reforge'), flame, makePactSnap({ difficulty: 'ink_tribulation', rerolls: 3 }))).toBe(45);

    // 2. pact_overdrive_ult rises under shield/flux affixes (53) and ult-focused builds (50) while staying 48 baseline
    expect(scoreRewardChoice(makePactChoice('pact_overdrive_ult'), flame, makePactSnap({ endlessAffixes: ['shield_tide'] }))).toBe(53);
    expect(scoreRewardChoice(makePactChoice('pact_overdrive_ult'), flame, makePactSnap({ endlessAffixes: ['banner_vanguard'] }))).toBe(53);
    expect(scoreRewardChoice(makePactChoice('pact_overdrive_ult'), star, makePactSnap())).toBe(50);
    expect(scoreRewardChoice(makePactChoice('pact_overdrive_ult'), flame, makePactSnap({ runes: ['rune_perfect_echo'] }))).toBe(50);
    expect(scoreRewardChoice(makePactChoice('pact_overdrive_ult'), flame, makePactSnap())).toBe(48);

    // 3. pact_dual_echo stays above baseline pact_overdrive_ult (51 > 48/50) and keeps its low-HP shield guard (36)
    expect(scoreRewardChoice(makePactChoice('pact_dual_echo'), flame, makePactSnap())).toBe(51);
    expect(scoreRewardChoice(makePactChoice('pact_dual_echo'), flame, makePactSnap({ endlessAffixes: ['resonance_flux'] }))).toBe(54);
    expect(scoreRewardChoice(makePactChoice('pact_dual_echo'), flame, makePactSnap({ baseHp: 8, maxBaseHp: 20, gateShield: 1 }))).toBe(36);

    // 4. pact_blood_forge triggers Twin-Boss preparation at post-W45 Boss reward (wave=46 -> 56) and values W40/interrupt/sustain (51)
    expect(scoreRewardChoice(makePactChoice('pact_blood_forge'), flame, makePactSnap({ wave: 46 }))).toBe(56);
    expect(scoreRewardChoice(makePactChoice('pact_blood_forge'), flame, makePactSnap({ wave: 41 }))).toBe(51);
    expect(scoreRewardChoice(makePactChoice('pact_blood_forge'), flame, makePactSnap({ wave: 36, runes: ['rune_interrupt_surge'] }))).toBe(51);
    expect(scoreRewardChoice(makePactChoice('pact_blood_forge'), flame, makePactSnap({ wave: 36 }))).toBe(47);

    // 5. pact_gate_fortify values shield-DPS payoff at full HP (50), moderate HP loss (47), and critical HP (56)
    expect(scoreRewardChoice(makePactChoice('pact_gate_fortify'), flame, makePactSnap({ baseHp: 12, maxBaseHp: 20 }))).toBe(56);
    expect(scoreRewardChoice(makePactChoice('pact_gate_fortify'), flame, makePactSnap({ runeBonuses: { shieldedDamageMult: 1.15 } as SimSnapshot['runeBonuses'] }))).toBe(50);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_gate_fortify'),
        flame,
        makePactSnap({ synergies: [{ tag: '盾', count: 4, activeTier: 4, nextTier: 6 }] as SimSnapshot['synergies'] }),
      ),
    ).toBe(50);
    expect(scoreRewardChoice(makePactChoice('pact_gate_fortify'), flame, makePactSnap({ baseHp: 16, maxBaseHp: 20 }))).toBe(47);
    expect(scoreRewardChoice(makePactChoice('pact_gate_fortify'), flame, makePactSnap())).toBe(40);
  });

  it('Block 40: guards capped pact_dual_echo (>=3 stacks / aftershock trim) and low-maxBaseHp pact_ember_frenzy (<14) in alignment with sim/UI', () => {
    const makePactChoice = (pactId: NonNullable<RewardChoice['pactId']>): RewardChoice => ({
      index: 0,
      kind: 'pact',
      pactId,
      title: pactId,
      badge: 'pact',
      color: 'cyan',
      headline: 'test',
      subline: 'test',
      synergyDeltas: [],
      willStarUp: null,
    });
    const makeSnap = (overrides: Partial<SimSnapshot> = {}): SimSnapshot =>
      ({
        difficulty: 'normal',
        wave: 51,
        baseHp: 20,
        maxBaseHp: 20,
        gateShield: 2,
        rerolls: 3,
        runes: [],
        weeklyMutators: [],
        endlessAffixes: [],
        endlessPacts: [],
        synergies: [{ tag: '焰', count: 4, activeTier: 4, nextTier: 6 }],
        heroes: [],
        bench: [],
        runeBonuses: { shieldedDamageMult: 1 },
        ...overrides,
      }) as unknown as SimSnapshot;

    const flame = BUILD_ARCHETYPES.flame_choke;

    // 1. pact_dual_echo keeps full priority at 0/1/2 stacks without mut_aftershock_pulse,
    //    then drops to floor 10 at >=3 stacks (zero echo & refund gain, pure -1 max gateShield)
    expect(scoreRewardChoice(makePactChoice('pact_dual_echo'), flame, makeSnap({ endlessPacts: [] }))).toBe(51);
    expect(scoreRewardChoice(makePactChoice('pact_dual_echo'), flame, makeSnap({ endlessPacts: ['pact_dual_echo'] }))).toBe(51);
    expect(
      scoreRewardChoice(makePactChoice('pact_dual_echo'), flame, makeSnap({ endlessPacts: ['pact_dual_echo', 'pact_dual_echo'] })),
    ).toBe(51);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_dual_echo'),
        flame,
        makeSnap({
          endlessPacts: ['pact_dual_echo', 'pact_dual_echo', 'pact_dual_echo'],
          endlessAffixes: ['resonance_flux', 'shield_tide'],
        }),
      ),
    ).toBe(10);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_dual_echo'),
        flame,
        makeSnap({
          endlessPacts: ['pact_dual_echo', 'pact_dual_echo', 'pact_dual_echo', 'pact_dual_echo'],
          baseHp: 6,
          maxBaseHp: 20,
          gateShield: 1,
        }),
      ),
    ).toBe(10);

    // 2. Under mut_aftershock_pulse (+30% base echo, 100% combined cap):
    //    stack #1/#2 stay 51/54, stack #3 trims -6 (45/48 for +14% echo & +0 refund), stack #4+ drops to 10
    expect(
      scoreRewardChoice(
        makePactChoice('pact_dual_echo'),
        flame,
        makeSnap({ weeklyMutators: ['mut_aftershock_pulse'], endlessPacts: [] }),
      ),
    ).toBe(51);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_dual_echo'),
        flame,
        makeSnap({ weeklyMutators: ['mut_aftershock_pulse'], endlessPacts: ['pact_dual_echo'] }),
      ),
    ).toBe(51);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_dual_echo'),
        flame,
        makeSnap({ weeklyMutators: ['mut_aftershock_pulse'], endlessPacts: ['pact_dual_echo', 'pact_dual_echo'] }),
      ),
    ).toBe(45);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_dual_echo'),
        flame,
        makeSnap({
          weeklyMutators: ['mut_aftershock_pulse'],
          endlessAffixes: ['resonance_flux'],
          endlessPacts: ['pact_dual_echo', 'pact_dual_echo'],
        }),
      ),
    ).toBe(48);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_dual_echo'),
        flame,
        makeSnap({
          weeklyMutators: ['mut_aftershock_pulse'],
          endlessPacts: ['pact_dual_echo', 'pact_dual_echo'],
          baseHp: 8,
          maxBaseHp: 20,
          gateShield: 1,
        }),
      ),
    ).toBe(36);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_dual_echo'),
        flame,
        makeSnap({
          weeklyMutators: ['mut_aftershock_pulse'],
          endlessPacts: ['pact_dual_echo', 'pact_dual_echo', 'pact_dual_echo'],
        }),
      ),
    ).toBe(10);

    // 3. pact_ember_frenzy aligns with rewardPreview.ts:1180 (maxBaseHp >= 14):
    //    allowed at 14/14 (Abyss Seal full HP), blocked to 30 at maxBaseHp <= 13 (even at 100% relative HP)
    expect(
      scoreRewardChoice(
        makePactChoice('pact_ember_frenzy'),
        flame,
        makeSnap({ difficulty: 'abyss_seal', baseHp: 14, maxBaseHp: 14 }),
      ),
    ).toBe(50);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_ember_frenzy'),
        flame,
        makeSnap({ difficulty: 'abyss_seal', baseHp: 14, maxBaseHp: 14, synergies: [] }),
      ),
    ).toBe(40);
    expect(
      scoreRewardChoice(
        makePactChoice('pact_ember_frenzy'),
        flame,
        makeSnap({ difficulty: 'abyss_seal', baseHp: 7, maxBaseHp: 14 }),
      ),
    ).toBe(30);
    for (const lowCap of [13, 11, 10, 8]) {
      expect(
        scoreRewardChoice(
          makePactChoice('pact_ember_frenzy'),
          flame,
          makeSnap({ baseHp: lowCap, maxBaseHp: lowCap, weeklyMutators: ['mut_glass_cannon'] }),
        ),
      ).toBe(30);
    }

    // 4. Strictly ordered against every other pact so neither trap beats productive pacts
    const productivePacts: NonNullable<RewardChoice['pactId']>[] = [
      'pact_star_ascend',
      'pact_tag_imprint',
      'pact_overdrive_ult',
      'pact_gate_fortify',
      'pact_spirit_reforge',
      'pact_frost_shatter',
      'pact_terrain_resonance',
      'pact_blood_forge',
    ];
    const glassLowSnap = makeSnap({
      wave: 36,
      baseHp: 10,
      maxBaseHp: 10,
      weeklyMutators: ['mut_glass_cannon'],
      endlessAffixes: ['frost_heart'],
      endlessPacts: ['pact_dual_echo', 'pact_dual_echo', 'pact_dual_echo'],
    });
    const cappedDualScore = scoreRewardChoice(makePactChoice('pact_dual_echo'), flame, glassLowSnap);
    const lowCapEmberScore = scoreRewardChoice(makePactChoice('pact_ember_frenzy'), flame, glassLowSnap);
    expect(cappedDualScore).toBe(10);
    expect(lowCapEmberScore).toBe(30);
    for (const pactId of productivePacts) {
      const otherScore = scoreRewardChoice(makePactChoice(pactId), flame, glassLowSnap);
      expect(otherScore).toBeGreaterThan(lowCapEmberScore);
      expect(lowCapEmberScore).toBeGreaterThan(cappedDualScore);
    }
  });
});
