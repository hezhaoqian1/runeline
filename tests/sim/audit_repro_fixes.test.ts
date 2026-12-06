import { describe, expect, it } from 'vitest';
import {
  ALL_PUZZLE_IDS,
  RunelineSim,
  TICK_RATE,
  type WeeklyMutatorId,
} from '../../src/sim';
import {
  ALL_ACHIEVEMENT_IDS,
  evaluateAchievements,
  getAchievementCodexEntries,
} from '../../src/meta/codex';
import { META_STORAGE_KEY, MetaProgressStore } from '../../src/meta/storage';
import { BUILD_ARCHETYPES, scoreHeroForArchetype } from '../../src/headless/bots';
import { formatPuzzleModalTitle } from '../../src/ui/hud';
import { renderMetaModalBody } from '../../src/ui/metaModal';

class MemoryStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('Strict Audit Reproduction Tests (P0-1 / P0-2 / P0-4 / P1-1 / P1-2)', () => {
  it('[P0-1] yanzhui burn detonation must NOT double-dip direct-hit multipliers (rune_burn_catalyst / 焰(4) vsBurningDamageMult)', () => {
    const runYanzhuiDetonate = (withCatalyst: boolean) => {
      const sim = new RunelineSim(190101, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['chizhu', 'yanzhui'],
        bonusTagCounts: { 焰: 2 }, // chizhu + yanzhui + 2 = 焰(4) -> vsBurningDamageMult = 1.05
        starterRunes: withCatalyst
          ? ['rune_wave_charge', 'rune_spring_surge', 'rune_burn_catalyst']
          : ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      // Park chizhu (slot 6) & yanzhui (slot 3 highland) away from entrance so boss arrives cleanly
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 3 });
      sim.issueCommand({ type: 'start_wave' });

      let chizhuCast = false;
      for (let t = 0; t < TICK_RATE * 45; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const boss = snap.enemies.find((e) => e.type === 'boss_w5_rocklord');
        const hChizhu = snap.slots[6];
        const hYanzhui = snap.slots[3];
        if (!boss || !hChizhu || !hYanzhui) continue;

        if (!chizhuCast && boss.dangerRatio >= 0.3 && hChizhu.energy >= hChizhu.maxEnergy) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
          sim.step(18);
          sim.drainEvents();
          chizhuCast = true;
          continue;
        }
        if (chizhuCast && boss.burnTimer > 0.8 && hYanzhui.energy >= hYanzhui.maxEnergy) {
          const yp = sim.previewUlt(3);
          if (!yp || Math.hypot(boss.x - yp.x, boss.y - yp.y) > yp.radius) continue;
          const burnDpsBefore = boss.burnDps;
          const burnTimerBefore = boss.burnTimer;
          const armorBefore = boss.effectiveArmor;
          const burnMult = snap.synergyBonuses.burnDamageMult * snap.runeBonuses.burnDamageMult;
          const armorIgnore = snap.synergyBonuses.burnArmorIgnore;

          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
          const bossUltDmgs = sim
            .drainEvents()
            .filter(
              (e): e is Extract<typeof e, { type: 'damage' }> =>
                e.type === 'damage' &&
                e.heroId === 'yanzhui' &&
                e.source === 'ult' &&
                e.enemyId === boss.id,
            );
          expect(bossUltDmgs.length).toBe(2);
          const effArmor = armorBefore * (1 - armorIgnore);
          const pureBurnExpected =
            burnDpsBefore *
            burnTimerBefore *
            0.9 *
            burnMult *
            yp.damageMult *
            (100 / (100 + effArmor));
          return {
            primary: bossUltDmgs[0]!.amount,
            detonate: bossUltDmgs[1]!.amount,
            pureBurnExpected,
          };
        }
      }
      return null;
    };

    const base = runYanzhuiDetonate(false)!;
    const withCat = runYanzhuiDetonate(true)!;
    expect(base).not.toBeNull();
    expect(withCat).not.toBeNull();

    // Primary direct ult burst still gets rune_burn_catalyst 1.09x against burning boss
    expect(withCat.primary / base.primary).toBeCloseTo(1.09, 2);
    // Burn detonation must NOT double-dip rune_burn_catalyst (1.0x, NOT 1.09x!)
    expect(withCat.detonate / base.detonate).toBeCloseTo(1.0, 4);
    // Burn detonation must NOT double-dip 焰(4) vsBurningDamageMult (1.0x of pure burn formula, NOT 1.05x!)
    expect(base.detonate / base.pureBurnExpected).toBeCloseTo(1.0, 2);
  });

  it('[P0-2] mut_ascendant_stars gates 2★ ult bonus away from early casts, and mut_status_amplify caps burn boost at 1.25x with universal +6% enemy HP cost', () => {
    // 1) mut_ascendant_stars: 2★ early ult must receive 1.0x (NOT 1.25x!) to prevent spam_ult > smart_ult inversion
    const measureStar2EarlyUlt = (muts: WeeklyMutatorId[]) => {
      const sim = new RunelineSim(190201, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge'],
        weeklyMutators: muts,
      });
      expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
      expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
      expect(sim.getSnapshot().slots[0]!.star).toBe(2);
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 25; t++) {
        sim.step(1);
        sim.drainEvents();
        const h = sim.getSnapshot().slots[0]!;
        if (h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(0);
        if (p && p.grade === 'early') {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
          const ev = sim
            .drainEvents()
            .find((e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'ult');
          return ev && ev.type === 'damage' ? ev.amount : 0;
        }
      }
      return 0;
    };
    const earlyBase = measureStar2EarlyUlt([]);
    const earlyStarMut = measureStar2EarlyUlt(['mut_ascendant_stars']);
    expect(earlyBase).toBeGreaterThan(0);
    expect(earlyStarMut / earlyBase).toBeCloseTo(1.0, 4);

    // 1b) Positive assertion: 2★ non-early / non-conflict ult under mut_ascendant_stars gets exact 1.35x!
    const measureStar2GoodUlt = (muts: WeeklyMutatorId[]) => {
      const sim = new RunelineSim(190205, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge'],
        weeklyMutators: muts,
      });
      expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
      expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 });
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 35; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const h = snap.slots[3];
        const boss = snap.enemies.find((e) => e.type === 'boss_w5_rocklord');
        if (!h || !boss || h.energy < h.maxEnergy) continue;
        const p = sim.previewUlt(3);
        if (p && p.grade === 'perfect' && Math.hypot(boss.x - p.x, boss.y - p.y) <= p.radius) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
          const ev = sim
            .drainEvents()
            .find(
              (e) =>
                e.type === 'damage' &&
                e.heroId === 'jinge' &&
                e.source === 'ult' &&
                e.enemyId === boss.id,
            );
          return ev && ev.type === 'damage' ? ev.amount : 0;
        }
      }
      return 0;
    };
    const perfBase = measureStar2GoodUlt([]);
    const perfStarMut = measureStar2GoodUlt(['mut_ascendant_stars']);
    expect(perfBase).toBeGreaterThan(0);
    expect(perfStarMut / perfBase).toBeCloseTo(1.35, 2);

    // 1c) Ascension ultConflict === true guard: 2★ conflicted ult under mut_ascendant_stars MUST receive 1.0x (NOT 1.35x!)
    const measureStar2ConflictUlt = (muts: WeeklyMutatorId[]) => {
      const sim = new RunelineSim(190209, {
        waveSet: 'm1_full',
        difficulty: 'ink_tribulation',
        startWave: 6,
        enableDraft: false,
        starterHeroes: ['xingren', 'jinge'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: muts,
      });
      expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
      expect(sim.issueCommand({ type: 'recruit_hero', heroId: 'jinge' })).toBe(true);
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
      sim.issueCommand({ type: 'start_wave' });

      for (let t = 0; t < TICK_RATE * 35; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const x = snap.slots[6];
        const j = snap.slots[7];
        if (!x || !j || x.energy < x.maxEnergy || j.energy < j.maxEnergy) continue;
        const jBefore = sim.previewUlt(7);
        if (jBefore && jBefore.grade !== 'early' && jBefore.hitCount >= 2 && !jBefore.willInterruptBoss) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true); // sets 2.0s resonance timer
          sim.drainEvents();
          const jDuring = sim.previewUlt(7);
          if (jDuring && jDuring.ultConflict === true) {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 7 })).toBe(true);
            const ev = sim
              .drainEvents()
              .find((e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'ult');
            return ev && ev.type === 'damage' ? ev.amount : 0;
          }
          break;
        }
      }
      return 0;
    };
    const conflictBase = measureStar2ConflictUlt([]);
    const conflictStarMut = measureStar2ConflictUlt(['mut_ascendant_stars']);
    expect(conflictBase).toBeGreaterThan(0);
    expect(conflictStarMut / conflictBase).toBeCloseTo(1.0, 4);

    // 2) mut_status_amplify: burn DoT bounded to 1.25x (not 1.40x), universal +6% enemy HP cost,
    //    AND direct hit vs vulnerable/armor-broken target deals exact 1.10x (1.0x vs clean)!
    const measureStatusAmp = (withMut: boolean) => {
      const sim = new RunelineSim(190202, {
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['chizhu'],
        weeklyMutators: withMut ? ['mut_status_amplify'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let bossHp = 0;
      let burnTick = 0;
      for (let t = 0; t < TICK_RATE * 25; t++) {
        sim.step(1);
        const boss = sim.getSnapshot().enemies.find((e) => e.type === 'boss_w5_rocklord');
        if (boss && bossHp === 0) bossHp = boss.maxHp;
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'burn' && ev.amount > 0 && burnTick === 0) {
            burnTick = ev.amount;
          }
        }
        if (bossHp > 0 && burnTick > 0) break;
      }
      return { bossHp, burnTick };
    };
    const stBase = measureStatusAmp(false);
    const stMut = measureStatusAmp(true);
    expect(stMut.burnTick / stBase.burnTick).toBeCloseTo(1.25, 2);
    expect(stMut.bossHp / stBase.bossHp).toBeCloseTo(1.06, 2);

    const measureDebuffedDirect = (withMut: boolean) => {
      const sim = new RunelineSim(190206, {
        waveSet: 'm1_full',
        startWave: 2,
        enableDraft: false,
        starterHeroes: ['moyu'],
        weeklyMutators: withMut ? ['mut_status_amplify'] : [],
      });
      sim.issueCommand({ type: 'start_wave' });
      let cleanHit: number | null = null;
      let vulnHit: number | null = null;
      for (let t = 0; t < TICK_RATE * 25 && (cleanHit === null || vulnHit === null); t++) {
        const pre = sim.getSnapshot();
        const byId = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'moyu' && ev.source === 'basic') {
            const b = byId.get(ev.enemyId);
            if (!b || b.type !== 'stone_brute') continue;
            if (b.vulnTimer === 0 && cleanHit === null) cleanHit = ev.amount;
            else if (b.vulnTimer > 0 && vulnHit === null) vulnHit = ev.amount;
          }
        }
      }
      return { cleanHit: cleanHit!, vulnHit: vulnHit! };
    };
    const debBase = measureDebuffedDirect(false);
    const debMut = measureDebuffedDirect(true);
    expect(debMut.cleanHit / debBase.cleanHit).toBeCloseTo(1.0, 4);
    expect(debMut.vulnHit / debBase.vulnHit).toBeCloseTo(1.1, 2);
  });

  it('[P0-4] hud.ts puzzle modal header must dynamically display ALL_PUZZLE_IDS.length instead of hardcoded 八关', () => {
    const title = formatPuzzleModalTitle();
    expect(title).not.toContain('八关');
    expect(title).toBe(`残局演武 · ${ALL_PUZZLE_IDS.length} 关战术破阵录`);
  });

  it('[P1-1] bots.ts equips blade_highland with rune_ink_breaker and scores duplicate star upgrades higher under mut_ascendant_stars', () => {
    expect(BUILD_ARCHETYPES.blade_highland.preferredRunes).toContain('rune_ink_breaker');

    const simPlain = new RunelineSim(190301, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      weeklyMutators: [],
    });
    const simStars = new RunelineSim(190301, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      weeklyMutators: ['mut_ascendant_stars'],
    });
    const plainDupScore = scoreHeroForArchetype('jinge', BUILD_ARCHETYPES.blade_highland, simPlain.getSnapshot());
    const starsDupScore = scoreHeroForArchetype('jinge', BUILD_ARCHETYPES.blade_highland, simStars.getSnapshot());
    expect(starsDupScore).toBeGreaterThan(plainDupScore + 4);
  });

  it('[P1-2 & P2] wires puzzle/weekly achievements into codex and surfaces enemy kbResist in enemy codex UI', () => {
    expect(ALL_ACHIEVEMENT_IDS).toContain('ach_puzzle_master');
    expect(ALL_ACHIEVEMENT_IDS).toContain('ach_weekly_clear');

    const store = new MetaProgressStore(new MemoryStorage());
    const baseData = store.getData();

    // Not unlocked with 11/12 puzzles or 0 weekly victories
    const partialData = {
      ...baseData,
      completedPuzzles: ALL_PUZZLE_IDS.slice(0, ALL_PUZZLE_IDS.length - 1),
    };
    const partialUnlocked = evaluateAchievements(partialData).map((a) => a.id);
    expect(partialUnlocked).not.toContain('ach_puzzle_master');
    expect(partialUnlocked).not.toContain('ach_weekly_clear');

    // Unlocked once all 12 puzzles cleared and a weekly victory exists
    const fullData = {
      ...baseData,
      completedPuzzles: [...ALL_PUZZLE_IDS],
      weeklyRecords: {
        '2026-W49': {
          weekKey: '2026-W49',
          seed: 12345,
          mapId: 'qingya_trail' as const,
          mutators: ['mut_status_amplify', 'mut_ascendant_stars'] as const,
          victory: true,
          waveReached: 30,
          totalWaves: 30,
          baseHp: 18,
          perfectUlts: 12,
          stateHash: 'abcd1234',
          verified: true as const,
          replay: { seed: 12345, totalTicks: 0, commands: [] },
          updatedAt: 1700000000000,
        },
      },
    };
    const unlockedIds = evaluateAchievements(fullData).map((a) => a.id);
    expect(unlockedIds).toContain('ach_puzzle_master');
    expect(unlockedIds).toContain('ach_weekly_clear');

    const entries = getAchievementCodexEntries(partialData);
    const pzEntry = entries.find((e) => e.def.id === 'ach_puzzle_master');
    expect(pzEntry?.progressText).toContain(`${ALL_PUZZLE_IDS.length - 1} / ${ALL_PUZZLE_IDS.length}`);

    // Enemy codex card shows kbResist pill on horn_charger (20%)
    const metaHtml = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'enemies',
      runeFilter: 'all',
      runMode: 'standard',
      todayDailyDate: '2026-12-02',
      dailySeed: 12345,
      metaData: {
        ...baseData,
        discoveredEnemies: ['horn_charger'],
      },
      unlockedHeroCount: 10,
      unlockedRuneCount: 24,
      activeHeroPoolCount: 20,
      activeRunePoolCount: 48,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(metaHtml).toContain('抗退 20%');

    // E2E recordPuzzleClear: completing the 12th puzzle triggers ach_puzzle_master (+60 shards) once,
    // separates shardsEarned vs achievementShardsEarned, and never double-pays on replay;
    // also backfills an existing 12/12 save without new best on replay!
    const pzSim = new RunelineSim(130101, { puzzleId: 'pz_01_highland_antiair' });
    pzSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 });
    pzSim.issueCommand({ type: 'swap_slot', fromSlot: 4, toSlot: 3 });
    pzSim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 60 && pzSim.getPhase() === 'wave'; t++) {
      pzSim.step(1);
      const snap = pzSim.getSnapshot();
      for (const h of snap.heroes) {
        if (h.energy >= h.maxEnergy) {
          const p = pzSim.previewUlt(h.slotIndex);
          if (p && p.grade !== 'early') {
            pzSim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
          }
        }
      }
    }
    expect(pzSim.getPhase()).toBe('victory');
    const pzReplay = pzSim.exportReplay();
    const pzHash = pzSim.getStateHash();

    const pre11Storage = new MemoryStorage();
    const pre11Seed = new MetaProgressStore(pre11Storage);
    const seed11Data = {
      ...pre11Seed.getData(),
      completedPuzzles: ALL_PUZZLE_IDS.slice(1), // all puzzles except pz_01 (ach_puzzle_half already unlocked past 16)
      unlockedAchievements: ['ach_puzzle_half'] as const,
    };
    pre11Storage.setItem(META_STORAGE_KEY, JSON.stringify(seed11Data));
    const store11 = new MetaProgressStore(pre11Storage);
    const shardsBefore = store11.getData().inkShards;

    const clear12 = store11.recordPuzzleClear('pz_01_highland_antiair', pzReplay, pzHash);
    expect(clear12.ok).toBe(true);
    expect(clear12.firstClear).toBe(true);
    expect(clear12.shardsEarned).toBe(20);
    expect(clear12.achievementShardsEarned).toBe(60);
    expect(clear12.newlyUnlockedAchievements?.map((a) => a.id)).toEqual(['ach_puzzle_master']);
    expect(store11.getData().inkShards).toBe(shardsBefore + 20 + 60);
    expect(store11.getData().unlockedAchievements).toContain('ach_puzzle_master');

    // Replaying identical run pays 0 and does not re-unlock
    const replayAgain = store11.recordPuzzleClear('pz_01_highland_antiair', pzReplay, pzHash);
    expect(replayAgain.ok).toBe(true);
    expect(replayAgain.shardsEarned).toBe(0);
    expect(replayAgain.achievementShardsEarned).toBeUndefined();
    expect(replayAgain.newlyUnlockedAchievements).toBeUndefined();
    expect(store11.getData().inkShards).toBe(shardsBefore + 20 + 60);

    // Returning pre-update save with all puzzles cleared & empty unlockedAchievements backfills both puzzle mastery achievements on replay
    const legacy12Storage = new MemoryStorage();
    legacy12Storage.setItem(
      META_STORAGE_KEY,
      JSON.stringify({
        ...store11.getData(),
        inkShards: 100,
        unlockedAchievements: [],
      }),
    );
    const legacyStore = new MetaProgressStore(legacy12Storage);
    const backfill = legacyStore.recordPuzzleClear('pz_01_highland_antiair', pzReplay, pzHash);
    expect(backfill.ok).toBe(true);
    expect(backfill.firstClear).toBe(false);
    expect(backfill.isNewBest).toBe(false);
    expect(backfill.achievementShardsEarned).toBe(110);
    expect(backfill.newlyUnlockedAchievements?.map((a) => a.id)).toEqual([
      'ach_puzzle_master',
      'ach_puzzle_half',
    ]);
    expect(legacyStore.getData().inkShards).toBe(210);
  });
});
